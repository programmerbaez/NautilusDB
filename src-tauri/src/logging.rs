use std::{
    fs::{self, File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, OnceLock},
    time::{SystemTime, UNIX_EPOCH},
};

use log::{Level, LevelFilter, Log, Metadata, Record};
use regex::{Captures, Regex};
use serde_json::{Map, Value};

const MAX_BYTES: u64 = 1_048_576;
const BACKUPS: usize = 3;

static SINK: OnceLock<LogSink> = OnceLock::new();
static LOG_PATH: OnceLock<PathBuf> = OnceLock::new();

/// Instala el registrador en `<config>/logs/nautilus.log`. Si falla, la app sigue sin log.
pub fn init(config_dir: &Path) {
    let path = config_dir.join("logs").join("nautilus.log");
    let Ok(sink) = LogSink::open(path.clone(), MAX_BYTES, BACKUPS) else {
        return;
    };
    let _ = LOG_PATH.set(path);
    if SINK.set(sink).is_ok() && log::set_boxed_logger(Box::new(Logger)).is_ok() {
        let level = if cfg!(debug_assertions) {
            LevelFilter::Debug
        } else {
            LevelFilter::Info
        };
        log::set_max_level(level);
    }
}

pub fn log_path() -> Option<PathBuf> {
    LOG_PATH.get().cloned()
}

/// Últimas `max_lines` líneas del archivo de log activo (ya redactadas al escribirse).
pub fn tail(max_lines: usize) -> Vec<String> {
    let Some(path) = LOG_PATH.get() else {
        return Vec::new();
    };
    let Ok(content) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let mut lines: Vec<String> = content
        .lines()
        .rev()
        .take(max_lines)
        .map(String::from)
        .collect();
    lines.reverse();
    lines
}

#[macro_export]
macro_rules! log_event {
    ($level:expr, $event:expr $(, $key:expr => $value:expr)* $(,)?) => {
        $crate::logging::emit(
            $level,
            $event,
            &[$(($key, $crate::logging::to_value(&$value))),*],
        )
    };
}

pub fn to_value<T: serde::Serialize>(value: &T) -> Value {
    serde_json::to_value(value).unwrap_or(Value::Null)
}

/// Escribe un evento estructurado en JSON, redactando todos sus valores.
pub fn emit(level: Level, event: &str, fields: &[(&str, Value)]) {
    let Some(sink) = SINK.get() else {
        return;
    };
    sink.write_line(&format_line(level, event, fields));
}

fn format_line(level: Level, event: &str, fields: &[(&str, Value)]) -> String {
    let mut record = Map::new();
    record.insert("ts".into(), Value::String(now_utc()));
    record.insert("level".into(), Value::String(level.as_str().into()));
    record.insert("event".into(), Value::String(event.into()));
    for (key, value) in fields {
        let redacted = if is_sensitive_key(key) {
            Value::String("***".into())
        } else {
            redact_value(value)
        };
        record.insert((*key).to_string(), redacted);
    }
    Value::Object(record).to_string()
}

pub fn now_utc() -> String {
    let since = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let secs = since.as_secs();
    let (year, month, day) = civil_from_days((secs / 86_400) as i64);
    let time = secs % 86_400;
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z",
        time / 3_600,
        (time % 3_600) / 60,
        time % 60,
        since.subsec_millis()
    )
}

fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if month <= 2 { year + 1 } else { year }, month, day)
}

struct Logger;

impl Log for Logger {
    fn enabled(&self, metadata: &Metadata) -> bool {
        metadata.level() <= log::max_level()
    }

    fn log(&self, record: &Record) {
        if !self.enabled(record.metadata()) {
            return;
        }
        let message = record.args().to_string();
        emit(
            record.level(),
            "log",
            &[
                ("message", Value::String(message)),
                ("target", Value::String(record.target().to_string())),
            ],
        );
    }

    fn flush(&self) {
        if let Some(sink) = SINK.get() {
            if let Ok(mut state) = sink.inner.lock() {
                let _ = state.file.flush();
            }
        }
    }
}

#[derive(Clone)]
struct LogSink {
    inner: Arc<Mutex<SinkState>>,
}

struct SinkState {
    path: PathBuf,
    file: File,
    size: u64,
    max_bytes: u64,
    backups: usize,
}

