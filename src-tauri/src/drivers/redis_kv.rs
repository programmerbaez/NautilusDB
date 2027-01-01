use std::{
    collections::{BTreeSet, HashMap},
    sync::atomic::{AtomicI64, Ordering},
    time::Duration,
};

use async_trait::async_trait;
use redis::{
    aio::MultiplexedConnection, AsyncConnectionConfig, Client, ClientTlsConfig, ConnectionAddr,
    IntoConnectionInfo, RedisConnectionInfo, TlsCertificates, Value as Reply,
};
use serde_json::{json, Value};
use tokio::sync::Mutex;

use super::{DatabaseDriver, DbObject, ObjectColumn, ObjectDetail, ObjectIndex, RedisScanPage};
use crate::{
    edit::DocumentEdit,
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine, SslMode},
    query::{base64_encode, safe_numbers, Cell, QueryResult},
    tls::TlsMaterial,
    transfer,
};

/// Comandos que se pueden repetir sin efectos para pasar de página.
const READS: &[&str] = &[
    "LRANGE",
    "SMEMBERS",
    "ZRANGE",
    "HGETALL",
    "HKEYS",
    "HVALS",
    "KEYS",
    "XRANGE",
    "XREVRANGE",
    "ZREVRANGE",
    "HSCAN",
    "SSCAN",
    "ZSCAN",
];
const BLOCKING: &[&str] = &[
    "SUBSCRIBE",
    "PSUBSCRIBE",
    "SSUBSCRIBE",
    "MONITOR",
    "BLPOP",
    "BRPOP",
    "BZPOPMIN",
    "BZPOPMAX",
    "BLMOVE",
    "BRPOPLPUSH",
    "BLMPOP",
    "BZMPOP",
    "WAIT",
    "WAITAOF",
    "SELECT",
];
const DEFAULT_SCAN_COUNT: usize = 200;
const MAX_SCAN_COUNT: usize = 1000;
const MAX_SCAN_LOOPS: usize = 100;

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

fn is_blocking(name: &str, args: &[String]) -> bool {
    BLOCKING.contains(&name)
        || (matches!(name, "XREAD" | "XREADGROUP")
            && args.iter().any(|arg| arg.eq_ignore_ascii_case("BLOCK")))
}

fn search_pattern(term: &str) -> Option<String> {
    let term = term.trim();
    if term.is_empty() {
        return None;
    }
    let mut escaped = String::with_capacity(term.len() + 2);
    escaped.push('*');
    for ch in term.chars() {
        if matches!(ch, '\\' | '*' | '?' | '[' | ']') {
            escaped.push('\\');
        }
        escaped.push(ch);
    }
    escaped.push('*');
    Some(escaped)
}

fn parse_db(text: &str) -> Result<i64> {
    match text.trim() {
        "" => Ok(0),
        text => text
            .parse::<i64>()
            .ok()
            .filter(|db| *db >= 0)
            .ok_or_else(|| AppError::Invalid("La base de Redis es un número.".into())),
    }
}

async fn open_connection(client: &Client, db: i64) -> Result<MultiplexedConnection> {
    let info = client.get_connection_info().clone();
    let auth = info.redis_settings().clone().set_db(db);
    let info = info.set_redis_settings(auth);
    let config = AsyncConnectionConfig::new()
        .set_connection_timeout(Some(Duration::from_secs(10)))
        .set_response_timeout(Some(Duration::from_secs(10)));
    Client::open(info)
        .map_err(failed)?
        .get_multiplexed_async_connection_with_config(&config)
        .await
        .map_err(failed)
}

pub struct RedisDriver {
    client: Client,
    connections: Mutex<HashMap<i64, MultiplexedConnection>>,
    db: AtomicI64,
}

fn parse_db_schema(schema: &str) -> Option<i64> {
    schema
        .strip_prefix("db")
        .and_then(|value| value.trim().parse::<i64>().ok())
}

fn failed(e: redis::RedisError) -> AppError {
    AppError::Driver(format!("Redis: {e}"))
}

