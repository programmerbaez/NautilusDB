use std::{fs, path::PathBuf};

fn default_true() -> bool {
    true
}

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::error::{AppError, Result};

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Mariadb,
    Postgresql,
    Mongodb,
    Redis,
    Sqlite,
}

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SslMode {
    Disable,
    Prefer,
    Require,
    VerifyFull,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SshAuth {
    Password,
    Key,
    Agent,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshConfig {
    pub host: String,
    pub port: u16,
    pub user: String,
    /// Vacío = autenticación por contraseña en perfiles antiguos sin `auth`.
    #[serde(default)]
    pub key_path: String,
    #[serde(default)]
    pub auth: Option<SshAuth>,
}

impl SshConfig {
    /// Infiere el modo en perfiles antiguos que solo guardaban `key_path`.
    pub fn auth_mode(&self) -> SshAuth {
        self.auth.unwrap_or_else(|| {
            if self.key_path.trim().is_empty() {
                SshAuth::Password
            } else {
                SshAuth::Key
            }
        })
    }
}

/// La contraseña nunca forma parte del perfil: vive en el llavero.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionProfile {
    pub id: String,
    pub name: String,
    pub engine: Engine,
    pub host: String,
    pub port: u16,
    pub database: String,
    pub user: String,
    pub ssl_mode: SslMode,
    #[serde(default)]
    pub tls_ca_path: String,
    #[serde(default)]
    pub tls_client_cert_path: String,
    #[serde(default)]
    pub tls_client_key_path: String,
    #[serde(default = "default_true")]
    pub tls_verify_hostname: bool,
    #[serde(default)]
    pub ssh: Option<SshConfig>,
    #[serde(default)]
    pub read_only: bool,
}

fn storage(e: impl std::fmt::Display) -> AppError {
    AppError::Storage(e.to_string())
}

fn path(app: &AppHandle) -> Result<PathBuf> {
    let dir = app.path().app_config_dir().map_err(storage)?;
    fs::create_dir_all(&dir).map_err(storage)?;
    Ok(dir.join("connections.json"))
}

pub fn load(app: &AppHandle) -> Result<Vec<ConnectionProfile>> {
    match fs::read(path(app)?) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(storage),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(storage(e)),
    }
}

/// Escribe en un temporal y renombra para no dejar el archivo a medias.
pub fn store(app: &AppHandle, profiles: &[ConnectionProfile]) -> Result<()> {
    let target = path(app)?;
    let temp = target.with_extension("json.tmp");
    fs::write(&temp, serde_json::to_vec_pretty(profiles).map_err(storage)?).map_err(storage)?;
    fs::rename(temp, target).map_err(storage)
}
