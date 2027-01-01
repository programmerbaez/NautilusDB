use serde::{ser::SerializeStruct, Serialize, Serializer};

/// Códigos estables que la UI y los diagnósticos pueden usar sin depender del texto.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorCode {
    Auth,
    Network,
    Ssl,
    Ssh,
    SshHostUnknown,
    SshHostChanged,
    Timeout,
    Cancelled,
    Driver,
    Invalid,
    ReadOnly,
    Keyring,
    Storage,
    Update,
}

/// Datos de la clave de host SSH que la UI necesita para pedir confianza.
#[derive(Debug, Clone)]
pub struct SshHostKey {
    pub host: String,
    pub port: u16,
    pub fingerprint: String,
    pub algorithm: String,
}

impl ErrorCode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Auth => "auth",
            Self::Network => "network",
            Self::Ssl => "ssl",
            Self::Ssh => "ssh",
            Self::SshHostUnknown => "ssh-host-unknown",
            Self::SshHostChanged => "ssh-host-changed",
            Self::Timeout => "timeout",
            Self::Cancelled => "cancelled",
            Self::Driver => "driver",
            Self::Invalid => "invalid",
            Self::ReadOnly => "readonly",
            Self::Keyring => "keyring",
            Self::Storage => "storage",
            Self::Update => "update",
        }
    }

    /// Acción sugerida para el usuario; `None` cuando el mensaje ya es accionable.
    pub fn action(self) -> Option<&'static str> {
        match self {
            Self::Auth => Some(
                "Verifica el usuario y la contraseña en los datos de la conexión y vuelve a intentarlo.",
            ),
            Self::Network => Some(
                "Comprueba que el servidor esté encendido y accesible, y revisa el host, el puerto, la red y el firewall.",
            ),
            Self::Ssl => Some(
                "Revisa el modo de cifrado, la CA personalizada, el certificado de cliente y la verificación del nombre del host, o prueba con «Preferir SSL».",
            ),
            Self::Ssh => Some(
                "Verifica el servidor SSH, el usuario, la clave, la contraseña o las claves del ssh-agent.",
            ),
            Self::SshHostUnknown => Some(
                "Compara la huella SHA256 con el administrador del servidor y confirma solo si coincide para añadirla a ~/.ssh/known_hosts.",
            ),
            Self::SshHostChanged => Some(
                "La clave registrada en known_hosts no coincide con la del servidor; verifica el servidor y resuelve la entrada manualmente antes de continuar.",
            ),
            Self::Timeout => Some(
                "Comprueba la conectividad con el servidor y vuelve a intentarlo; si persiste, reduce la consulta o el tiempo de espera.",
            ),
            Self::Cancelled => Some(
                "Vuelve a ejecutar la consulta cuando quieras o ajusta los datos antes de reintentar.",
            ),
            Self::Driver => Some(
                "Revisa la consulta, los permisos del usuario y el estado del servidor de base de datos.",
            ),
            Self::Invalid => None,
            Self::ReadOnly => Some(
                "Desactiva el modo solo lectura en los datos de la conexión para ejecutar escrituras.",
            ),
            Self::Keyring => Some("Desbloquea el llavero del sistema y vuelve a intentarlo."),
            Self::Storage => {
                Some("Revisa los permisos del archivo o de la carpeta de configuración de la aplicación.")
            }
            Self::Update => Some(
                "Comprueba tu conexión a Internet y que el canal elegido tenga una versión publicada; vuelve a intentarlo en unos minutos.",
            ),
        }
    }

    fn prefix(self) -> &'static str {
        match self {
            Self::Auth => "Autenticación fallida",
            Self::Network => "Error de red",
            Self::Ssl => "Error de SSL/TLS",
            Self::Ssh => "Error del túnel SSH",
            Self::SshHostUnknown => "Servidor SSH desconocido",
            Self::SshHostChanged => "Clave del servidor SSH cambiada",
            Self::Timeout => "Tiempo de espera agotado",
            Self::Cancelled => "Consulta cancelada",
            Self::Driver => "Error del motor de base de datos",
            Self::Invalid => "",
            Self::ReadOnly => "Solo lectura",
            Self::Keyring => "Error del llavero del sistema",
            Self::Storage => "Error de almacenamiento",
            Self::Update => "Error al actualizar la aplicación",
        }
    }
}

#[derive(Debug)]
pub enum AppError {
    Invalid(String),
    ReadOnly(String),
    Database(sqlx::Error),
    Keyring(keyring::Error),
    Driver(String),
    Ssh(String),
    SshHostUnknown(SshHostKey),
    SshHostChanged(SshHostKey),
    Storage(String),
    Timeout(String),
    Cancelled(String),
    Update(String),
}