impl RedisDriver {
    pub async fn connect(
        profile: &ConnectionProfile,
        password: Option<&str>,
        tls_key_passphrase: Option<&str>,
    ) -> Result<Self> {
        let material = TlsMaterial::load(profile, tls_key_passphrase)?;
        let db = parse_db(&profile.database)?;
        let (host, port) = (profile.host.clone(), profile.port);
        let use_tls = matches!(profile.ssl_mode, SslMode::Require | SslMode::VerifyFull);
        let address = if use_tls {
            ConnectionAddr::TcpTls {
                host,
                port,
                insecure: profile.ssl_mode == SslMode::Require,
                tls_params: None,
            }
        } else {
            ConnectionAddr::Tcp(host, port)
        };
        let mut auth = RedisConnectionInfo::default();
        if !profile.user.is_empty() {
            auth = auth.set_username(&profile.user);
        }
        if let Some(password) = password {
            auth = auth.set_password(password);
        }
        let info = address
            .into_connection_info()
            .map_err(failed)?
            .set_redis_settings(auth.set_db(db));
        let client = if use_tls {
            let certificates = TlsCertificates {
                client_tls: match (&material.client_cert_pem, &material.client_key_pem) {
                    (Some(cert), Some(key)) => Some(ClientTlsConfig {
                        client_cert: cert.clone(),
                        client_key: key.clone(),
                    }),
                    _ => None,
                },
                root_cert: material.ca_pem.clone(),
            };
            let built = Client::build_with_tls(info, certificates).map_err(failed)?;
            if material.verify_hostname {
                built
            } else {
                let mut updated = built.get_connection_info().clone();
                let mut address = updated.addr().clone();
                address.set_danger_accept_invalid_hostnames(true);
                updated = updated.set_addr(address);
                Client::open(updated).map_err(failed)?
            }
        } else {
            Client::open(info).map_err(failed)?
        };
        let connection = open_connection(&client, db).await?;
        let mut connections = HashMap::new();
        connections.insert(db, connection);
        Ok(Self {
            client,
            connections: Mutex::new(connections),
            db: AtomicI64::new(db),
        })
    }

    fn current_db(&self) -> i64 {
        self.db.load(Ordering::SeqCst)
    }

    async fn connection_for(&self, db: i64) -> Result<MultiplexedConnection> {
        if let Some(connection) = self.connections.lock().await.get(&db) {
            return Ok(connection.clone());
        }
        let connection = open_connection(&self.client, db).await?;
        let mut connections = self.connections.lock().await;
        let connection = connections
            .entry(db)
            .or_insert_with(|| connection.clone())
            .clone();
        Ok(connection)
    }

    async fn connection(&self) -> Result<MultiplexedConnection> {
        self.connection_for(self.current_db()).await
    }

    async fn scan_keys(&self, db: i64) -> Result<Vec<String>> {
        let mut connection = self.connection_for(db).await?;
        let mut keys = BTreeSet::new();
        let mut cursor = 0u64;
        loop {
            let (next, batch): (u64, Vec<Vec<u8>>) = redis::cmd("SCAN")
                .arg(cursor)
                .arg("COUNT")
                .arg(DEFAULT_SCAN_COUNT)
                .query_async(&mut connection)
                .await
                .map_err(failed)?;
            keys.extend(
                batch
                    .iter()
                    .map(|k| String::from_utf8_lossy(k).into_owned()),
            );
            cursor = next;
            if cursor == 0 {
                break;
            }
        }
        Ok(keys.into_iter().collect())
    }
}

#[async_trait]
impl DatabaseDriver for RedisDriver {
    fn engine(&self) -> Engine {
        Engine::Redis
    }

    async fn ping(&self) -> Result<()> {
        let mut connection = self.connection().await?;
        redis::cmd("PING")
            .query_async::<()>(&mut connection)
            .await
            .map_err(failed)
    }

    /// Usa SCAN (nunca KEYS) y recorre todas las claves de la base activa.
    async fn list_objects(&self) -> Result<Vec<DbObject>> {
        let db = self.current_db();
        self.list_objects_in_schema(&format!("db{db}")).await
    }

    async fn list_schemas(&self) -> Result<Vec<String>> {
        Ok(vec![format!("db{}", self.current_db())])
    }

    async fn list_objects_in_schema(&self, schema: &str) -> Result<Vec<DbObject>> {
        let db = parse_db_schema(schema).unwrap_or_else(|| self.current_db());
        if db < 0 {
            return Err(AppError::Invalid("La base de Redis no es válida.".into()));
        }
        let schema = format!("db{db}");
        Ok(self
            .scan_keys(db)
            .await?
            .into_iter()
            .map(|name| DbObject {
                schema: schema.clone(),
                name,
                kind: "key".into(),
            })
            .collect())
    }