impl LogSink {
    fn open(path: PathBuf, max_bytes: u64, backups: usize) -> std::io::Result<Self> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let file = OpenOptions::new().create(true).append(true).open(&path)?;
        let size = file.metadata().map(|m| m.len()).unwrap_or(0);
        Ok(Self {
            inner: Arc::new(Mutex::new(SinkState {
                path,
                file,
                size,
                max_bytes,
                backups,
            })),
        })
    }

    fn write_line(&self, line: &str) {
        let Ok(mut state) = self.inner.lock() else {
            return;
        };
        let bytes = line.as_bytes();
        let needed = bytes.len() as u64 + 1;
        if state.max_bytes > 0 && state.size > 0 && state.size + needed > state.max_bytes {
            state.rotate();
        }
        let written = state
            .file
            .write_all(bytes)
            .and_then(|_| state.file.write_all(b"\n"));
        if written.is_ok() {
            state.size += needed;
        }
    }
}

impl SinkState {
    fn rotate(&mut self) {
        let _ = self.file.flush();
        if self.backups == 0 {
            let _ = self.file.set_len(0);
            self.size = 0;
            return;
        }
        let _ = fs::remove_file(rotated(&self.path, self.backups));
        for i in (1..self.backups).rev() {
            let _ = fs::rename(rotated(&self.path, i), rotated(&self.path, i + 1));
        }
        let _ = fs::rename(&self.path, rotated(&self.path, 1));
        match OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.path)
        {
            Ok(file) => {
                self.file = file;
                self.size = 0;
            }
            Err(_) => {
                self.size = 0;
            }
        }
    }
}

fn rotated(path: &Path, index: usize) -> PathBuf {
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("nautilus");
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("log");
    path.with_file_name(format!("{stem}.{index}.{ext}"))
}

struct Rules {
    pem: Regex,
    uri: Regex,
    bearer: Regex,
    jwt: Regex,
    key_value: Regex,
}