pub type Result<T> = std::result::Result<T, AppError>;

impl From<sqlx::Error> for AppError {
    fn from(error: sqlx::Error) -> Self {
        Self::Database(error)
    }
}

impl From<keyring::Error> for AppError {
    fn from(error: keyring::Error) -> Self {
        Self::Keyring(error)
    }
}

impl AppError {
    pub fn code(&self) -> ErrorCode {
        match self {
            Self::Invalid(_) => ErrorCode::Invalid,
            Self::ReadOnly(_) => ErrorCode::ReadOnly,
            Self::Database(error) => classify_sqlx(error),
            Self::Keyring(_) => ErrorCode::Keyring,
            Self::Driver(message) => classify_text(message).unwrap_or(ErrorCode::Driver),
            Self::Ssh(_) => ErrorCode::Ssh,
            Self::SshHostUnknown(_) => ErrorCode::SshHostUnknown,
            Self::SshHostChanged(_) => ErrorCode::SshHostChanged,
            Self::Storage(_) => ErrorCode::Storage,
            Self::Timeout(_) => ErrorCode::Timeout,
            Self::Cancelled(_) => ErrorCode::Cancelled,
            Self::Update(_) => ErrorCode::Update,
        }
    }

    pub fn action(&self) -> Option<&'static str> {
        self.code().action()
    }

    /// Detalle técnico sin el prefijo ni la acción, apto para localizar en la UI.
    pub fn detail(&self) -> String {
        match self {
            Self::Invalid(message) | Self::ReadOnly(message) => message.clone(),
            Self::Database(error) => error.to_string(),
            Self::Keyring(error) => error.to_string(),
            Self::Driver(message)
            | Self::Ssh(message)
            | Self::Storage(message)
            | Self::Timeout(message)
            | Self::Cancelled(message)
            | Self::Update(message) => message.clone(),
            Self::SshHostUnknown(_) => "El servidor SSH no está en known_hosts.".into(),
            Self::SshHostChanged(_) => {
                "La clave del servidor SSH no coincide con known_hosts.".into()
            }
        }
    }

    fn host_key(&self) -> Option<&SshHostKey> {
        match self {
            Self::SshHostUnknown(host) | Self::SshHostChanged(host) => Some(host),
            _ => None,
        }
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let detail = self.detail();
        if let Self::Invalid(_) = self {
            return f.write_str(&detail);
        }
        write!(f, "{}: {detail}", self.code().prefix())
    }
}

impl std::error::Error for AppError {}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        let host_key = self.host_key();
        let mut state = serializer.serialize_struct("AppError", 8)?;
        state.serialize_field("code", self.code().as_str())?;
        state.serialize_field("message", &self.to_string())?;
        state.serialize_field("action", &self.action())?;
        state.serialize_field("detail", &self.detail())?;
        state.serialize_field("fingerprint", &host_key.map(|key| key.fingerprint.as_str()))?;
        state.serialize_field("host", &host_key.map(|key| key.host.as_str()))?;
        state.serialize_field("port", &host_key.map(|key| key.port))?;
        state.serialize_field("algorithm", &host_key.map(|key| key.algorithm.as_str()))?;
        state.end()
    }
}

fn classify_sqlx(error: &sqlx::Error) -> ErrorCode {
    match error {
        sqlx::Error::Database(db) => {
            let code = db.code().unwrap_or_default();
            match code.as_ref() {
                "28000" | "28P01" | "1044" | "1045" | "1698" | "23" => return ErrorCode::Auth,
                _ => {}
            }
            classify_text(&format!("{code} {}", db.message())).unwrap_or(ErrorCode::Driver)
        }
        sqlx::Error::Io(error) => classify_text(&error.to_string()).unwrap_or(ErrorCode::Network),
        sqlx::Error::Tls(_) => ErrorCode::Ssl,
        sqlx::Error::PoolTimedOut => ErrorCode::Timeout,
        sqlx::Error::PoolClosed | sqlx::Error::WorkerCrashed => ErrorCode::Driver,
        other => classify_text(&other.to_string()).unwrap_or(ErrorCode::Driver),
    }
}

