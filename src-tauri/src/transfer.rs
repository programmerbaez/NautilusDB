use std::sync::OnceLock;

use regex::Regex;
use serde::Serialize;
use serde_json::Value;

use crate::{
    error::{AppError, Result},
    profiles::Engine,
    query::{Cell, CellKind, ColumnMeta},
};

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableColumn {
    pub name: String,
    pub type_name: String,
    pub kind: CellKind,
    pub nullable: bool,
    pub default_value: Option<String>,
    pub primary_key: bool,
    pub identity: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportRowError {
    pub row: usize,
    pub column: Option<String>,
    pub value: Option<String>,
    pub message: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportOutcome {
    pub inserted: u64,
    pub errors: Vec<ImportRowError>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportPayload {
    pub format: String,
    pub contents: String,
    pub row_count: usize,
}

pub enum ImportFailure {
    Before(AppError),
    Statement { index: usize, error: AppError },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Dialect {
    Sqlite,
    Postgres,
    Mysql,
}

pub fn dialect(engine: Engine) -> Dialect {
    match engine {
        Engine::Postgresql => Dialect::Postgres,
        Engine::Sqlite => Dialect::Sqlite,
        _ => Dialect::Mysql,
    }
}

pub fn is_sql_engine(engine: Engine) -> bool {
    matches!(
        engine,
        Engine::Sqlite | Engine::Postgresql | Engine::Mariadb
    )
}

pub fn export_format(value: &str) -> Result<&'static str> {
    match value {
        "csv" => Ok("csv"),
        "json" => Ok("json"),
        "sql" => Ok("sql"),
        "sql-dump" => Ok("sql-dump"),
        other => Err(AppError::Invalid(format!(
            "Formato de exportación no admitido: {other}."
        ))),
    }
}

pub fn quote_identifier(name: &str, dialect: Dialect) -> String {
    match dialect {
        Dialect::Mysql => format!("`{}`", name.replace('`', "``")),
        Dialect::Sqlite | Dialect::Postgres => format!("\"{}\"", name.replace('"', "\"\"")),
    }
}

pub fn sql_table_ref(schema: &str, table: &str, dialect: Dialect) -> String {
    if matches!(dialect, Dialect::Postgres | Dialect::Mysql) && !schema.is_empty() {
        return format!(
            "{}.{}",
            quote_identifier(schema, dialect),
            quote_identifier(table, dialect)
        );
    }
    quote_identifier(table, dialect)
}

fn number_regex() -> &'static Regex {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN.get_or_init(|| {
        Regex::new(r"^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$").expect("regex de número")
    })
}

fn loose_number_regex() -> &'static Regex {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN.get_or_init(|| {
        Regex::new(r"^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$").expect("regex numérica")
    })
}

fn date_regex() -> &'static Regex {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN.get_or_init(|| {
        Regex::new(
            r"^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$",
        )
        .expect("regex de fecha")
    })
}

pub fn valid_number(value: &str) -> bool {
    number_regex().is_match(value.trim())
}

pub fn valid_loose_number(value: &str) -> bool {
    loose_number_regex().is_match(value.trim())
}

pub fn valid_date(value: &str) -> bool {
    let trimmed = value.trim();
    if !date_regex().is_match(trimmed) {
        return false;
    }
    let bytes = trimmed.as_bytes();
    let year: i32 = trimmed[0..4].parse().unwrap_or(0);
    let month: u32 = trimmed[5..7].parse().unwrap_or(0);
    let day: u32 = trimmed[8..10].parse().unwrap_or(0);
    if year < 1 || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return false;
    }
    if bytes.len() > 10 {
        let time = &trimmed[11..];
        let mut parts = time.split(':');
        let hour: u32 = parts.next().unwrap_or("").parse().unwrap_or(99);
        let minute: u32 = parts
            .next()
            .unwrap_or("")
            .chars()
            .take_while(|c| c.is_ascii_digit())
            .collect::<String>()
            .parse()
            .unwrap_or(99);
        if hour > 23 || minute > 59 {
            return false;
        }
    }
    true
}

