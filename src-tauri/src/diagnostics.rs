use std::{
    collections::VecDeque,
    fs,
    path::PathBuf,
    sync::{Mutex, OnceLock},
    time::{SystemTime, UNIX_EPOCH},
};

use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use crate::{
    error::{AppError, Result},
    logging,
    profiles::{self, ConnectionProfile},
};

const MAX_RECENT: usize = 50;
const LOG_TAIL_LINES: usize = 100;
const ENGINES: [&str; 5] = ["postgresql", "mariadb", "mongodb", "redis", "sqlite"];

static ERRORS: OnceLock<Mutex<VecDeque<Value>>> = OnceLock::new();
static CONNECTIONS: OnceLock<Mutex<VecDeque<Value>>> = OnceLock::new();

fn queue(cell: &'static OnceLock<Mutex<VecDeque<Value>>>) -> &'static Mutex<VecDeque<Value>> {
    cell.get_or_init(|| Mutex::new(VecDeque::new()))
}

fn push(cell: &'static OnceLock<Mutex<VecDeque<Value>>>, entry: Value) {
    let Ok(mut entries) = queue(cell).lock() else {
        return;
    };
    entries.push_back(entry);
    while entries.len() > MAX_RECENT {
        entries.pop_front();
    }
}

fn snapshot(cell: &'static OnceLock<Mutex<VecDeque<Value>>>) -> Vec<Value> {
    queue(cell)
        .lock()
        .map(|entries| entries.iter().cloned().collect())
        .unwrap_or_default()
}

/// Registra un error en el log (redactado) y en la lista para diagnósticos.
pub fn record_error(context: &str, error: &AppError) {
    let code = error.code().as_str();
    let message = error.to_string();
    let action = error.action();
    push(
        &ERRORS,
        json!({
            "ts": logging::now_utc(),
            "context": context,
            "code": code,
            "message": message,
            "action": action,
        }),
    );
    crate::log_event!(
        log::Level::Error,
        "error",
        "context" => context,
        "code" => code,
        "message" => message,
        "action" => action,
    );
}

/// Registra apertura, prueba, cierre o fallo de una conexión sin datos sensibles.
pub fn connection_event(
    event: &str,
    profile: &ConnectionProfile,
    duration_ms: u64,
    ok: bool,
    code: Option<&str>,
) {
    let engine = profile.engine;
    let ssh = profile.ssh.is_some();
    push(
        &CONNECTIONS,
        json!({
            "ts": logging::now_utc(),
            "event": event,
            "profile": profile.name,
            "engine": engine,
            "host": profile.host,
            "port": profile.port,
            "ssh": ssh,
            "ok": ok,
            "duration_ms": duration_ms,
            "code": code,
        }),
    );
    crate::log_event!(
        log::Level::Info,
        event,
        "profile" => profile.name,
        "engine" => engine,
        "host" => profile.host,
        "port" => profile.port,
        "ssh" => ssh,
        "ok" => ok,
        "duration_ms" => duration_ms,
        "code" => code,
    );
}

pub fn build(app: &AppHandle) -> Value {
    let profiles: Vec<Value> = profiles::load(app)
        .unwrap_or_default()
        .iter()
        .map(|p| {
            json!({
                "name": p.name,
                "engine": p.engine,
                "host": p.host,
                "port": p.port,
                "ssl_mode": p.ssl_mode,
                "ssh": p.ssh.is_some(),
            })
        })
        .collect();
    json!({
        "generated_at": logging::now_utc(),
        "app": {
            "name": "NautilusDB",
            "version": env!("CARGO_PKG_VERSION"),
            "os": std::env::consts::OS,
            "arch": std::env::consts::ARCH,
        },
        "engines": ENGINES,
        "log_file": logging::log_path().map(|path| path.display().to_string()),
        "profiles": profiles,
        "recent_connections": snapshot(&CONNECTIONS),
        "recent_errors": snapshot(&ERRORS),
        "log_tail": logging::tail(LOG_TAIL_LINES),
    })
}

/// Escribe el informe de diagnóstico en `path` o, si no se indica, en la carpeta de configuración.
pub fn export(app: &AppHandle, path: Option<String>) -> Result<String> {
    let report = build(app);
    let json = serde_json::to_string_pretty(&report)
        .map_err(|error| AppError::Storage(error.to_string()))?;
    let json = logging::redact(&json);
    let destination = match path {
        Some(path) if !path.trim().is_empty() => PathBuf::from(path),
        _ => {
            let dir = app
                .path()
                .app_config_dir()
                .map_err(|error| AppError::Storage(error.to_string()))?
                .join("diagnostics");
            fs::create_dir_all(&dir).map_err(|error| AppError::Storage(error.to_string()))?;
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs();
            dir.join(format!("nautilus-diagnostico-{stamp}.json"))
        }
    };
    if let Some(parent) = destination.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|error| AppError::Storage(error.to_string()))?;
        }
    }
    fs::write(&destination, json).map_err(|error| AppError::Storage(error.to_string()))?;
    Ok(destination.display().to_string())
}
