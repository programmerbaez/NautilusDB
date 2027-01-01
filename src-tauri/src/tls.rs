use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

use pkcs8::{EncryptedPrivateKeyInfoRef, LineEnding, SecretDocument};

use crate::{
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine, SslMode},
};

const PAIR_ERROR: &str =
    "Selecciona el certificado de cliente y la clave privada de cliente juntos.";
const NO_PASSPHRASE_ERROR: &str =
    "La clave privada está cifrada; escribe la passphrase de la clave de cliente.";
const BAD_PASSPHRASE_ERROR: &str =
    "No se pudo descifrar la clave privada; revisa la passphrase de la clave de cliente.";
const UNSUPPORTED_KEY_ERROR: &str =
    "No se pudo leer la clave privada cifrada; usa el formato PKCS#8 (ENCRYPTED PRIVATE KEY).";
const MONGO_HOSTNAME_ERROR: &str = "MongoDB no permite desactivar la verificación del nombre del host; mantén marcada la verificación del nombre.";

fn invalid(message: impl Into<String>) -> AppError {
    AppError::Invalid(message.into())
}

fn expand(raw: &str) -> PathBuf {
    let mut path = PathBuf::from(raw.trim());
    if let Ok(rest) = path.strip_prefix("~") {
        if let Some(home) = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")) {
            path = Path::new(&home).join(rest);
        }
    }
    path
}

fn read_file(raw: &str, label: &str) -> Result<(PathBuf, Vec<u8>)> {
    let path = expand(raw);
    let missing = || {
        invalid(format!(
            "No existe o no se puede leer {label}: {}",
            raw.trim()
        ))
    };
    if !fs::metadata(&path)
        .map(|meta| meta.is_file())
        .unwrap_or(false)
    {
        return Err(missing());
    }
    let bytes = fs::read(&path).map_err(|_| missing())?;
    Ok((path, bytes))
}

fn has_certificate(bytes: &[u8]) -> bool {
    String::from_utf8_lossy(bytes).contains("-----BEGIN CERTIFICATE-----")
}

enum KeyFormat {
    Plain,
    EncryptedPkcs8,
    LegacyEncrypted,
    Missing,
}

fn key_format(text: &str) -> KeyFormat {
    if text.contains("-----BEGIN ENCRYPTED PRIVATE KEY-----") {
        KeyFormat::EncryptedPkcs8
    } else if text.contains("PRIVATE KEY-----") {
        if text.contains("Proc-Type: 4,ENCRYPTED") || text.contains("DEK-Info:") {
            KeyFormat::LegacyEncrypted
        } else {
            KeyFormat::Plain
        }
    } else {
        KeyFormat::Missing
    }
}

fn check_ca(bytes: &[u8]) -> Result<()> {
    if !has_certificate(bytes) {
        return Err(invalid(
            "El archivo de CA no contiene ningún certificado PEM.",
        ));
    }
    Ok(())
}

fn check_client_cert(bytes: &[u8]) -> Result<()> {
    if !has_certificate(bytes) {
        return Err(invalid(
            "El archivo del certificado de cliente no contiene ningún certificado PEM.",
        ));
    }
    Ok(())
}

fn key_text(bytes: &[u8]) -> Result<String> {
    std::str::from_utf8(bytes)
        .map(String::from)
        .map_err(|_| invalid("El archivo de la clave privada no contiene una clave privada PEM."))
}

pub struct TlsMaterial {
    pub ca_pem: Option<Vec<u8>>,
    pub ca_path: Option<PathBuf>,
    pub client_cert_pem: Option<Vec<u8>>,
    pub client_key_pem: Option<Vec<u8>>,
    pub client_key_encrypted: bool,
    pub verify_hostname: bool,
}

impl std::fmt::Debug for TlsMaterial {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("TlsMaterial")
            .field("ca_pem", &self.ca_pem.as_ref().map(|value| value.len()))
            .field("ca_path", &self.ca_path)
            .field(
                "client_cert_pem",
                &self.client_cert_pem.as_ref().map(|v| v.len()),
            )
            .field(
                "client_key_pem",
                &self.client_key_pem.as_ref().map(|v| v.len()),
            )
            .field("client_key_encrypted", &self.client_key_encrypted)
            .field("verify_hostname", &self.verify_hostname)
            .finish()
    }
}