    async fn describe_object(&self, schema: &str, name: &str) -> Result<ObjectDetail> {
        let db = parse_db_schema(schema).unwrap_or_else(|| self.current_db());
        let mut connection = self.connection_for(db).await?;
        let kind: String = redis::cmd("TYPE")
            .arg(name)
            .query_async(&mut connection)
            .await
            .map_err(failed)?;
        if kind == "none" {
            return Err(AppError::Invalid(format!(
                "No se encontró la clave \"{name}\"."
            )));
        }
        let ttl: i64 = redis::cmd("TTL")
            .arg(name)
            .query_async(&mut connection)
            .await
            .map_err(failed)?;
        let size: Option<i64> = match kind.as_str() {
            "string" => redis::cmd("STRLEN")
                .arg(name)
                .query_async(&mut connection)
                .await
                .ok(),
            "hash" => redis::cmd("HLEN")
                .arg(name)
                .query_async(&mut connection)
                .await
                .ok(),
            "list" => redis::cmd("LLEN")
                .arg(name)
                .query_async(&mut connection)
                .await
                .ok(),
            "set" => redis::cmd("SCARD")
                .arg(name)
                .query_async(&mut connection)
                .await
                .ok(),
            "zset" => redis::cmd("ZCARD")
                .arg(name)
                .query_async(&mut connection)
                .await
                .ok(),
            "stream" => redis::cmd("XLEN")
                .arg(name)
                .query_async(&mut connection)
                .await
                .ok(),
            _ => None,
        };
        let empty = || ObjectColumn {
            name: String::new(),
            type_name: String::new(),
            nullable: false,
            default_value: None,
            primary_key: false,
            identity: false,
            references: None,
        };
        let mut columns = Vec::new();
        columns.push(ObjectColumn {
            name: "tipo".into(),
            type_name: kind.clone(),
            ..empty()
        });
        columns.push(ObjectColumn {
            name: "ttl".into(),
            type_name: if ttl < 0 {
                "sin expiración"
            } else {
                "segundos"
            }
            .into(),
            default_value: Some(ttl.to_string()),
            ..empty()
        });
        if let Some(size) = size {
            columns.push(ObjectColumn {
                name: "tamaño".into(),
                type_name: if kind == "string" {
                    "bytes"
                } else {
                    "elementos"
                }
                .into(),
                default_value: Some(size.to_string()),
                ..empty()
            });
        }
        let quoted = format!("\"{}\"", name.replace('\\', "\\\\").replace('"', "\\\""));
        let ttl_text = if ttl < 0 {
            "sin expiración".to_string()
        } else {
            format!("{ttl} segundos")
        };
        let ddl = format!("TYPE {quoted} -> {kind}\nTTL {quoted} -> {ttl_text}\nBASE db{db}");
        Ok(ObjectDetail {
            schema: format!("db{db}"),
            name: name.to_string(),
            kind: "key".into(),
            object_type: Some(kind),
            columns,
            indexes: Vec::<ObjectIndex>::new(),
            foreign_keys: Vec::new(),
            ddl,
        })
    }

    async fn redis_scan(
        &self,
        cursor: &str,
        search: Option<&str>,
        count: usize,
    ) -> Result<RedisScanPage> {
        let db = self.current_db();
        let mut current = match cursor.trim() {
            "" => 0,
            text => text
                .parse::<u64>()
                .map_err(|_| AppError::Invalid("Cursor de SCAN no válido.".into()))?,
        };
        let target = count.clamp(1, MAX_SCAN_COUNT);
        let pattern = search.and_then(search_pattern);
        let mut connection = self.connection().await?;
        let mut keys = BTreeSet::new();
        let mut batches = 0usize;
        loop {
            let mut command = redis::cmd("SCAN");
            command.arg(current);
            if let Some(pattern) = &pattern {
                command.arg("MATCH").arg(pattern);
            }
            command.arg("COUNT").arg(target);
            let (next, batch): (u64, Vec<Vec<u8>>) =
                command.query_async(&mut connection).await.map_err(failed)?;
            keys.extend(
                batch
                    .iter()
                    .map(|k| String::from_utf8_lossy(k).into_owned()),
            );
            current = next;
            batches += 1;
            if current == 0 || keys.len() >= target || batches >= MAX_SCAN_LOOPS {
                break;
            }
        }
        Ok(RedisScanPage {
            keys: keys.into_iter().collect(),
            cursor: current.to_string(),
            has_more: current != 0,
            database: db,
        })
    }

