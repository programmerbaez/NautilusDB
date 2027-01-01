use serde_json::Value;

use crate::{
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine},
};

const QUERY_ERROR: &str =
    "El perfil está en modo solo lectura; solo se permiten consultas de lectura.";
const SCRIPT_ERROR: &str =
    "El perfil está en modo solo lectura; el script contiene sentencias de escritura.";

pub fn ensure_query_allowed(profile: &ConnectionProfile, query: &str) -> Result<()> {
    if !profile.read_only {
        return Ok(());
    }
    let allowed = match profile.engine {
        Engine::Postgresql | Engine::Mariadb | Engine::Sqlite => {
            sql_read_only(query, profile.engine)
        }
        Engine::Redis => redis_read_only(query),
        Engine::Mongodb => mongo_read_only(query),
    };
    if allowed {
        Ok(())
    } else {
        Err(AppError::ReadOnly(QUERY_ERROR.into()))
    }
}

pub fn ensure_script_allowed(profile: &ConnectionProfile, script: &str) -> Result<()> {
    if !profile.read_only {
        return Ok(());
    }
    if sql_read_only(script, profile.engine) {
        Ok(())
    } else {
        Err(AppError::ReadOnly(SCRIPT_ERROR.into()))
    }
}

pub fn ensure_writable(profile: &ConnectionProfile, detail: &str) -> Result<()> {
    if profile.read_only {
        Err(AppError::ReadOnly(format!(
            "El perfil está en modo solo lectura; {detail}."
        )))
    } else {
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum SqlToken {
    Word {
        text: String,
        depth: usize,
        function: bool,
    },
    Semicolon,
}

impl SqlToken {
    fn word(&self) -> Option<&str> {
        match self {
            Self::Word { text, .. } => Some(text),
            Self::Semicolon => None,
        }
    }

    fn depth(&self) -> usize {
        match self {
            Self::Word { depth, .. } => *depth,
            Self::Semicolon => 0,
        }
    }
}

fn is_word_start(byte: u8) -> bool {
    byte.is_ascii_alphabetic() || byte == b'_'
}

fn is_word_part(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'$'
}

/// Tokeniza SQL ignorando literales, identificadores entrecomillados y comentarios.
fn sql_tokens(sql: &str, engine: Engine) -> Vec<SqlToken> {
    let bytes = sql.as_bytes();
    let hash_comments = engine == Engine::Mariadb;
    let mut tokens = Vec::new();
    let mut depth = 0usize;
    let mut i = 0usize;
    while i < bytes.len() {
        let byte = bytes[i];
        if byte.is_ascii_whitespace() {
            i += 1;
            continue;
        }
        if byte == b'-' && bytes.get(i + 1) == Some(&b'-') {
            i += 2;
            while i < bytes.len() && bytes[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        if hash_comments && byte == b'#' {
            while i < bytes.len() && bytes[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        if byte == b'/' && bytes.get(i + 1) == Some(&b'*') {
            if bytes.get(i + 2) == Some(&b'!') {
                // Comentarios ejecutables de MySQL: su contenido se ejecuta, así que se analiza.
                i += 3;
                continue;
            }
            i += 2;
            while i + 1 < bytes.len() && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                i += 1;
            }
            i = (i + 2).min(bytes.len());
            continue;
        }
        if byte == b'$' {
            let mut end = i + 1;
            while end < bytes.len() && (bytes[end].is_ascii_alphanumeric() || bytes[end] == b'_') {
                end += 1;
            }
            if bytes.get(end) == Some(&b'$') {
                let delimiter = &sql[i..=end];
                let rest = &sql[end + 1..];
                i = rest
                    .find(delimiter)
                    .map_or(bytes.len(), |offset| end + 1 + offset + delimiter.len());
                continue;
            }
        }
        if matches!(byte, b'\'' | b'"' | b'`') {
            let quote = byte;
            i += 1;
            while i < bytes.len() {
                if bytes[i] == quote {
                    if bytes.get(i + 1) == Some(&quote) {
                        i += 2;
                        continue;
                    }
                    i += 1;
                    break;
                }
                i += 1;
            }
            continue;
        }
        if is_word_start(byte) {
            let start = i;
            i += 1;
            while i < bytes.len() && is_word_part(bytes[i]) {
                i += 1;
            }
            let text = sql[start..i].to_ascii_uppercase();
            let function = bytes.get(i) == Some(&b'(');
            tokens.push(SqlToken::Word {
                text,
                depth,
                function,
            });
            continue;
        }
        if byte == b'(' {
            depth += 1;
            i += 1;
            continue;
        }
        if byte == b')' {
            depth = depth.saturating_sub(1);
            i += 1;
            continue;
        }
        if byte == b';' && depth == 0 {
            tokens.push(SqlToken::Semicolon);
            i += 1;
            continue;
        }
        i += 1;
    }
    tokens
}

const SQL_FORBIDDEN: &[&str] = &[
    "INSERT",
    "UPDATE",
    "DELETE",
    "MERGE",
    "UPSERT",
    "REPLACE",
    "CREATE",
    "ALTER",
    "DROP",
    "TRUNCATE",
    "RENAME",
    "GRANT",
    "REVOKE",
    "COMMENT",
    "CALL",
    "DO",
    "COPY",
    "VACUUM",
    "REINDEX",
    "CLUSTER",
    "REFRESH",
    "ANALYZE",
    "LOCK",
    "UNLOCK",
    "SET",
    "RESET",
    "ATTACH",
    "DETACH",
    "INTO",
    "LOAD",
    "IMPORT",
    "EXPORT",
    "HANDLER",
    "OPTIMIZE",
    "REPAIR",
    "INSTALL",
    "UNINSTALL",
    "SHUTDOWN",
    "KILL",
    "NEXTVAL",
    "SETVAL",
    "SET_CONFIG",
    "GET_LOCK",
    "RELEASE_LOCK",
    "RELEASE_ALL_LOCKS",
    "PG_ADVISORY_LOCK",
    "PG_ADVISORY_LOCK_SHARED",
    "PG_ADVISORY_XACT_LOCK",
    "PG_ADVISORY_XACT_LOCK_SHARED",
    "PG_TRY_ADVISORY_LOCK",
    "PG_TRY_ADVISORY_XACT_LOCK",
    "LO_IMPORT",
    "LO_EXPORT",
    "LO_CREAT",
    "LO_UNLINK",
];

const SQL_READ_STARTS: &[&str] = &[
    "SELECT", "WITH", "VALUES", "TABLE", "SHOW", "DESCRIBE", "DESC", "EXPLAIN",
];

const SQLITE_READ_PRAGMAS: &[&str] = &[
    "TABLE_INFO",
    "TABLE_XINFO",
    "TABLE_LIST",
    "INDEX_LIST",
    "INDEX_INFO",
    "INDEX_XINFO",
    "FOREIGN_KEY_LIST",
    "DATABASE_LIST",
    "COLLATION_LIST",
    "FUNCTION_LIST",
    "PRAGMA_LIST",
    "COMPILE_OPTIONS",
    "INTEGRITY_CHECK",
    "QUICK_CHECK",
    "FREELIST_COUNT",
    "PAGE_COUNT",
    "PAGE_SIZE",
    "ENCODING",
];

fn sql_statement_read_only(statement: &[SqlToken], engine: Engine) -> bool {
    if statement.is_empty() {
        return true;
    }
    let words: Vec<&SqlToken> = statement
        .iter()
        .filter(|token| matches!(token, SqlToken::Word { .. }))
        .collect();
    if words.is_empty() {
        return true;
    }
    for token in &words {
        let SqlToken::Word { text, function, .. } = token else {
            continue;
        };
        if matches!(
            text.as_str(),
            "INSERT" | "UPDATE" | "DELETE" | "MERGE" | "REPLACE"
        ) && *function
        {
            continue;
        }
        if SQL_FORBIDDEN.contains(&text.as_str()) {
            return false;
        }
    }
    let top: Vec<&str> = words
        .iter()
        .filter(|token| token.depth() == 0)
        .filter_map(|token| token.word())
        .collect();
    if top.is_empty() {
        return true;
    }
    for pair in top.windows(2) {
        if pair[0] == "FOR" && matches!(pair[1], "SHARE" | "UPDATE" | "KEY" | "NO") {
            return false;
        }
    }
    if top[0] == "PRAGMA" {
        if engine != Engine::Sqlite || top.len() < 2 {
            return engine == Engine::Sqlite && top.len() >= 2;
        }
        return SQLITE_READ_PRAGMAS.contains(&top[1]);
    }
    if !SQL_READ_STARTS.contains(&top[0]) {
        return false;
    }
    match top[0] {
        "WITH" => top
            .iter()
            .any(|word| matches!(*word, "SELECT" | "VALUES" | "TABLE")),
        "EXPLAIN" => top
            .iter()
            .skip(1)
            .any(|word| matches!(*word, "SELECT" | "WITH" | "VALUES" | "TABLE" | "SHOW")),
        _ => true,
    }
}

fn sql_read_only(sql: &str, engine: Engine) -> bool {
    let tokens = sql_tokens(sql, engine);
    let mut current = Vec::new();
    for token in tokens {
        if matches!(token, SqlToken::Semicolon) {
            if !sql_statement_read_only(&current, engine) {
                return false;
            }
            current.clear();
        } else {
            current.push(token);
        }
    }
    sql_statement_read_only(&current, engine)
}

const REDIS_READ_COMMANDS: &[&str] = &[
    "GET",
    "MGET",
    "GETRANGE",
    "STRLEN",
    "EXISTS",
    "TYPE",
    "TTL",
    "PTTL",
    "EXPIRETIME",
    "PEXPIRETIME",
    "KEYS",
    "SCAN",
    "HSCAN",
    "SSCAN",
    "ZSCAN",
    "HGET",
    "HMGET",
    "HGETALL",
    "HKEYS",
    "HVALS",
    "HLEN",
    "HEXISTS",
    "HSTRLEN",
    "HRANDFIELD",
    "LRANGE",
    "LLEN",
    "LINDEX",
    "LPOS",
    "SMEMBERS",
    "SISMEMBER",
    "SMISMEMBER",
    "SCARD",
    "SRANDMEMBER",
    "SDIFF",
    "SINTER",
    "SUNION",
    "ZRANGE",
    "ZREVRANGE",
    "ZRANGEBYSCORE",
    "ZREVRANGEBYSCORE",
    "ZRANGEBYLEX",
    "ZREVRANGEBYLEX",
    "ZRANK",
    "ZREVRANK",
    "ZSCORE",
    "ZMSCORE",
    "ZCARD",
    "ZCOUNT",
    "ZLEXCOUNT",
    "ZRANDMEMBER",
    "ZDIFF",
    "ZINTER",
    "ZUNION",
    "XRANGE",
    "XREVRANGE",
    "XLEN",
    "XINFO",
    "XPENDING",
    "XREAD",
    "PFCOUNT",
    "BITCOUNT",
    "BITPOS",
    "BITFIELD_RO",
    "GETBIT",
    "DUMP",
    "OBJECT",
    "RANDOMKEY",
    "DBSIZE",
    "INFO",
    "TIME",
    "ECHO",
    "PING",
    "LASTSAVE",
    "ROLE",
    "COMMAND",
    "MEMORY",
];

fn redis_command_name(query: &str) -> Option<String> {
    let mut chars = query.trim_start().chars().peekable();
    let mut name = String::new();
    let mut quote = None;
    while let Some(ch) = chars.next() {
        match quote {
            Some(q) if ch == q => quote = None,
            Some('"') if ch == '\\' => {
                if let Some(next) = chars.next() {
                    name.push(next);
                }
            }
            Some(_) => name.push(ch),
            None if ch == '"' || ch == '\'' => quote = Some(ch),
            None if ch.is_whitespace() => break,
            None => name.push(ch),
        }
    }
    if name.is_empty() {
        None
    } else {
        Some(name.to_ascii_uppercase())
    }
}

fn redis_read_only(query: &str) -> bool {
    match redis_command_name(query) {
        None => true,
        Some(name) => REDIS_READ_COMMANDS.contains(&name.as_str()),
    }
}

fn mongo_has_write_stage(value: &Value) -> bool {
    match value {
        Value::Array(items) => items.iter().any(mongo_has_write_stage),
        Value::Object(map) => {
            if map.contains_key("$out") || map.contains_key("$merge") {
                return true;
            }
            map.values().any(mongo_has_write_stage)
        }
        _ => false,
    }
}

fn mongo_read_only(query: &str) -> bool {
    let Ok(value) = serde_json::from_str::<Value>(query) else {
        // La sintaxis inválida la rechaza el driver; aquí no se oculta como error de solo lectura.
        return true;
    };
    let Some(object) = value.as_object() else {
        return true;
    };
    let operation = object
        .get("operation")
        .and_then(Value::as_str)
        .map(|name| name.to_ascii_lowercase());
    if matches!(
        operation.as_deref(),
        Some("insertone" | "updatemany" | "deletemany")
    ) {
        return false;
    }
    if operation.as_deref() == Some("aggregate")
        && object.get("pipeline").is_some_and(mongo_has_write_stage)
    {
        return false;
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profiles::SslMode;

    fn profile(engine: Engine, read_only: bool) -> ConnectionProfile {
        ConnectionProfile {
            id: "p".into(),
            name: "Prueba".into(),
            engine,
            host: "localhost".into(),
            port: 5432,
            database: "db".into(),
            user: "user".into(),
            ssl_mode: SslMode::Disable,
            tls_ca_path: String::new(),
            tls_client_cert_path: String::new(),
            tls_client_key_path: String::new(),
            tls_verify_hostname: true,
            ssh: None,
            read_only,
            group: String::new(),
            color: String::new(),
            order: 0,
            timeout_secs: 60,
        }
    }

    #[test]
    fn sql_permite_lecturas_y_rechaza_escrituras() {
        let pg = Engine::Postgresql;
        for query in [
            "SELECT * FROM pedidos",
            "  -- comentario\nSELECT 1",
            "SELECT 'DELETE FROM pedidos' AS texto",
            "SELECT $tag$UPDATE pedidos SET x = 1$tag$ AS texto",
            "WITH x AS (SELECT 1 AS n) SELECT n FROM x",
            "EXPLAIN SELECT * FROM pedidos",
            "SHOW search_path",
            "VALUES (1), (2)",
            "SELECT replace(nombre, 'a', 'b') FROM clientes",
            "/* DROP TABLE pedidos; */ SELECT 1",
            "SELECT 1; SELECT 2;",
        ] {
            assert!(sql_read_only(query, pg), "debería permitir: {query}");
        }
        for query in [
            "INSERT INTO pedidos VALUES (1)",
            "UPDATE pedidos SET estado = 'x'",
            "DELETE FROM pedidos",
            "DROP TABLE pedidos",
            "TRUNCATE pedidos",
            "CREATE TABLE x (id int)",
            "ALTER TABLE pedidos ADD COLUMN x int",
            "GRANT ALL ON pedidos TO public",
            "SET search_path = public",
            "CALL procedimiento()",
            "COPY pedidos TO '/tmp/x'",
            "WITH x AS (DELETE FROM pedidos RETURNING *) SELECT * FROM x",
            "SELECT * INTO nueva FROM pedidos",
            "SELECT * FROM pedidos FOR UPDATE",
            "SELECT * FROM pedidos FOR SHARE",
            "EXPLAIN ANALYZE SELECT * FROM pedidos",
            "SELECT 1; DELETE FROM pedidos;",
            "SELECT nextval('secuencia')",
            "SELECT pg_advisory_lock(1)",
            "SELECT * FROM pedidos /* ; */; UPDATE pedidos SET x = 1",
        ] {
            assert!(!sql_read_only(query, pg), "debería rechazar: {query}");
        }
    }

    #[test]
    fn sql_respeta_pragmas_de_sqlite_y_comentarios_de_mariadb() {
        assert!(sql_read_only(
            "PRAGMA table_info('pedidos')",
            Engine::Sqlite
        ));
        assert!(!sql_read_only("PRAGMA user_version = 1", Engine::Sqlite));
        assert!(!sql_read_only("PRAGMA journal_mode(WAL)", Engine::Sqlite));
        assert!(!sql_read_only("PRAGMA optimize", Engine::Sqlite));
        assert!(!sql_read_only(
            "ATTACH DATABASE '/tmp/x.db' AS x",
            Engine::Sqlite
        ));
        assert!(sql_read_only(
            "# DELETE FROM pedidos\nSELECT 1",
            Engine::Mariadb
        ));
        assert!(!sql_read_only(
            "/*!50000 DELETE FROM pedidos */",
            Engine::Mariadb
        ));
        assert!(!sql_read_only(
            "SELECT 1; DELETE FROM pedidos",
            Engine::Mariadb
        ));
    }

    #[test]
    fn redis_permite_lecturas_y_rechaza_comandos_de_escritura() {
        for query in [
            "GET \"clave\"",
            "HGETALL hash",
            "SCAN 0 MATCH \"a*\"",
            "TTL clave",
        ] {
            assert!(redis_read_only(query), "debería permitir: {query}");
        }
        for query in [
            "SET \"clave\" valor",
            "\"SET\" clave valor",
            "HSET hash campo valor",
            "DEL clave",
            "FLUSHALL",
            "EVAL \"return 1\" 0",
            "MULTI",
            "CONFIG SET save \"\"",
            "SCRIPT FLUSH",
            "XREADGROUP GROUP g c STREAMS s >",
        ] {
            assert!(!redis_read_only(query), "debería rechazar: {query}");
        }
    }

    #[test]
    fn mongo_permite_lecturas_y_rechaza_escrituras_y_pipelines_que_escriben() {
        for query in [
            r#"{"operation":"find","collection":"pedidos","filter":{}}"#,
            r#"{"operation":"aggregate","collection":"pedidos","pipeline":[{"$match":{}}]}"#,
            r#"{"operation":"countDocuments","collection":"pedidos"}"#,
            r#"{"operation":"distinct","collection":"pedidos","field":"estado"}"#,
            "not json",
        ] {
            assert!(mongo_read_only(query), "debería permitir: {query}");
        }
        for query in [
            r#"{"operation":"insertOne","collection":"pedidos","document":{"x":1}}"#,
            r#"{"operation":"updateMany","collection":"pedidos","filter":{},"update":{"$set":{"x":1}}}"#,
            r#"{"operation":"deleteMany","collection":"pedidos","filter":{}}"#,
            r#"{"operation":"aggregate","collection":"pedidos","pipeline":[{"$out":"copia"}]}"#,
            r#"{"operation":"aggregate","collection":"pedidos","pipeline":[{"$merge":{"into":"copia"}}]}"#,
        ] {
            assert!(!mongo_read_only(query), "debería rechazar: {query}");
        }
    }

    #[test]
    fn solo_aplica_cuando_el_perfil_es_de_solo_lectura() {
        let writable = profile(Engine::Postgresql, false);
        assert!(ensure_query_allowed(&writable, "DELETE FROM t").is_ok());
        let read_only = profile(Engine::Postgresql, true);
        assert!(ensure_query_allowed(&read_only, "SELECT 1").is_ok());
        let error = ensure_query_allowed(&read_only, "DELETE FROM t").unwrap_err();
        assert_eq!(error.code(), crate::error::ErrorCode::ReadOnly);
        assert!(error.detail().contains("solo lectura"));
        let script_error =
            ensure_script_allowed(&read_only, "SELECT 1; DROP TABLE t;").unwrap_err();
        assert_eq!(script_error.code(), crate::error::ErrorCode::ReadOnly);
        assert!(script_error.detail().contains("escritura"));
        assert!(ensure_script_allowed(&read_only, "SELECT 1; SELECT 2;").is_ok());
    }
}
