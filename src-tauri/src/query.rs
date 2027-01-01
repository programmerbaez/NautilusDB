use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::edit::{DocumentEdit, TableEdit};

pub const DEFAULT_PAGE_SIZE: usize = 500;
pub const PAGE_SIZES: [usize; 4] = [100, 500, 1000, 5000];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CellKind {
    Null,
    Text,
    Number,
    Bool,
    Json,
    Date,
    Binary,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Cell {
    Null,
    Text { value: String },
    Number { value: String },
    Bool { value: bool },
    Json { value: String },
    Date { value: String },
    Binary { base64: String, length: usize },
}

impl Cell {
    pub fn text(value: impl Into<String>) -> Self {
        Self::Text {
            value: value.into(),
        }
    }

    pub fn number(value: impl Into<String>) -> Self {
        Self::Number {
            value: value.into(),
        }
    }

    pub fn boolean(value: bool) -> Self {
        Self::Bool { value }
    }

    pub fn json(value: impl Into<String>) -> Self {
        Self::Json {
            value: value.into(),
        }
    }

    pub fn date(value: impl Into<String>) -> Self {
        Self::Date {
            value: value.into(),
        }
    }

    pub fn binary(bytes: &[u8]) -> Self {
        Self::Binary {
            base64: base64_encode(bytes),
            length: bytes.len(),
        }
    }

    pub fn text_or_binary(bytes: &[u8]) -> Self {
        match std::str::from_utf8(bytes) {
            Ok(text) => Self::text(text),
            Err(_) => Self::binary(bytes),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColumnMeta {
    pub name: String,
    pub type_name: String,
    pub kind: CellKind,
}

impl ColumnMeta {
    pub fn new(name: impl Into<String>, type_name: impl Into<String>, kind: CellKind) -> Self {
        Self {
            name: name.into(),
            type_name: type_name.into(),
            kind,
        }
    }
}

#[derive(Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum QueryResult {
    Table {
        columns: Vec<ColumnMeta>,
        rows: Vec<Vec<Cell>>,
        affected: u64,
        has_more: bool,
        edit: Option<TableEdit>,
    },
    Documents {
        documents: Vec<Value>,
        has_more: bool,
        edit: Option<DocumentEdit>,
    },
    Multi {
        results: Vec<QueryResult>,
    },
}

/// Acumula solo las filas de la página pedida.
#[derive(Default)]
pub struct Page {
    pub columns: Vec<ColumnMeta>,
    pub rows: Vec<Vec<Cell>>,
    pub affected: u64,
    pub skip: usize,
    page_size: usize,
}

impl Page {
    /// Página filtrada en cliente: el motor devuelve las filas desde el inicio.
    pub fn new(page: usize, page_size: usize) -> Self {
        Self {
            skip: page.saturating_mul(page_size),
            page_size,
            ..Default::default()
        }
    }

    /// Página ya limitada en el servidor con LIMIT/OFFSET.
    pub fn server(page_size: usize) -> Self {
        Self {
            page_size,
            ..Default::default()
        }
    }

    pub fn full(&self) -> bool {
        self.rows.len() > self.page_size
    }

    pub fn finish(mut self, pageable: bool) -> QueryResult {
        let has_more = pageable && self.full();
        self.rows.truncate(self.page_size);
        QueryResult::Table {
            columns: self.columns,
            rows: self.rows,
            affected: self.affected,
            has_more,
            edit: None,
        }
    }
}

pub fn valid_page_size(page_size: usize) -> bool {
    PAGE_SIZES.contains(&page_size)
}

const BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn base64_encode(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = chunk.get(1).copied().unwrap_or(0) as u32;
        let b2 = chunk.get(2).copied().unwrap_or(0) as u32;
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(BASE64[((triple >> 18) & 0x3f) as usize] as char);
        out.push(BASE64[((triple >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            BASE64[((triple >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            BASE64[(triple & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

pub fn hex_decode(hex: &str) -> Option<Vec<u8>> {
    if !hex.len().is_multiple_of(2) {
        return None;
    }
    let value = |byte: u8| -> Option<u8> {
        match byte {
            b'0'..=b'9' => Some(byte - b'0'),
            b'a'..=b'f' => Some(byte - b'a' + 10),
            b'A'..=b'F' => Some(byte - b'A' + 10),
            _ => None,
        }
    };
    let bytes = hex.as_bytes();
    let mut out = Vec::with_capacity(bytes.len() / 2);
    for pair in bytes.chunks(2) {
        out.push((value(pair[0])? << 4) | value(pair[1])?);
    }
    Some(out)
}

/// Sustituye el separador de fecha/hora por `T` y completa desfases como `+00` a `+00:00`.
pub fn iso_datetime(raw: &str, with_timezone: bool) -> String {
    let mut out = raw.replacen(' ', "T", 1);
    if with_timezone {
        let bytes = out.as_bytes();
        if bytes.len() >= 3 {
            let sign = bytes[bytes.len() - 3];
            let digits = &bytes[bytes.len() - 2..];
            if (sign == b'+' || sign == b'-') && digits.iter().all(u8::is_ascii_digit) {
                out.push_str(":00");
            }
        }
    }
    out
}

/// Varias sentencias no se pueden repetir de forma segura para paginar.
/// Los punto y coma dentro de literales o comentarios no cuentan.
pub fn single_statement(query: &str) -> bool {
    match first_statement_end(query) {
        None => true,
        Some(end) => is_trivia(&query[end + 1..]),
    }
}

/// Divide un script en sentencias no vacías, respetando literales y comentarios.
pub fn split_statements(mut query: &str) -> Vec<&str> {
    let mut statements = Vec::new();
    loop {
        let Some(end) = first_statement_end(query) else {
            let part = query.trim();
            if !part.is_empty() && !is_trivia(part) {
                statements.push(part);
            }
            return statements;
        };
        let part = query[..end].trim();
        if !part.is_empty() && !is_trivia(part) {
            statements.push(part);
        }
        query = &query[end + 1..];
    }
}

/// Envuelve una única sentencia SELECT para que el motor aplique LIMIT/OFFSET.
/// Devuelve `None` para sentencias no SELECT, múltiples o que empiezan por otra construcción.
pub fn paginated_sql(query: &str, page: usize, page_size: usize) -> Option<String> {
    if !single_statement(query) {
        return None;
    }
    let trimmed = query.trim();
    let end = first_statement_end(trimmed).unwrap_or(trimmed.len());
    let body = trimmed[..end].trim_end();
    if !starts_with_select(body) {
        return None;
    }
    let limit = page_size.saturating_add(1);
    let offset = page.saturating_mul(page_size);
    Some(format!(
        "SELECT * FROM (\n{body}\n) AS _nautilus_page LIMIT {limit} OFFSET {offset}"
    ))
}

fn starts_with_select(sql: &str) -> bool {
    let mut rest = sql;
    loop {
        rest = rest.trim_start();
        if let Some(next) = rest.strip_prefix("--") {
            rest = next.split_once('\n').map_or("", |(_, right)| right);
            continue;
        }
        if let Some(next) = rest.strip_prefix("/*") {
            match next.split_once("*/") {
                Some((_, right)) => {
                    rest = right;
                    continue;
                }
                None => return false,
            }
        }
        break;
    }
    let bytes = rest.as_bytes();
    bytes.len() >= 6
        && bytes[..6].eq_ignore_ascii_case(b"select")
        && bytes
            .get(6)
            .is_none_or(|b| !(b.is_ascii_alphanumeric() || *b == b'_'))
}

/// Posición del primer `;` fuera de literales (`'...'`, `"..."`, `` `...` ``) y comentarios.
fn first_statement_end(sql: &str) -> Option<usize> {
    let bytes = sql.as_bytes();
    let mut i = 0;
    let mut quote: Option<u8> = None;
    while i < bytes.len() {
        let byte = bytes[i];
        if let Some(q) = quote {
            if byte == q {
                if i + 1 < bytes.len() && bytes[i + 1] == q {
                    i += 2;
                    continue;
                }
                quote = None;
            }
            i += 1;
            continue;
        }
        match byte {
            b'\'' | b'"' | b'`' => {
                quote = Some(byte);
                i += 1;
            }
            b'-' if i + 1 < bytes.len() && bytes[i + 1] == b'-' => {
                i += 2;
                while i < bytes.len() && bytes[i] != b'\n' {
                    i += 1;
                }
            }
            b'/' if i + 1 < bytes.len() && bytes[i + 1] == b'*' => {
                i += 2;
                while i + 1 < bytes.len() && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                    i += 1;
                }
                i = if i + 1 < bytes.len() {
                    i + 2
                } else {
                    bytes.len()
                };
            }
            b';' => return Some(i),
            _ => i += 1,
        }
    }
    None
}

fn is_trivia(mut rest: &str) -> bool {
    loop {
        rest = rest.trim_start();
        if rest.is_empty() {
            return true;
        }
        if let Some(next) = rest.strip_prefix(';') {
            rest = next;
            continue;
        }
        if let Some(next) = rest.strip_prefix("--") {
            rest = next.split_once('\n').map_or("", |(_, right)| right);
            continue;
        }
        if let Some(next) = rest.strip_prefix("/*") {
            match next.split_once("*/") {
                Some((_, right)) => {
                    rest = right;
                    continue;
                }
                None => return true,
            }
        }
        return false;
    }
}

/// JavaScript pierde precisión a partir de 2^53: esos enteros viajan como texto.
pub fn safe_numbers(value: Value) -> Value {
    const MAX: u64 = 1 << 53;
    match value {
        Value::Number(n)
            if n.as_i64().is_some_and(|v| v.unsigned_abs() > MAX)
                || n.as_u64().is_some_and(|v| v > MAX) =>
        {
            Value::String(n.to_string())
        }
        Value::Array(a) => Value::Array(a.into_iter().map(safe_numbers).collect()),
        Value::Object(o) => {
            Value::Object(o.into_iter().map(|(k, v)| (k, safe_numbers(v))).collect())
        }
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detecta_sentencias_multiples_ignorando_literales_y_comentarios() {
        assert!(single_statement("SELECT 1"));
        assert!(single_statement("SELECT 1;"));
        assert!(single_statement("SELECT 1; -- fin\n"));
        assert!(single_statement("SELECT ';' AS sep"));
        assert!(single_statement("SELECT 'a''b;c' AS v"));
        assert!(single_statement("SELECT 1 /* ; */"));
        assert!(single_statement("SELECT \"a;b\" FROM t"));
        assert!(!single_statement("SELECT 1; SELECT 2"));
        assert!(!single_statement("SELECT 1; -- fin\nSELECT 2"));
        assert!(!single_statement("SELECT 1; DELETE FROM t"));
    }

    #[test]
    fn envuelve_solo_select_de_una_sentencia() {
        let wrapped = paginated_sql("SELECT id FROM t ORDER BY id;", 2, 100).unwrap();
        assert_eq!(
            wrapped,
            "SELECT * FROM (\nSELECT id FROM t ORDER BY id\n) AS _nautilus_page LIMIT 101 OFFSET 200"
        );
        assert!(paginated_sql("INSERT INTO t VALUES (1)", 0, 100).is_none());
        assert!(paginated_sql("WITH x AS (SELECT 1) SELECT * FROM x", 0, 100).is_none());
        assert!(paginated_sql("SELECT 1; SELECT 2", 0, 100).is_none());
        assert!(paginated_sql("SELECTED FROM t", 0, 100).is_none());
        assert!(paginated_sql("-- nota\nSELECT 1", 0, 100).is_some());
        assert!(paginated_sql("SELECT 1 -- fin", 0, 100).is_some());
    }

    #[test]
    fn divide_sentencias_respetando_literales_y_comentarios() {
        assert_eq!(split_statements("SELECT 1"), vec!["SELECT 1"]);
        assert_eq!(
            split_statements("SELECT 1; SELECT 2;"),
            vec!["SELECT 1", "SELECT 2"]
        );
        assert_eq!(
            split_statements("SELECT ';' AS sep; -- fin\nSELECT 2"),
            vec!["SELECT ';' AS sep", "-- fin\nSELECT 2"]
        );
        assert_eq!(
            split_statements("SELECT 1 /* ; */; SELECT 2"),
            vec!["SELECT 1 /* ; */", "SELECT 2"]
        );
        assert!(split_statements(" ; -- nada\n/* x */ ").is_empty());
    }

    #[test]
    fn serializa_resultado_multi() {
        let table = QueryResult::Table {
            columns: vec![],
            rows: vec![],
            affected: 0,
            has_more: false,
            edit: None,
        };
        let value = serde_json::to_value(QueryResult::Multi {
            results: vec![
                table,
                QueryResult::Table {
                    columns: vec![],
                    rows: vec![],
                    affected: 0,
                    has_more: false,
                    edit: None,
                },
            ],
        })
        .unwrap();
        assert_eq!(value["type"], "multi");
        assert_eq!(value["results"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn pagina_en_servidor_y_cliente() {
        let mut server = Page::server(2);
        server.rows = vec![vec![Cell::Null], vec![Cell::Null], vec![Cell::Null]];
        assert!(server.full());
        let QueryResult::Table { rows, has_more, .. } = server.finish(true) else {
            panic!("se esperaba tabla");
        };
        assert_eq!(rows.len(), 2);
        assert!(has_more);

        let mut client = Page::new(3, 2);
        assert_eq!(client.skip, 6);
        client.rows = vec![vec![Cell::Null], vec![Cell::Null], vec![Cell::Null]];
        assert!(client.full());
        let QueryResult::Table { rows, has_more, .. } = client.finish(false) else {
            panic!("se esperaba tabla");
        };
        assert_eq!(rows.len(), 2);
        assert!(!has_more);
    }

    #[test]
    fn valida_tamanos_de_pagina() {
        for size in PAGE_SIZES {
            assert!(valid_page_size(size));
        }
        assert!(!valid_page_size(0));
        assert!(!valid_page_size(501));
    }

    #[test]
    fn serializa_celdas_y_metadatos_sin_perder_precision() {
        let precision = "90071992547409931234567890.123456789";
        let number = serde_json::to_value(Cell::number(precision)).unwrap();
        assert_eq!(
            number,
            serde_json::json!({ "kind": "number", "value": precision })
        );

        let large_int = serde_json::to_value(Cell::number(i64::MAX.to_string())).unwrap();
        assert_eq!(
            large_int,
            serde_json::json!({ "kind": "number", "value": "9223372036854775807" })
        );

        assert_eq!(
            serde_json::to_value(Cell::Null).unwrap(),
            serde_json::json!({ "kind": "null" })
        );
        assert_eq!(
            serde_json::to_value(Cell::boolean(true)).unwrap(),
            serde_json::json!({ "kind": "bool", "value": true })
        );
        assert_eq!(
            serde_json::to_value(Cell::json(r#"{"n":9007199254740993}"#)).unwrap(),
            serde_json::json!({ "kind": "json", "value": r#"{"n":9007199254740993}"# })
        );
        assert_eq!(
            serde_json::to_value(Cell::date("2026-12-30T12:34:56+00:00")).unwrap(),
            serde_json::json!({ "kind": "date", "value": "2026-12-30T12:34:56+00:00" })
        );

        let binary = Cell::binary(&[0xff, 0x00, 0xfe]);
        assert_eq!(
            serde_json::to_value(&binary).unwrap(),
            serde_json::json!({ "kind": "binary", "base64": "/wD+", "length": 3 })
        );

        let column =
            serde_json::to_value(ColumnMeta::new("payload", "bytea", CellKind::Binary)).unwrap();
        assert_eq!(
            column,
            serde_json::json!({ "name": "payload", "typeName": "bytea", "kind": "binary" })
        );
    }

    #[test]
    fn codifica_base64_y_decodifica_hex() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"hello"), "aGVsbG8=");
        assert_eq!(base64_encode(&[0xff, 0x00, 0xfe]), "/wD+");
        assert_eq!(hex_decode("ff00fe"), Some(vec![0xff, 0x00, 0xfe]));
        assert_eq!(hex_decode("FF00FE"), Some(vec![0xff, 0x00, 0xfe]));
        assert_eq!(hex_decode("abc"), None);
        assert_eq!(hex_decode("zz"), None);
    }

    #[test]
    fn normaliza_fechas_iso() {
        assert_eq!(
            iso_datetime("2026-12-30 12:34:56.123456", false),
            "2026-12-30T12:34:56.123456"
        );
        assert_eq!(
            iso_datetime("2026-12-30 12:34:56+00", true),
            "2026-12-30T12:34:56+00:00"
        );
        assert_eq!(
            iso_datetime("2026-12-30 12:34:56.12-05:30", true),
            "2026-12-30T12:34:56.12-05:30"
        );
        assert_eq!(iso_datetime("2026-12-30", false), "2026-12-30");
    }
}