/// Reconoce patrones de error de motores y drivers por su texto.
pub fn classify_text(text: &str) -> Option<ErrorCode> {
    let lowered = text.to_ascii_lowercase();
    let has = |needles: &[&str]| needles.iter().any(|needle| lowered.contains(needle));

    if has(&[
        "wrongpass",
        "noauth",
        "authentication failed",
        "authentication rejected",
        "authentication required",
        "password authentication failed",
        "access denied",
        "invalid password",
        "invalid credentials",
        "invalid_authorization",
        "invalid username-password",
        "login failed",
        "not authorized",
        "unauthorized",
        "no password supplied",
        "password is required",
        "autenticación rechazada",
        "pg_hba.conf",
    ]) {
        return Some(ErrorCode::Auth);
    }
    if has(&[
        "ssl",
        "tls",
        "certificate",
        "self-signed",
        "handshake",
        "unknown issuer",
    ]) {
        return Some(ErrorCode::Ssl);
    }
    if has(&[
        "timed out",
        "timeout",
        "tiempo de conexión agotado",
        "superó los",
        "deadline exceeded",
        "server selection timeout",
    ]) {
        return Some(ErrorCode::Timeout);
    }
    if has(&[
        "connection refused",
        "connection reset",
        "connection closed",
        "broken pipe",
        "could not resolve",
        "failed to lookup address",
        "no route to host",
        "network is unreachable",
        "host unreachable",
        "name or service not known",
        "no such host",
        "unexpected eof",
        ": eof",
        "connection aborted",
        "failed to connect",
        "connection timed out",
    ]) {
        return Some(ErrorCode::Network);
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_stable_error_codes() {
        assert_eq!(
            AppError::Driver("Redis: WRONGPASS invalid username-password pair".into()).code(),
            ErrorCode::Auth
        );
        assert_eq!(
            AppError::Driver("MongoDB: connection refused".into()).code(),
            ErrorCode::Network
        );
        assert_eq!(
            AppError::Driver("Redis: invalid peer certificate".into()).code(),
            ErrorCode::Ssl
        );
        assert_eq!(
            AppError::Ssh("autenticación rechazada".into()).code(),
            ErrorCode::Ssh
        );
        assert_eq!(
            AppError::Timeout("La consulta superó los 60 segundos.".into()).code(),
            ErrorCode::Timeout
        );
        assert_eq!(
            AppError::Driver("syntax error at or near SELECT".into()).code(),
            ErrorCode::Driver
        );
        assert_eq!(
            AppError::Invalid("Falta el host.".into()).code(),
            ErrorCode::Invalid
        );
        let read_only = AppError::ReadOnly(
            "El perfil está en modo solo lectura; la consulta escribe datos.".into(),
        );
        assert_eq!(read_only.code(), ErrorCode::ReadOnly);
        assert_eq!(read_only.code().as_str(), "readonly");
        assert!(read_only.to_string().contains("solo lectura"));
        let value = serde_json::to_value(&read_only).unwrap();
        assert_eq!(value["code"], "readonly");
        assert!(value["action"].as_str().unwrap().contains("solo lectura"));
        assert_eq!(
            AppError::Update("firma inválida".into()).code(),
            ErrorCode::Update
        );
    }

    #[test]
    fn serializes_cancelled_error_with_recoverable_action() {
        let error = AppError::Cancelled("La consulta fue cancelada por el usuario.".into());
        assert_eq!(error.code(), ErrorCode::Cancelled);
        assert_eq!(error.code().as_str(), "cancelled");
        let value = serde_json::to_value(&error).unwrap();
        assert_eq!(value["code"], "cancelled");
        assert!(value["message"]
            .as_str()
            .unwrap()
            .starts_with("Consulta cancelada"));
        assert_eq!(value["detail"], "La consulta fue cancelada por el usuario.");
        assert!(value["action"]
            .as_str()
            .unwrap()
            .contains("Vuelve a ejecutar"));
    }

    #[test]
    fn serializes_code_message_and_action() {
        let value = serde_json::to_value(AppError::Timeout(
            "La consulta superó los 60 segundos.".into(),
        ))
        .unwrap();
        assert_eq!(value["code"], "timeout");
        assert!(value["message"].as_str().unwrap().contains("60 segundos"));
        assert!(value["detail"].as_str().unwrap().contains("60 segundos"));
        assert!(value["action"].as_str().unwrap().contains("conectividad"));
    }

    #[test]
    fn sqlx_database_auth_codes_are_recognized() {
        assert_eq!(
            classify_text("28000 invalid_authorization_specification"),
            Some(ErrorCode::Auth)
        );
        assert_eq!(
            classify_text("error: password authentication failed for user"),
            Some(ErrorCode::Auth)
        );
        assert_eq!(
            classify_text("Access denied for user 'root'@'localhost'"),
            Some(ErrorCode::Auth)
        );
        assert_eq!(classify_text("SSL handshake failed"), Some(ErrorCode::Ssl));
        assert_eq!(
            classify_text("pool timed out while waiting"),
            Some(ErrorCode::Timeout)
        );
        assert_eq!(
            classify_text("error communicating with database: EOF"),
            Some(ErrorCode::Network)
        );
    }
}