    async fn redis_select_database(&self, db: i64) -> Result<()> {
        if db < 0 {
            return Err(AppError::Invalid(
                "La base de Redis debe ser un número positivo.".into(),
            ));
        }
        self.connection_for(db).await?;
        self.db.store(db, Ordering::SeqCst);
        Ok(())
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
        if is_blocking(&name, rest) {
            return Err(AppError::Invalid(format!(
                "{name} no está permitido en el editor."
            )));
        }
        let pageable = READS.contains(&name.as_str());
        if page > 0 && !pageable {
            return Err(AppError::Invalid("Este comando no se pagina.".into()));
        }
        let mut connection = self.connection().await?;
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
                        | "XRANGE"
                        | "XREVRANGE"
                        | "ZREVRANGE"
                ) =>
            {
                let kind: std::result::Result<String, _> = redis::cmd("TYPE")
                    .arg(key)
                    .query_async(&mut connection)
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
            .query_async(&mut connection)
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
        let mut connection = self.connection().await?;
        let kind: String = redis::cmd("TYPE")
            .arg(name)
            .query_async(&mut connection)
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
        let mut connection = self.connection().await?;
        match action {
            "set" => {
                let bytes = value_bytes()?;
                let _: Reply = redis::cmd("SET")
                    .arg(key)
                    .arg(bytes)
                    .query_async(&mut connection)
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
                    .query_async(&mut connection)
                    .await
                    .map_err(failed)?;
                Ok(1)
            }
            "hdel" => {
                let field = require_field()?;
                let removed: i64 = redis::cmd("HDEL")
                    .arg(key)
                    .arg(field)
                    .query_async(&mut connection)
                    .await
                    .map_err(failed)?;
                Ok(removed.max(0) as u64)
            }
            "del" => {
                let removed: i64 = redis::cmd("DEL")
                    .arg(key)
                    .query_async(&mut connection)
                    .await
                    .map_err(failed)?;
                Ok(removed.max(0) as u64)
            }
            other => Err(AppError::Invalid(format!(
                "Acción de edición no admitida: {other}."
            ))),
        }
    }

    async fn disconnect(&self) {
        self.connections.lock().await.clear();
    }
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

    #[test]
    fn escapa_el_patron_de_busqueda_para_scan() {
        assert_eq!(search_pattern(""), None);
        assert_eq!(search_pattern("  "), None);
        assert_eq!(search_pattern("foo"), Some("*foo*".into()));
        assert_eq!(search_pattern("a*b?["), Some("*a\\*b\\?\\[*".into()));
    }

    #[test]
    fn detecta_comandos_bloqueantes() {
        assert!(is_blocking("SELECT", &[]));
        assert!(is_blocking("BLPOP", &["queue".into(), "0".into()]));
        assert!(is_blocking(
            "XREAD",
            &[
                "BLOCK".into(),
                "0".into(),
                "STREAMS".into(),
                "s".into(),
                "$".into()
            ]
        ));
        assert!(is_blocking("WAIT", &["1".into(), "100".into()]));
        assert!(!is_blocking(
            "XREAD",
            &["STREAMS".into(), "s".into(), "$".into()]
        ));
        assert!(!is_blocking("GET", &["key".into()]));
        assert!(!is_blocking("SET", &["key".into(), "value".into()]));
    }

    #[test]
    fn valida_la_base_de_redis() {
        assert_eq!(parse_db("").unwrap(), 0);
        assert_eq!(parse_db("3").unwrap(), 3);
        assert!(parse_db("-1").is_err());
        assert!(parse_db("abc").is_err());
    }

    #[test]
    fn divide_argumentos_con_comillas_y_escapes() {
        assert_eq!(split("").unwrap(), Vec::<String>::new());
        assert_eq!(split("   \t\n").unwrap(), Vec::<String>::new());
        assert_eq!(split("GET clave").unwrap(), vec!["GET", "clave"]);
        assert_eq!(
            split("  SET   clave   valor  ").unwrap(),
            vec!["SET", "clave", "valor"]
        );
        assert_eq!(
            split(r#"SET clave "hola mundo""#).unwrap(),
            vec!["SET", "clave", "hola mundo"]
        );
        assert_eq!(
            split("SET 'clave con espacios' 'valor'").unwrap(),
            vec!["SET", "clave con espacios", "valor"]
        );
        assert_eq!(
            split(r#"SET clave "a\"b""#).unwrap(),
            vec!["SET", "clave", "a\"b"]
        );
        assert_eq!(
            split(r#"SET clave "a\\b""#).unwrap(),
            vec!["SET", "clave", "a\\b"]
        );
        assert_eq!(
            split(r"SET clave 'a\nb'").unwrap(),
            vec!["SET", "clave", "a\\nb"]
        );
        assert_eq!(
            split(r#"SET "clave"pegada valor"#).unwrap(),
            vec!["SET", "clavepegada", "valor"]
        );

        let error = split(r#"GET "sin cierre"#).unwrap_err();
        assert!(matches!(error, AppError::Invalid(_)));
        assert!(error.detail().contains("Faltan comillas de cierre"));
        let error = split("GET 'sin cierre").unwrap_err();
        assert!(error.detail().contains("Faltan comillas de cierre"));
    }
}