fn rules() -> &'static Rules {
    static RULES: OnceLock<Rules> = OnceLock::new();
    RULES.get_or_init(|| {
        let keys = concat!(
            "password|passwd|pwd|passphrase|pgpassword|secret|client[_-]?secret|",
            "token|access[_-]?token|refresh[_-]?token|api[_-]?key|apikey|",
            "private[_-]?key|secret[_-]?key|auth[_-]?token|session[_-]?key|",
            "authorization|credentials?"
        );
        Rules {
            pem: Regex::new(
                r"(?s)-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----.*?-----END [A-Z0-9 ]*PRIVATE KEY-----",
            )
            .unwrap(),
            uri: Regex::new(r#"(?i)\b([a-z][a-z0-9+.-]*://)([^\s:@/?"'&]*):([^\s@/?"'&]+)@"#)
                .unwrap(),
            bearer: Regex::new(r"(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]+").unwrap(),
            jwt: Regex::new(r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b").unwrap(),
            key_value: Regex::new(&format!(
                r#"(?i)(?P<pre>"?\b)(?P<name>{keys})(?P<post>\b"?)(?P<sep>\s*[:=]\s*)(?P<value>"[^"]*"|'[^']*'|[^\s,;}}&]+)"#
            ))
            .unwrap(),
        }
    })
}

/// Oculta contraseñas, tokens, claves privadas y credenciales de cadenas de conexión.
pub fn redact(input: &str) -> String {
    let rules = rules();
    let mut out = rules
        .pem
        .replace_all(input, "[CLAVE PRIVADA REDACTADA]")
        .into_owned();
    out = rules.uri.replace_all(&out, "${1}${2}:***@").into_owned();
    out = rules.bearer.replace_all(&out, "${1} ***").into_owned();
    out = rules.jwt.replace_all(&out, "***").into_owned();
    out = rules
        .key_value
        .replace_all(&out, |caps: &Captures| {
            let value = &caps["value"];
            let mask = if value.starts_with('"') {
                "\"***\""
            } else if value.starts_with('\'') {
                "'***'"
            } else {
                "***"
            };
            format!(
                "{}{}{}{}{}",
                &caps["pre"], &caps["name"], &caps["post"], &caps["sep"], mask
            )
        })
        .into_owned();
    out
}

fn redact_value(value: &Value) -> Value {
    match value {
        Value::String(text) => Value::String(redact(text)),
        Value::Array(items) => Value::Array(items.iter().map(redact_value).collect()),
        Value::Object(map) => Value::Object(
            map.iter()
                .map(|(key, value)| {
                    let redacted = if is_sensitive_key(key) {
                        Value::String("***".into())
                    } else {
                        redact_value(value)
                    };
                    (key.clone(), redacted)
                })
                .collect(),
        ),
        other => other.clone(),
    }
}

fn is_sensitive_key(key: &str) -> bool {
    let normalized: String = key
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_lowercase();
    let needles = [
        "password",
        "passwd",
        "passphrase",
        "secret",
        "token",
        "apikey",
        "privatekey",
        "credential",
        "authorization",
    ];
    normalized == "pwd" || needles.iter().any(|needle| normalized.contains(needle))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_connection_string_credentials() {
        assert_eq!(
            redact("postgres://admin:s3cr3t@db.example.com:5432/app?sslmode=require"),
            "postgres://admin:***@db.example.com:5432/app?sslmode=require"
        );
        assert_eq!(
            redact("redis://:supersecreto@127.0.0.1:6379/0"),
            "redis://:***@127.0.0.1:6379/0"
        );
        assert_eq!(
            redact("mongodb+srv://user:clave%40con%2Fsimbolos@cluster.mongo.net"),
            "mongodb+srv://user:***@cluster.mongo.net"
        );
    }

    #[test]
    fn redacts_password_pairs_and_json_fields() {
        assert_eq!(redact("password=hunter2 host=db"), "password=*** host=db");
        assert_eq!(
            redact("PGPASSWORD=\"secreto\" user=app"),
            "PGPASSWORD=\"***\" user=app"
        );
        assert_eq!(
            redact(r#"{"user":"ana","password":"hunter2"}"#),
            r#"{"user":"ana","password":"***"}"#
        );
        assert_eq!(redact("passphrase: 'mifrase'"), "passphrase: '***'");
    }

    #[test]
    fn redacts_tokens_and_authorization_headers() {
        assert_eq!(
            redact("Authorization: Bearer abc.def-123_456"),
            "Authorization: *** ***"
        );
        assert_eq!(
            redact("token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.firma_segura"),
            "token=***"
        );
        assert_eq!(redact("api_key: sk-1234567890abcdef"), "api_key: ***");
    }

    #[test]
    fn redacts_private_key_blocks() {
        let key = "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\n-----END OPENSSH PRIVATE KEY-----";
        let output = redact(&format!("error al leer la clave: {key}"));
        assert_eq!(output, "error al leer la clave: [CLAVE PRIVADA REDACTADA]");
        assert!(!output.contains("b3BlbnNzaC1rZXktdjEAAAAA"));
    }

    #[test]
    fn keeps_plain_messages_untouched() {
        assert_eq!(
            redact("No se pudo conectar con el servidor: tiempo de espera agotado"),
            "No se pudo conectar con el servidor: tiempo de espera agotado"
        );
    }

    #[test]
    fn formatted_events_are_json_and_never_include_secrets() {
        let line = format_line(
            Level::Error,
            "error",
            &[
                ("code", Value::String("auth".into())),
                (
                    "message",
                    Value::String(
                        "fallo postgres://admin:s3cr3t@db.local:5432/app password=hunter2".into(),
                    ),
                ),
                ("password", Value::String("oculta".into())),
            ],
        );
        assert!(!line.contains("s3cr3t"));
        assert!(!line.contains("hunter2"));
        assert!(!line.contains("oculta"));
        let parsed: Value = serde_json::from_str(&line).unwrap();
        assert_eq!(parsed["event"], "error");
        assert_eq!(parsed["code"], "auth");
        assert!(parsed["message"]
            .as_str()
            .unwrap()
            .contains("postgres://admin:***@db.local:5432/app"));
        assert_eq!(parsed["password"], "***");
    }

    #[test]
    fn formats_utc_dates() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(19_723), (2024, 1, 1));
    }

    #[test]
    fn rotates_log_files_by_size() {
        let dir = std::env::temp_dir().join(format!("nautilus-log-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join("nautilus.log");
        let sink = LogSink::open(path.clone(), 120, 2).unwrap();
        for i in 0..40 {
            sink.write_line(&format!("linea-{i:02}"));
        }
        let active = fs::metadata(&path).unwrap().len();
        assert!(
            active <= 120,
            "el log activo supera el tamaño máximo: {active}"
        );
        assert!(rotated(&path, 1).exists());
        assert!(rotated(&path, 2).exists());
        assert!(!rotated(&path, 3).exists());
        let _ = fs::remove_dir_all(dir);
    }
}