impl TlsMaterial {
    pub fn load(profile: &ConnectionProfile, passphrase: Option<&str>) -> Result<Self> {
        let verify_hostname = profile.tls_verify_hostname;
        let inactive = profile.engine == Engine::Sqlite || profile.ssl_mode == SslMode::Disable;
        if inactive {
            return Ok(Self {
                ca_pem: None,
                ca_path: None,
                client_cert_pem: None,
                client_key_pem: None,
                client_key_encrypted: false,
                verify_hostname,
            });
        }
        validate_profile(profile)?;

        let ca_raw = profile.tls_ca_path.trim();
        let cert_raw = profile.tls_client_cert_path.trim();
        let key_raw = profile.tls_client_key_path.trim();

        let (ca_path, ca_pem) = if ca_raw.is_empty() {
            (None, None)
        } else {
            let (path, bytes) = read_file(ca_raw, "el archivo de CA")?;
            (Some(path), Some(bytes))
        };

        let (client_cert_pem, client_key_pem, client_key_encrypted) = if cert_raw.is_empty() {
            (None, None, false)
        } else {
            let (_, cert_bytes) = read_file(cert_raw, "el archivo del certificado de cliente")?;
            let (_, key_bytes) = read_file(key_raw, "el archivo de la clave privada")?;
            let text = key_text(&key_bytes)?;
            let (key_pem, encrypted) = match key_format(&text) {
                KeyFormat::Plain => (key_bytes, false),
                KeyFormat::EncryptedPkcs8 => {
                    let secret = passphrase
                        .filter(|value| !value.is_empty())
                        .ok_or_else(|| invalid(NO_PASSPHRASE_ERROR))?;
                    let (_, document) = SecretDocument::from_pem(&text)
                        .map_err(|_| invalid(UNSUPPORTED_KEY_ERROR))?;
                    let info = EncryptedPrivateKeyInfoRef::try_from(document.as_bytes())
                        .map_err(|_| invalid(UNSUPPORTED_KEY_ERROR))?;
                    let decrypted = info
                        .decrypt(secret)
                        .map_err(|_| invalid(BAD_PASSPHRASE_ERROR))?;
                    let pem = decrypted
                        .to_pem("PRIVATE KEY", LineEnding::LF)
                        .map_err(|_| invalid(UNSUPPORTED_KEY_ERROR))?;
                    (pem.as_bytes().to_vec(), true)
                }
                KeyFormat::LegacyEncrypted => return Err(invalid(UNSUPPORTED_KEY_ERROR)),
                KeyFormat::Missing => {
                    return Err(invalid(
                        "El archivo de la clave privada no contiene ninguna clave privada PEM.",
                    ))
                }
            };
            (Some(cert_bytes), Some(key_pem), encrypted)
        };

        Ok(Self {
            ca_pem,
            ca_path,
            client_cert_pem,
            client_key_pem,
            client_key_encrypted,
            verify_hostname,
        })
    }
}

/// Valida pares y existencia/contenido de los archivos sin descifrar claves.
pub fn validate_profile(profile: &ConnectionProfile) -> Result<()> {
    if profile.engine == Engine::Sqlite || profile.ssl_mode == SslMode::Disable {
        return Ok(());
    }
    let ca_raw = profile.tls_ca_path.trim();
    let cert_raw = profile.tls_client_cert_path.trim();
    let key_raw = profile.tls_client_key_path.trim();
    if profile.engine == Engine::Mongodb
        && profile.ssl_mode == SslMode::VerifyFull
        && !profile.tls_verify_hostname
    {
        return Err(invalid(MONGO_HOSTNAME_ERROR));
    }
    if cert_raw.is_empty() != key_raw.is_empty() {
        return Err(invalid(PAIR_ERROR));
    }
    if !ca_raw.is_empty() {
        let (_, bytes) = read_file(ca_raw, "el archivo de CA")?;
        check_ca(&bytes)?;
    }
    if !cert_raw.is_empty() {
        let (_, cert_bytes) = read_file(cert_raw, "el archivo del certificado de cliente")?;
        check_client_cert(&cert_bytes)?;
        let (_, key_bytes) = read_file(key_raw, "el archivo de la clave privada")?;
        let text = key_text(&key_bytes)?;
        match key_format(&text) {
            KeyFormat::Plain | KeyFormat::EncryptedPkcs8 => {}
            KeyFormat::LegacyEncrypted => return Err(invalid(UNSUPPORTED_KEY_ERROR)),
            KeyFormat::Missing => {
                return Err(invalid(
                    "El archivo de la clave privada no contiene ninguna clave privada PEM.",
                ))
            }
        }
    }
    Ok(())
}

/// Archivo temporal con certificado y clave combinados para MongoDB; se borra al soltar.
pub struct TempPem {
    path: PathBuf,
}