pub fn base64_decode(input: &str) -> Option<Vec<u8>> {
    let bytes = input.as_bytes();
    if !bytes.len().is_multiple_of(4) {
        return None;
    }
    let value = |byte: u8| -> Option<u8> {
        match byte {
            b'A'..=b'Z' => Some(byte - b'A'),
            b'a'..=b'z' => Some(byte - b'a' + 26),
            b'0'..=b'9' => Some(byte - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    };
    let mut out = Vec::with_capacity(bytes.len() / 4 * 3);
    for (index, chunk) in bytes.chunks(4).enumerate() {
        let last = index == bytes.len() / 4 - 1;
        let a = value(chunk[0])?;
        let b = value(chunk[1])?;
        let c = chunk[2];
        let d = chunk[3];
        out.push((a << 2) | (b >> 4));
        if c != b'=' {
            let c = value(c)?;
            out.push((b << 4) | (c >> 2));
            if d != b'=' {
                let d = value(d)?;
                out.push((c << 6) | d);
            } else if !last || chunk[2] == b'=' {
                return None;
            }
        } else if d != b'=' || !last {
            return None;
        }
    }
    Some(out)
}

pub fn hex_encode(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

fn csv_field(value: &str) -> String {
    let needs_quotes = value.is_empty()
        || value.contains(',')
        || value.contains('"')
        || value.contains('\n')
        || value.contains('\r')
        || value.starts_with(char::is_whitespace)
        || value.ends_with(char::is_whitespace);
    if needs_quotes {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

pub fn format_csv(columns: &[ColumnMeta], rows: &[Vec<Cell>]) -> String {
    let mut out = String::new();
    out.push_str(
        &columns
            .iter()
            .map(|column| csv_field(&column.name))
            .collect::<Vec<_>>()
            .join(","),
    );
    out.push('\n');
    for row in rows {
        let fields = row
            .iter()
            .map(|cell| match cell {
                Cell::Null => String::new(),
                Cell::Binary { base64, .. } => {
                    let bytes = base64_decode(base64).unwrap_or_default();
                    csv_field(&format!("0x{}", hex_encode(&bytes)))
                }
                Cell::Bool { value } => csv_field(if *value { "true" } else { "false" }),
                Cell::Text { value }
                | Cell::Number { value }
                | Cell::Json { value }
                | Cell::Date { value } => csv_field(value),
            })
            .collect::<Vec<_>>();
        out.push_str(&fields.join(","));
        out.push('\n');
    }
    out
}

fn json_value(cell: &Cell) -> String {
    match cell {
        Cell::Null => "null".into(),
        Cell::Bool { value } => if *value { "true" } else { "false" }.into(),
        Cell::Number { value } => {
            if valid_number(value) {
                value.trim().to_string()
            } else {
                serde_json::to_string(value).unwrap_or_else(|_| "\"\"".into())
            }
        }
        Cell::Json { value } => {
            if serde_json::from_str::<Value>(value).is_ok() {
                value.clone()
            } else {
                serde_json::to_string(value).unwrap_or_else(|_| "\"\"".into())
            }
        }
        Cell::Text { value } | Cell::Date { value } => {
            serde_json::to_string(value).unwrap_or_else(|_| "\"\"".into())
        }
        Cell::Binary { base64, length } => format!(
            "{{\"$binary\":{{\"base64\":{},\"length\":{}}}}}",
            serde_json::to_string(base64).unwrap_or_else(|_| "\"\"".into()),
            length
        ),
    }
}

pub fn format_json(columns: &[ColumnMeta], rows: &[Vec<Cell>]) -> String {
    if rows.is_empty() {
        return "[]\n".into();
    }
    let lines = rows
        .iter()
        .map(|row| {
            let entries = columns
                .iter()
                .enumerate()
                .map(|(index, column)| {
                    let cell = row.get(index).unwrap_or(&Cell::Null);
                    format!(
                        "{}: {}",
                        serde_json::to_string(&column.name).unwrap_or_default(),
                        json_value(cell)
                    )
                })
                .collect::<Vec<_>>()
                .join(", ");
            format!("    {{ {entries} }}")
        })
        .collect::<Vec<_>>();
    format!("[\n{}\n]\n", lines.join(",\n"))
}

pub fn sql_string(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

pub fn sql_literal(cell: &Cell, dialect: Dialect) -> String {
    match cell {
        Cell::Null => "NULL".into(),
        Cell::Bool { value } => if *value { "TRUE" } else { "FALSE" }.into(),
        Cell::Number { value } => {
            if valid_number(value) {
                value.trim().to_string()
            } else {
                sql_string(value)
            }
        }
        Cell::Text { value } | Cell::Date { value } | Cell::Json { value } => sql_string(value),
        Cell::Binary { base64, .. } => {
            let hex = base64_decode(base64)
                .map(|bytes| hex_encode(&bytes))
                .unwrap_or_default();
            match dialect {
                Dialect::Sqlite | Dialect::Mysql => format!("X'{hex}'"),
                Dialect::Postgres => format!("'\\x{hex}'::bytea"),
            }
        }
    }
}

pub fn insert_statement(
    table_ref: &str,
    columns: &[String],
    row: &[Cell],
    dialect: Dialect,
) -> String {
    let names = columns
        .iter()
        .map(|column| quote_identifier(column, dialect))
        .collect::<Vec<_>>()
        .join(", ");
    let values = row
        .iter()
        .map(|cell| sql_literal(cell, dialect))
        .collect::<Vec<_>>()
        .join(", ");
    format!("INSERT INTO {table_ref} ({names}) VALUES ({values});")
}

pub fn format_sql_inserts(
    columns: &[ColumnMeta],
    rows: &[Vec<Cell>],
    schema: &str,
    table: &str,
    dialect: Dialect,
) -> String {
    if rows.is_empty() {
        return String::new();
    }
    let table_ref = sql_table_ref(schema, table, dialect);
    let names = columns
        .iter()
        .map(|column| column.name.clone())
        .collect::<Vec<_>>();
    format!(
        "{}\n",
        rows.iter()
            .map(|row| insert_statement(&table_ref, &names, row, dialect))
            .collect::<Vec<_>>()
            .join("\n")
    )
}

pub fn format_sql_dump(
    columns: &[ColumnMeta],
    rows: &[Vec<Cell>],
    schema: &str,
    table: &str,
    ddl: &str,
    dialect: Dialect,
) -> String {
    let inserts = format_sql_inserts(columns, rows, schema, table, dialect);
    let mut out = format!("-- NautilusDB: volcado de {table}\nBEGIN;\n");
    let trimmed = ddl.trim();
    if !trimmed.is_empty() {
        out.push_str(trimmed);
        if !trimmed.ends_with(';') {
            out.push(';');
        }
        out.push('\n');
    } else {
        out.push('\n');
    }
    if !inserts.is_empty() {
        out.push_str(inserts.trim_end_matches('\n'));
        out.push('\n');
    }
    out.push_str("COMMIT;\n");
    out
}

fn cell_display(cell: &Cell) -> Option<String> {
    match cell {
        Cell::Null => None,
        Cell::Bool { value } => Some(if *value { "true" } else { "false" }.into()),
        Cell::Binary { base64, .. } => Some(format!(
            "0x{}",
            base64_decode(base64)
                .map(|bytes| hex_encode(&bytes))
                .unwrap_or_default()
        )),
        Cell::Text { value }
        | Cell::Number { value }
        | Cell::Json { value }
        | Cell::Date { value } => Some(value.clone()),
    }
}

pub(crate) fn normalize_cell(
    cell: &Cell,
    column: &TableColumn,
) -> std::result::Result<Cell, String> {
    if matches!(cell, Cell::Null) {
        return if column.nullable {
            Ok(Cell::Null)
        } else {
            Err("La columna no admite valores nulos.".into())
        };
    }
    match column.kind {
        CellKind::Null => Err("La columna no admite valores.".into()),
        CellKind::Text => match cell {
            Cell::Text { .. } | Cell::Date { .. } | Cell::Json { .. } => Ok(cell.clone()),
            Cell::Number { .. } | Cell::Bool { .. } => {
                Ok(Cell::text(cell_display(cell).unwrap_or_default()))
            }
            Cell::Binary { .. } => Err("Se esperaba un valor de texto.".into()),
            Cell::Null => Ok(Cell::Null),
        },
        CellKind::Number => match cell {
            Cell::Number { value } => {
                let trimmed = value.trim();
                if valid_loose_number(trimmed) {
                    Ok(Cell::number(trimmed))
                } else {
                    Err(format!("Valor numérico no válido: \"{value}\"."))
                }
            }
            other => Err(format!(
                "Se esperaba un número y llegó {}.",
                cell_display(other).unwrap_or_else(|| "NULL".into())
            )),
        },
        CellKind::Bool => match cell {
            Cell::Bool { value } => Ok(Cell::boolean(*value)),
            Cell::Number { value } if value.trim() == "0" || value.trim() == "1" => {
                Ok(Cell::boolean(value.trim() == "1"))
            }
            Cell::Text { value } => match value.trim().to_ascii_lowercase().as_str() {
                "true" | "1" | "t" | "si" | "sí" | "yes" | "y" => Ok(Cell::boolean(true)),
                "false" | "0" | "f" | "no" | "n" => Ok(Cell::boolean(false)),
                _ => Err(format!("Valor booleano no válido: \"{value}\".")),
            },
            other => Err(format!(
                "Valor booleano no válido: \"{}\".",
                cell_display(other).unwrap_or_default()
            )),
        },
        CellKind::Date => match cell {
            Cell::Date { value } | Cell::Text { value } => {
                let trimmed = value.trim();
                if valid_date(trimmed) {
                    Ok(Cell::date(trimmed))
                } else {
                    Err(format!("Fecha no válida (use ISO 8601): \"{value}\"."))
                }
            }
            other => Err(format!(
                "Fecha no válida: \"{}\".",
                cell_display(other).unwrap_or_default()
            )),
        },
        CellKind::Json => match cell {
            Cell::Json { value } | Cell::Text { value } => {
                let trimmed = value.trim();
                match serde_json::from_str::<Value>(trimmed) {
                    Ok(_) => Ok(Cell::json(trimmed)),
                    Err(_) => Err(format!("JSON no válido: \"{value}\".")),
                }
            }
            other => Err(format!(
                "JSON no válido: \"{}\".",
                cell_display(other).unwrap_or_default()
            )),
        },
        CellKind::Binary => match cell {
            Cell::Binary { base64, length } => match base64_decode(base64) {
                Some(bytes) if bytes.len() == *length => Ok(Cell::binary(&bytes)),
                Some(_) => Err("La longitud del binario no coincide con su contenido.".into()),
                None => Err("Binario no válido (base64 incorrecto).".into()),
            },
            other => Err(format!(
                "Binario no válido: \"{}\".",
                cell_display(other).unwrap_or_default()
            )),
        },
    }
}

/// Valida columnas y filas contra la tabla destino; devuelve las filas normalizadas o los errores.
pub fn validate_import(
    table: &[TableColumn],
    columns: &[String],
    rows: &[Vec<Cell>],
) -> Result<(Vec<Vec<Cell>>, Vec<ImportRowError>)> {
    let mut targets: Vec<&TableColumn> = Vec::with_capacity(columns.len());
    let mut seen: Vec<String> = Vec::new();
    for name in columns {
        let key = name.to_ascii_lowercase();
        if seen.contains(&key) {
            return Err(AppError::Invalid(format!(
                "La columna \"{name}\" está repetida."
            )));
        }
        seen.push(key);
        let target = table
            .iter()
            .find(|column| &column.name == name)
            .or_else(|| {
                table
                    .iter()
                    .find(|column| column.name.eq_ignore_ascii_case(name))
            })
            .ok_or_else(|| {
                AppError::Invalid(format!("La columna \"{name}\" no existe en la tabla."))
            })?;
        targets.push(target);
    }
    for row in rows {
        if row.len() != columns.len() {
            return Err(AppError::Invalid(
                "Cada fila debe tener un valor por columna asignada.".into(),
            ));
        }
    }

    let mut errors = Vec::new();
    for column in table {
        let mapped = targets.iter().any(|target| target.name == column.name);
        if !mapped && !column.nullable && column.default_value.is_none() {
            errors.push(ImportRowError {
                row: 0,
                column: Some(column.name.clone()),
                value: None,
                message: "La columna obligatoria no está asignada.".into(),
            });
        }
    }

    let mut normalized = Vec::with_capacity(rows.len());
    for (row_index, row) in rows.iter().enumerate() {
        let mut cells = Vec::with_capacity(row.len());
        for (cell, target) in row.iter().zip(targets.iter()) {
            match normalize_cell(cell, target) {
                Ok(value) => cells.push(value),
                Err(message) => {
                    errors.push(ImportRowError {
                        row: row_index + 1,
                        column: Some(target.name.clone()),
                        value: cell_display(cell),
                        message,
                    });
                    cells.push(Cell::Null);
                }
            }
        }
        normalized.push(cells);
    }
    Ok((normalized, errors))
}

#[cfg(test)]
pub fn table_column(name: &str, type_name: &str, kind: CellKind, nullable: bool) -> TableColumn {
    TableColumn {
        name: name.to_string(),
        type_name: type_name.to_string(),
        kind,
        nullable,
        default_value: None,
        primary_key: false,
        identity: false,
    }
}

#[cfg(test)]
pub fn cell_variant_label(cell: &Cell) -> &'static str {
    match cell {
        Cell::Null => "null",
        Cell::Text { .. } => "text",
        Cell::Number { .. } => "number",
        Cell::Bool { .. } => "bool",
        Cell::Json { .. } => "json",
        Cell::Date { .. } => "date",
        Cell::Binary { .. } => "binary",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn col(name: &str, kind: CellKind) -> ColumnMeta {
        ColumnMeta::new(name, "", kind)
    }

    fn table_col(name: &str, kind: CellKind, nullable: bool) -> TableColumn {
        table_column(name, "", kind, nullable)
    }

    #[test]
    fn csv_rfc4180_escapa_y_distingue_nulos_de_texto_vacio() {
        let columns = vec![
            col("id", CellKind::Number),
            col("texto", CellKind::Text),
            col("payload", CellKind::Binary),
        ];
        let rows = vec![
            vec![
                Cell::number("1"),
                Cell::text("hola, \"mundo\"\nlínea 2"),
                Cell::binary(&[0xff, 0x00]),
            ],
            vec![Cell::number("2"), Cell::text(""), Cell::Null],
        ];
        let csv = format_csv(&columns, &rows);
        assert_eq!(
            csv,
            "id,texto,payload\n1,\"hola, \"\"mundo\"\"\nlínea 2\",0xff00\n2,\"\",\n"
        );
    }

    #[test]
    fn json_conserva_numeros_grandes_y_binarios() {
        let columns = vec![col("n", CellKind::Number), col("b", CellKind::Binary)];
        let rows = vec![vec![
            Cell::number("90071992547409931234567890.123456789"),
            Cell::binary(&[0xff, 0x00, 0xfe]),
        ]];
        let json = format_json(&columns, &rows);
        assert!(json.contains("\"n\": 90071992547409931234567890.123456789"));
        assert!(json.contains("\"b\": {\"$binary\":{\"base64\":\"/wD+\",\"length\":3}}"));
    }

    #[test]
    fn sql_insert_escapa_y_cita_por_motor() {
        let columns = vec![col("id", CellKind::Number), col("nombre", CellKind::Text)];
        let rows = vec![vec![Cell::number("1"), Cell::text("O'Brien")]];
        let pg = format_sql_inserts(&columns, &rows, "public", "orders", Dialect::Postgres);
        assert_eq!(
            pg,
            "INSERT INTO \"public\".\"orders\" (\"id\", \"nombre\") VALUES (1, 'O''Brien');\n"
        );
        let mysql = format_sql_inserts(&columns, &rows, "shop", "orders", Dialect::Mysql);
        assert_eq!(
            mysql,
            "INSERT INTO `shop`.`orders` (`id`, `nombre`) VALUES (1, 'O''Brien');\n"
        );
        let sqlite = format_sql_inserts(&columns, &rows, "main", "orders", Dialect::Sqlite);
        assert_eq!(
            sqlite,
            "INSERT INTO \"orders\" (\"id\", \"nombre\") VALUES (1, 'O''Brien');\n"
        );
    }

    #[test]
    fn volcado_incluye_ddl_transaccion_e_inserts() {
        let columns = vec![col("id", CellKind::Number)];
        let rows = vec![vec![Cell::number("1")]];
        let dump = format_sql_dump(
            &columns,
            &rows,
            "main",
            "items",
            "CREATE TABLE items (id INTEGER)",
            Dialect::Sqlite,
        );
        assert_eq!(
            dump,
            "-- NautilusDB: volcado de items\nBEGIN;\nCREATE TABLE items (id INTEGER);\nINSERT INTO \"items\" (\"id\") VALUES (1);\nCOMMIT;\n"
        );
    }

    #[test]
    fn valida_importacion_y_reporta_errores_por_fila() {
        let table = vec![
            table_col("id", CellKind::Number, false),
            table_col("nombre", CellKind::Text, false),
            table_col("activo", CellKind::Bool, true),
            table_col("creado", CellKind::Date, true),
            table_col("meta", CellKind::Json, true),
            table_col("datos", CellKind::Binary, true),
        ];
        let columns = vec![
            "id".into(),
            "nombre".into(),
            "activo".into(),
            "creado".into(),
            "meta".into(),
            "datos".into(),
        ];
        let rows = vec![
            vec![
                Cell::number("1"),
                Cell::text("Ana"),
                Cell::boolean(true),
                Cell::date("2026-12-30T12:00:00Z"),
                Cell::json(r#"{"a":1}"#),
                Cell::binary(&[0xff, 0x00]),
            ],
            vec![
                Cell::number("dos"),
                Cell::Null,
                Cell::text("quizá"),
                Cell::date("30/12/2026"),
                Cell::json("{malo"),
                Cell::text("0xzz"),
            ],
        ];
        let (normalized, errors) = validate_import(&table, &columns, &rows).unwrap();
        assert_eq!(normalized[0][0], Cell::number("1"));
        let row_two: Vec<_> = errors.iter().filter(|e| e.row == 2).collect();
        assert_eq!(row_two.len(), 6);
        assert_eq!(row_two[0].column.as_deref(), Some("id"));
        assert_eq!(row_two[1].message, "La columna no admite valores nulos.");
        assert_eq!(row_two[2].column.as_deref(), Some("activo"));
        assert_eq!(row_two[3].column.as_deref(), Some("creado"));
        assert_eq!(row_two[4].column.as_deref(), Some("meta"));
        assert_eq!(row_two[5].column.as_deref(), Some("datos"));
    }

    #[test]
    fn columnas_obligatorias_sin_asignar_o_inexistentes_son_error() {
        let table = vec![
            table_col("id", CellKind::Number, false),
            table_col("nombre", CellKind::Text, false),
        ];
        let (_, errors) =
            validate_import(&table, &["id".into()], &[vec![Cell::number("1")]]).unwrap();
        assert_eq!(errors.len(), 1);
        assert_eq!(errors[0].row, 0);
        assert_eq!(errors[0].column.as_deref(), Some("nombre"));

        assert!(validate_import(&table, &["otra".into()], &[]).is_err());
        assert!(validate_import(&table, &["id".into(), "id".into()], &[]).is_err());
        assert!(validate_import(
            &table,
            &["id".into(), "nombre".into()],
            &[vec![Cell::number("1")]]
        )
        .is_err());
    }

    #[test]
    fn decodifica_base64_y_valida_fechas_y_numeros() {
        assert_eq!(base64_decode("/wD+"), Some(vec![0xff, 0x00, 0xfe]));
        assert_eq!(base64_decode(""), Some(Vec::new()));
        assert_eq!(base64_decode("abc"), None);
        assert!(valid_number("9007199254740993.5"));
        assert!(!valid_number("1,2"));
        assert!(valid_loose_number("1."));
        assert!(valid_date("2026-12-30"));
        assert!(valid_date("2026-12-30T12:34:56.123Z"));
        assert!(!valid_date("2026-13-01"));
        assert!(!valid_date("30/12/2026"));
        assert_eq!(hex_encode(&[0x00, 0xff]), "00ff");
        assert_eq!(cell_variant_label(&Cell::Null), "null");
    }
}
