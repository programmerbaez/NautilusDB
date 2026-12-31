use serde::Serialize;
use serde_json::Value;

pub const DEFAULT_PAGE_SIZE: usize = 500;
pub const PAGE_SIZES: [usize; 4] = [100, 500, 1000, 5000];

#[derive(Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum QueryResult {
    Table {
        columns: Vec<String>,
        rows: Vec<Vec<Option<String>>>,
        affected: u64,
        has_more: bool,
    },
    Documents {
        documents: Vec<Value>,
        has_more: bool,
    },
}

/// Acumula solo las filas de la página pedida.
#[derive(Default)]
pub struct Page {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<Option<String>>>,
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
        }
    }
}

pub fn valid_page_size(page_size: usize) -> bool {
    PAGE_SIZES.contains(&page_size)
}

/// Varias sentencias no se pueden repetir de forma segura para paginar.
/// Los punto y coma dentro de literales o comentarios no cuentan.
pub fn single_statement(query: &str) -> bool {
    match first_statement_end(query) {
        None => true,
        Some(end) => is_trivia(&query[end + 1..]),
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
    fn pagina_en_servidor_y_cliente() {
        let mut server = Page::server(2);
        server.rows = vec![vec![None], vec![None], vec![None]];
        assert!(server.full());
        let QueryResult::Table { rows, has_more, .. } = server.finish(true) else {
            panic!("se esperaba tabla");
        };
        assert_eq!(rows.len(), 2);
        assert!(has_more);

        let mut client = Page::new(3, 2);
        assert_eq!(client.skip, 6);
        client.rows = vec![vec![None], vec![None], vec![None]];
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
}