impl TempPem {
    pub fn combined(cert: &[u8], key: &[u8]) -> Result<Self> {
        let path =
            std::env::temp_dir().join(format!("nautilusdb-tls-{}.pem", uuid::Uuid::new_v4()));
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&path).map_err(|error| {
            invalid(format!(
                "No se pudo preparar el archivo temporal TLS: {error}"
            ))
        })?;
        let mut data = Vec::with_capacity(cert.len() + key.len() + 2);
        data.extend_from_slice(cert);
        if !data.ends_with(b"\n") {
            data.push(b'\n');
        }
        data.extend_from_slice(key);
        if !data.ends_with(b"\n") {
            data.push(b'\n');
        }
        file.write_all(&data)
            .and_then(|_| file.flush())
            .map_err(|error| {
                invalid(format!(
                    "No se pudo preparar el archivo temporal TLS: {error}"
                ))
            })?;
        Ok(Self { path })
    }

    pub fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for TempPem {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profiles::{Engine, SslMode};

    fn profile() -> ConnectionProfile {
        ConnectionProfile {
            id: String::new(),
            name: "tls".into(),
            engine: Engine::Postgresql,
            host: "localhost".into(),
            port: 5432,
            database: "postgres".into(),
            user: "postgres".into(),
            ssl_mode: SslMode::VerifyFull,
            ssh: None,
            read_only: false,
            group: String::new(),
            color: String::new(),
            order: 0,
            tls_ca_path: String::new(),
            tls_client_cert_path: String::new(),
            tls_client_key_path: String::new(),
            tls_verify_hostname: true,
            timeout_secs: 60,
        }
    }

    fn temp_file(name: &str, contents: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!(
            "nautilusdb-tls-test-{name}-{}",
            uuid::Uuid::new_v4()
        ));
        fs::write(&path, contents).unwrap();
        path
    }

    #[test]
    fn perfil_antiguo_sin_campos_tls_mantiene_valores_por_defecto() {
        let value = serde_json::json!({
            "id": "p1",
            "name": "Antiguo",
            "engine": "postgresql",
            "host": "localhost",
            "port": 5432,
            "database": "postgres",
            "user": "postgres",
            "sslMode": "verify-full"
        });
        let profile: ConnectionProfile = serde_json::from_value(value).unwrap();
        assert!(profile.tls_ca_path.is_empty());
        assert!(profile.tls_client_cert_path.is_empty());
        assert!(profile.tls_client_key_path.is_empty());
        assert!(profile.tls_verify_hostname);
    }

    #[test]
    fn exige_certificado_y_clave_juntos() {
        let mut p = profile();
        p.tls_client_cert_path = "/tmp/cert.pem".into();
        let error = validate_profile(&p).unwrap_err();
        assert_eq!(error.detail(), PAIR_ERROR);
        assert!(matches!(error, AppError::Invalid(_)));
    }

    #[test]
    fn valida_existencia_y_contenido_de_archivos() {
        let mut p = profile();
        p.tls_ca_path = std::env::temp_dir()
            .join(format!("nautilusdb-missing-{}.pem", uuid::Uuid::new_v4()))
            .display()
            .to_string();
        let error = validate_profile(&p).unwrap_err();
        assert!(error
            .detail()
            .starts_with("No existe o no se puede leer el archivo de CA: "));

        let ca = temp_file("ca", "no es pem");
        p.tls_ca_path = ca.display().to_string();
        let error = validate_profile(&p).unwrap_err();
        assert_eq!(
            error.detail(),
            "El archivo de CA no contiene ningún certificado PEM."
        );
        let _ = fs::remove_file(ca);
    }

    #[test]
    fn combina_certificado_y_clave_en_temporal_privado() {
        let temp = TempPem::combined(
            b"-----BEGIN CERTIFICATE-----\nAAA\n-----END CERTIFICATE-----",
            b"-----BEGIN PRIVATE KEY-----\nBBB\n-----END PRIVATE KEY-----",
        )
        .unwrap();
        let contents = fs::read_to_string(temp.path()).unwrap();
        assert!(contents.contains("BEGIN CERTIFICATE"));
        assert!(contents.contains("BEGIN PRIVATE KEY"));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                fs::metadata(temp.path()).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
        let path = temp.path().to_path_buf();
        drop(temp);
        assert!(!path.exists());
    }

    #[test]
    fn valida_archivos_pem_y_descifra_clave() {
        let ca = temp_file(
            "ca-ok",
            "-----BEGIN CERTIFICATE-----\nAAA\n-----END CERTIFICATE-----\n",
        );
        let cert = temp_file(
            "cert-ok",
            "-----BEGIN CERTIFICATE-----\nAAA\n-----END CERTIFICATE-----\n",
        );
        let key = temp_file(
            "key-enc",
            include_str!("../tests/fixtures/tls_key_encrypted.pem"),
        );
        let mut p = profile();
        p.tls_ca_path = ca.display().to_string();
        p.tls_client_cert_path = cert.display().to_string();
        p.tls_client_key_path = key.display().to_string();

        let error = TlsMaterial::load(&p, None).unwrap_err();
        assert_eq!(error.detail(), NO_PASSPHRASE_ERROR);

        let error = TlsMaterial::load(&p, Some("incorrecta")).unwrap_err();
        assert_eq!(error.detail(), BAD_PASSPHRASE_ERROR);

        let material = TlsMaterial::load(&p, Some("nautilus-tls-test")).unwrap();
        assert!(material.client_key_encrypted);
        assert!(material
            .client_key_pem
            .unwrap()
            .starts_with(b"-----BEGIN PRIVATE KEY-----"));
        let _ = fs::remove_file(ca);
        let _ = fs::remove_file(cert);
        let _ = fs::remove_file(key);
    }
}
