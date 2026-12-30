use serde::Serialize;
use serde_json::Value;

pub const PAGE_SIZE: usize = 500;

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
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
}

impl Page {
    pub fn new(page: usize) -> Self {
        Self {
            skip: page.saturating_mul(PAGE_SIZE),
            ..Default::default()
        }
    }

    pub fn full(&self) -> bool {
        self.rows.len() > PAGE_SIZE
    }

    pub fn finish(mut self, pageable: bool) -> QueryResult {
        let has_more = pageable && self.full();
        self.rows.truncate(PAGE_SIZE);
        QueryResult::Table {
            columns: self.columns,
            rows: self.rows,
            affected: self.affected,
            has_more,
        }
    }
}

/// Varias sentencias no se pueden repetir de forma segura para paginar.
pub fn single_statement(query: &str) -> bool {
    !query.trim().trim_end_matches(';').contains(';')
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
