use std::{collections::BTreeSet, time::Duration};

use async_trait::async_trait;
use redis::{
    aio::MultiplexedConnection, AsyncConnectionConfig, Client, ConnectionAddr, IntoConnectionInfo,
    RedisConnectionInfo, Value as Reply,
};
use serde_json::{json, Value};

use super::{DatabaseDriver, DbObject};
use crate::{
    edit::DocumentEdit,
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine, SslMode},
    query::{base64_encode, safe_numbers, Cell, QueryResult},
    transfer,
};

/// Comandos que se pueden repetir sin efectos para pasar de página.
const READS: [&str; 7] = [
    "LRANGE", "SMEMBERS", "ZRANGE", "HGETALL", "HKEYS", "HVALS", "KEYS",
];
const BLOCKING: [&str; 8] = [
    "SUBSCRIBE",
    "PSUBSCRIBE",
    "SSUBSCRIBE",
    "MONITOR",
    "BLPOP",
    "BRPOP",
    "BLMOVE",
    "SELECT",
];

/// Separa argumentos respetando comillas simples y dobles.
fn split(line: &str) -> Result<Vec<String>> {
    let mut args = Vec::new();
    let mut current: Option<String> = None;
    let mut quote = None;
    let mut chars = line.chars();
    while let Some(c) = chars.next() {
        match quote {
            Some(q) if c == q => quote = None,
            Some('"') if c == '\\' => current.get_or_insert_default().extend(chars.next()),
            Some(_) => current.get_or_insert_default().push(c),
            None if c == '"' || c == '\'' => {
                quote = Some(c);
                current.get_or_insert_default();
            }
            None if c.is_whitespace() => args.extend(current.take()),
            None => current.get_or_insert_default().push(c),
        }
    }
    if quote.is_some() {
        return Err(AppError::Invalid("Faltan comillas de cierre.".into()));
    }
    args.extend(current);
    Ok(args)
}

fn bulk_string(bytes: &[u8]) -> Value {
    match std::str::from_utf8(bytes) {
        Ok(text) => json!(text),
        Err(_) => json!({
            "$binary": { "base64": base64_encode(bytes), "length": bytes.len() }
        }),
    }
}

fn to_json(reply: Reply) -> Value {
    match reply {
        Reply::Nil => Value::Null,
        Reply::Int(n) => json!(n),
        Reply::Okay => json!("OK"),
        Reply::SimpleString(s) => json!(s),
        Reply::BulkString(b) => bulk_string(&b),
        Reply::Array(items) => Value::Array(items.into_iter().map(to_json).collect()),
        other => json!(format!("{other:?}")),
    }
}

const MAX_KEYS: usize = 500;

pub struct RedisDriver {
    connection: MultiplexedConnection,
    db: i64,
}

fn failed(e: redis::RedisError) -> AppError {
    AppError::Driver(format!("Redis: {e}"))
}

impl RedisDriver {
    pub async fn connect(profile: &ConnectionProfile, password: Option<&str>) -> Result<Self> {
        let db = match profile.database.trim() {
            "" => 0,
            text => text
                .parse()
                .map_err(|_| AppError::Invalid("La base de Redis es un número.".into()))?,
        };
        let (host, port) = (profile.host.clone(), profile.port);
        let address = match profile.ssl_mode {
            SslMode::Require | SslMode::VerifyFull => ConnectionAddr::TcpTls {
                host,
                port,
                insecure: profile.ssl_mode == SslMode::Require,
                tls_params: None,
            },
            _ => ConnectionAddr::Tcp(host, port),
        };
        let mut auth = RedisConnectionInfo::default().set_db(db);
        if !profile.user.is_empty() {
            auth = auth.set_username(&profile.user);
        }
        if let Some(password) = password {
            auth = auth.set_password(password);
        }
        let info = address
            .into_connection_info()
            .map_err(failed)?
            .set_redis_settings(auth);
        let config = AsyncConnectionConfig::new()
            .set_connection_timeout(Some(Duration::from_secs(10)))
            .set_response_timeout(Some(Duration::from_secs(10)));
        let connection = Client::open(info)
            .map_err(failed)?
            .get_multiplexed_async_connection_with_config(&config)
            .await
            .map_err(failed)?;
        Ok(Self { connection, db })
    }
}

#[async_trait]
impl DatabaseDriver for RedisDriver {
    fn engine(&self) -> Engine {
        Engine::Redis
    }

    async fn ping(&self) -> Result<()> {
        redis::cmd("PING")
            .query_async::<()>(&mut self.connection.clone())
            .await
            .map_err(failed)
    }

    /// Usa SCAN (nunca KEYS) y se detiene al reunir unas 500 claves.
    async fn list_objects(&self) -> Result<Vec<DbObject>> {
        let mut connection = self.connection.clone();
        let mut keys = BTreeSet::new();
        let mut cursor = 0u64;
        for _ in 0..1000 {
            let (next, batch): (u64, Vec<Vec<u8>>) = redis::cmd("SCAN")
                .arg(cursor)
                .arg("COUNT")
                .arg(200)
                .query_async(&mut connection)
                .await
                .map_err(failed)?;
            keys.extend(
                batch
                    .iter()
                    .map(|k| String::from_utf8_lossy(k).into_owned()),
            );
            cursor = next;
            if cursor == 0 || keys.len() >= MAX_KEYS {
                break;
            }
        }
        let partial = cursor != 0 || keys.len() > MAX_KEYS;
        let schema = format!("db{}", self.db);
        let object = |name: String, kind: &str| DbObject {
            schema: schema.clone(),
            name,
            kind: kind.into(),
        };
        let mut objects: Vec<_> = keys
            .into_iter()
            .take(MAX_KEYS)
            .map(|k| object(k, "key"))
            .collect();
        if partial {
            objects.push(object("more-keys".into(), "notice"));
        }
        Ok(objects)
    }

    async fn execute_query(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
    ) -> Result<QueryResult> {
        let args = split(query)?;
        let Some((name, rest)) = args.split_first() else {
            return Err(AppError::Invalid("Escribe un comando.".into()));
        };
        let name = name.to_uppercase();
        if BLOCKING.contains(&name.as_str()) {
            return Err(AppError::Invalid(format!(
                "{name} no está permitido en el editor."
            )));
        }
        let pageable = READS.contains(&name.as_str());
        if page > 0 && !pageable {
            return Err(AppError::Invalid("Este comando no se pagina.".into()));
        }
        let edit = match rest.first() {
            Some(key)
                if matches!(
                    name.as_str(),
                    "GET"
                        | "HGETALL"
                        | "HGET"
                        | "LRANGE"
                        | "SMEMBERS"
                        | "ZRANGE"
                        | "HKEYS"
                        | "HVALS"
                ) =>
            {
                let kind: std::result::Result<String, _> = redis::cmd("TYPE")
                    .arg(key)
                    .query_async(&mut self.connection.clone())
                    .await;
                kind.ok().map(|kind| DocumentEdit::Redis {
                    key: key.clone(),
                    kind,
                })
            }
            _ => None,
        };
        let reply: Reply = redis::cmd(&name)
            .arg(rest)
            .query_async(&mut self.connection.clone())
            .await
            .map_err(failed)?;
        let mut items = match to_json(reply) {
            Value::Array(items) => items,
            single => vec![single],
        };
        let start = page.saturating_mul(page_size).min(items.len());
        let has_more = pageable && items.len() > start + page_size;
        let documents = items
            .drain(start..)
            .take(page_size)
            .map(safe_numbers)
            .collect();
        Ok(QueryResult::Documents {
            documents,
            has_more,
            edit,
        })
    }

    async fn default_query(&self, _schema: &str, name: &str) -> Result<String> {
        let kind: String = redis::cmd("TYPE")
            .arg(name)
            .query_async(&mut self.connection.clone())
            .await
            .map_err(failed)?;
        let key = format!("\"{}\"", name.replace('\\', "\\\\").replace('"', "\\\""));
        Ok(match kind.as_str() {
            "hash" => format!("HGETALL {key}"),
            "list" => format!("LRANGE {key} 0 -1"),
            "set" => format!("SMEMBERS {key}"),
            "zset" => format!("ZRANGE {key} 0 -1 WITHSCORES"),
            "stream" => format!("XRANGE {key} - + COUNT 100"),
            _ => format!("GET {key}"),
        })
    }

    async fn redis_edit(
        &self,
        key: &str,
        action: &str,
        field: Option<&str>,
        value: Option<&Cell>,
    ) -> Result<u64> {
        if key.is_empty() {
            return Err(AppError::Invalid("Indica la clave a editar.".into()));
        }
        let value_bytes = || -> Result<Vec<u8>> {
            let cell = value.ok_or_else(|| AppError::Invalid("Falta el valor.".into()))?;
            match cell {
                Cell::Null => Err(AppError::Invalid("Redis no admite NULL como valor.".into())),
                Cell::Binary { base64, .. } => transfer::base64_decode(base64)
                    .ok_or_else(|| AppError::Invalid("Binario no válido.".into())),
                Cell::Bool { value } => Ok(if *value { b"1".to_vec() } else { b"0".to_vec() }),
                Cell::Text { value }
                | Cell::Number { value }
                | Cell::Json { value }
                | Cell::Date { value } => Ok(value.as_bytes().to_vec()),
            }
        };
        let require_field = || -> Result<&str> {
            field
                .filter(|name| !name.is_empty())
                .ok_or_else(|| AppError::Invalid("Indica el campo del hash.".into()))
        };
        match action {
            "set" => {
                let bytes = value_bytes()?;
                let _: Reply = redis::cmd("SET")
                    .arg(key)
                    .arg(bytes)
                    .query_async(&mut self.connection.clone())
                    .await
                    .map_err(failed)?;
                Ok(1)
            }
            "hset" => {
                let field = require_field()?;
                let bytes = value_bytes()?;
                let _: i64 = redis::cmd("HSET")
                    .arg(key)
                    .arg(field)
                    .arg(bytes)
                    .query_async(&mut self.connection.clone())
                    .await
                    .map_err(failed)?;
                Ok(1)
            }
            "hdel" => {
                let field = require_field()?;
                let removed: i64 = redis::cmd("HDEL")
                    .arg(key)
                    .arg(field)
                    .query_async(&mut self.connection.clone())
                    .await
                    .map_err(failed)?;
                Ok(removed.max(0) as u64)
            }
            "del" => {
                let removed: i64 = redis::cmd("DEL")
                    .arg(key)
                    .query_async(&mut self.connection.clone())
                    .await
                    .map_err(failed)?;
                Ok(removed.max(0) as u64)
            }
            other => Err(AppError::Invalid(format!(
                "Acción de edición no admitida: {other}."
            ))),
        }
    }

    async fn disconnect(&self) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn conserva_bulk_string_binario_sin_perdida() {
        assert_eq!(
            to_json(Reply::BulkString(vec![0xff, 0x00, 0xfe])),
            json!({ "$binary": { "base64": "/wD+", "length": 3 } })
        );
        assert_eq!(to_json(Reply::BulkString(b"hola".to_vec())), json!("hola"));
        assert_eq!(to_json(Reply::Nil), Value::Null);
    }
}
