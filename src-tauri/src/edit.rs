use serde::{Deserialize, Serialize};

use crate::{
    error::{AppError, Result},
    query::Cell,
    transfer::{self, Dialect, TableColumn},
};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditValue {
    pub column: String,
    pub cell: Cell,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditOutcome {
    pub affected: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableEdit {
    pub schema: String,
    pub table: String,
    pub kind: String,
    pub primary_key: Vec<String>,
    pub columns: Vec<TableColumn>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(
    tag = "engine",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum DocumentEdit {
    Mongo {
        database: String,
        collection: String,
    },
    Redis {
        key: String,
        kind: String,
    },
}

#[derive(Clone, Debug)]
pub struct Resolved {
    pub column: TableColumn,
    pub cell: Cell,
}

fn find_column<'a>(columns: &'a [TableColumn], name: &str) -> Result<&'a TableColumn> {
    columns
        .iter()
        .find(|column| column.name == name)
        .or_else(|| {
            columns
                .iter()
                .find(|column| column.name.eq_ignore_ascii_case(name))
        })
        .ok_or_else(|| AppError::Invalid(format!("La columna \"{name}\" no existe en la tabla.")))
}

fn resolve_column_names<'a, 'b>(
    columns: &'a [TableColumn],
    values: &'b [EditValue],
    what: &str,
) -> Result<Vec<(&'a TableColumn, &'b Cell)>> {
    let mut seen: Vec<String> = Vec::with_capacity(values.len());
    let mut resolved = Vec::with_capacity(values.len());
    for value in values {
        let key = value.column.to_ascii_lowercase();
        if seen.contains(&key) {
            return Err(AppError::Invalid(format!(
                "La columna \"{}\" está repetida en {what}.",
                value.column
            )));
        }
        seen.push(key);
        resolved.push((find_column(columns, &value.column)?, &value.cell));
    }
    Ok(resolved)
}

pub fn validate_target(columns: &[TableColumn], kind: &str) -> Result<()> {
    if kind == "view" {
        return Err(AppError::Invalid("Las vistas no se pueden editar.".into()));
    }
    if !columns.iter().any(|column| column.primary_key) {
        return Err(AppError::Invalid(
            "La tabla no tiene clave primaria; la edición está deshabilitada.".into(),
        ));
    }
    Ok(())
}

pub fn resolve_keys(columns: &[TableColumn], keys: &[EditValue]) -> Result<Vec<Resolved>> {
    let primary: Vec<&TableColumn> = columns.iter().filter(|column| column.primary_key).collect();
    if primary.is_empty() {
        return Err(AppError::Invalid(
            "La tabla no tiene clave primaria; la edición está deshabilitada.".into(),
        ));
    }
    let resolved = resolve_column_names(columns, keys, "la clave primaria")?;
    for (column, _) in &resolved {
        if !column.primary_key {
            return Err(AppError::Invalid(format!(
                "La columna \"{}\" no forma parte de la clave primaria.",
                column.name
            )));
        }
    }
    if resolved.len() != primary.len() {
        return Err(AppError::Invalid(
            "La clave primaria está incompleta.".into(),
        ));
    }
    let mut ordered = Vec::with_capacity(primary.len());
    for pk in primary {
        let (column, cell) = resolved
            .iter()
            .find(|(column, _)| column.name == pk.name)
            .ok_or_else(|| AppError::Invalid("La clave primaria está incompleta.".into()))?;
        if matches!(cell, Cell::Null) {
            return Err(AppError::Invalid(format!(
                "La columna de clave primaria \"{}\" no puede ser NULL.",
                column.name
            )));
        }
        let normalized =
            transfer::normalize_cell(cell, column).map_err(|message| AppError::Invalid(message))?;
        ordered.push(Resolved {
            column: (*column).clone(),
            cell: normalized,
        });
    }
    Ok(ordered)
}

pub fn resolve_changes(columns: &[TableColumn], changes: &[EditValue]) -> Result<Vec<Resolved>> {
    if changes.is_empty() {
        return Err(AppError::Invalid(
            "No hay cambios que guardar en la fila.".into(),
        ));
    }
    let resolved = resolve_column_names(columns, changes, "los cambios")?;
    resolved
        .into_iter()
        .map(|(column, cell)| {
            let normalized = transfer::normalize_cell(cell, column)
                .map_err(|message| AppError::Invalid(message))?;
            Ok(Resolved {
                column: column.clone(),
                cell: normalized,
            })
        })
        .collect()
}

pub fn resolve_insert(columns: &[TableColumn], values: &[EditValue]) -> Result<Vec<Resolved>> {
    let resolved = resolve_column_names(columns, values, "la nueva fila")?;
    let mut out: Vec<Resolved> = Vec::with_capacity(resolved.len());
    for (column, cell) in resolved {
        if column.identity && matches!(cell, Cell::Null) {
            continue;
        }
        let normalized =
            transfer::normalize_cell(cell, column).map_err(|message| AppError::Invalid(message))?;
        out.push(Resolved {
            column: column.clone(),
            cell: normalized,
        });
    }
    for column in columns {
        let provided = out
            .iter()
            .any(|resolved| resolved.column.name == column.name);
        if !provided && !column.identity && !column.nullable && column.default_value.is_none() {
            return Err(AppError::Invalid(format!(
                "La columna obligatoria \"{}\" no tiene valor.",
                column.name
            )));
        }
    }
    Ok(out)
}

fn pg_cast(column: &TableColumn) -> Result<String> {
    let type_name = column.type_name.trim();
    if type_name.is_empty()
        || !type_name.chars().all(|ch| {
            ch.is_ascii_alphanumeric()
                || matches!(ch, ' ' | '_' | '(' | ')' | ',' | '[' | ']' | '.')
        })
    {
        return Err(AppError::Invalid(format!(
            "Tipo de columna no válido para \"{}\".",
            column.name
        )));
    }
    Ok(type_name.to_string())
}

fn placeholder(index: usize, column: &TableColumn, dialect: Dialect) -> Result<String> {
    match dialect {
        Dialect::Postgres => Ok(format!("${}::{}", index + 1, pg_cast(column)?)),
        Dialect::Sqlite | Dialect::Mysql => Ok("?".into()),
    }
}

fn where_clause(keys: &[Resolved], dialect: Dialect, start: usize) -> Result<String> {
    let mut parts = Vec::with_capacity(keys.len());
    for (offset, key) in keys.iter().enumerate() {
        parts.push(format!(
            "{} = {}",
            transfer::quote_identifier(&key.column.name, dialect),
            placeholder(start + offset, &key.column, dialect)?
        ));
    }
    Ok(parts.join(" AND "))
}

pub fn update_sql(
    table_ref: &str,
    changes: &[Resolved],
    keys: &[Resolved],
    dialect: Dialect,
) -> Result<String> {
    if changes.is_empty() || keys.is_empty() {
        return Err(AppError::Invalid(
            "La actualización necesita cambios y clave primaria.".into(),
        ));
    }
    let mut sets = Vec::with_capacity(changes.len());
    for (index, change) in changes.iter().enumerate() {
        sets.push(format!(
            "{} = {}",
            transfer::quote_identifier(&change.column.name, dialect),
            placeholder(index, &change.column, dialect)?
        ));
    }
    let filter = where_clause(keys, dialect, changes.len())?;
    Ok(format!(
        "UPDATE {table_ref} SET {} WHERE {filter}",
        sets.join(", ")
    ))
}

pub fn insert_sql(table_ref: &str, values: &[Resolved], dialect: Dialect) -> Result<String> {
    if values.is_empty() {
        return Ok(match dialect {
            Dialect::Mysql => format!("INSERT INTO {table_ref} () VALUES ()"),
            Dialect::Sqlite | Dialect::Postgres => {
                format!("INSERT INTO {table_ref} DEFAULT VALUES")
            }
        });
    }
    let mut names = Vec::with_capacity(values.len());
    let mut marks = Vec::with_capacity(values.len());
    for (index, value) in values.iter().enumerate() {
        names.push(transfer::quote_identifier(&value.column.name, dialect));
        marks.push(placeholder(index, &value.column, dialect)?);
    }
    Ok(format!(
        "INSERT INTO {table_ref} ({}) VALUES ({})",
        names.join(", "),
        marks.join(", ")
    ))
}

pub fn delete_sql(table_ref: &str, keys: &[Resolved], dialect: Dialect) -> Result<String> {
    if keys.is_empty() {
        return Err(AppError::Invalid(
            "La eliminación necesita clave primaria.".into(),
        ));
    }
    let filter = where_clause(keys, dialect, 0)?;
    Ok(format!("DELETE FROM {table_ref} WHERE {filter}"))
}

pub fn bind_text(cell: &Cell) -> Option<String> {
    match cell {
        Cell::Null => None,
        Cell::Bool { value } => Some(if *value { "1" } else { "0" }.into()),
        Cell::Binary { base64, .. } => Some(format!(
            "\\x{}",
            transfer::hex_encode(&transfer::base64_decode(base64).unwrap_or_default())
        )),
        Cell::Text { value }
        | Cell::Number { value }
        | Cell::Json { value }
        | Cell::Date { value } => Some(value.clone()),
    }
}

pub fn bind_bytes(cell: &Cell) -> Option<Vec<u8>> {
    match cell {
        Cell::Null => None,
        Cell::Binary { base64, .. } => transfer::base64_decode(base64),
        other => bind_text(other).map(String::into_bytes),
    }
}

fn parse_ident(input: &str) -> Option<(String, &str)> {
    let mut chars = input.char_indices();
    let (_, first) = chars.next()?;
    if first == '"' || first == '`' {
        let quote = first;
        let mut out = String::new();
        let mut rest = &input[1..];
        loop {
            let next = rest.find(quote)?;
            out.push_str(&rest[..next]);
            rest = &rest[next + 1..];
            if rest.starts_with(quote) {
                out.push(quote);
                rest = &rest[1..];
                continue;
            }
            break;
        }
        if out.is_empty() {
            return None;
        }
        Some((out, rest))
    } else {
        let end = input
            .find(|ch: char| !(ch.is_ascii_alphanumeric() || ch == '_' || ch == '$'))
            .unwrap_or(input.len());
        if end == 0 {
            return None;
        }
        Some((input[..end].to_string(), &input[end..]))
    }
}

fn skip_space(input: &str) -> &str {
    input.trim_start()
}

fn consume_keyword<'a>(input: &'a str, keyword: &str) -> Option<&'a str> {
    let rest = skip_space(input);
    if rest.len() < keyword.len() {
        return None;
    }
    let (head, tail) = rest.split_at(keyword.len());
    if head.eq_ignore_ascii_case(keyword)
        && !tail
            .chars()
            .next()
            .is_some_and(|ch| ch.is_ascii_alphanumeric() || ch == '_')
    {
        Some(tail)
    } else {
        None
    }
}

/// Reconoce únicamente `SELECT * FROM <tabla>` (con esquema opcional) como objetivo editable.
pub fn simple_select_target(query: &str, dialect: Dialect) -> Option<(String, String)> {
    let mut rest = skip_space(query);
    rest = consume_keyword(rest, "SELECT")?;
    rest = skip_space(rest);
    rest = rest.strip_prefix('*')?;
    rest = consume_keyword(rest, "FROM")?;
    rest = skip_space(rest);
    let (first, tail) = parse_ident(rest)?;
    let mut rest = skip_space(tail);
    let mut schema = None;
    let mut table = first;
    if let Some(after) = rest.strip_prefix('.') {
        let (second, tail) = parse_ident(skip_space(after))?;
        schema = Some(table);
        table = second;
        rest = skip_space(tail);
    }
    let rest = rest.strip_suffix(';').unwrap_or(rest);
    if !rest.trim().is_empty() {
        return None;
    }
    let schema = schema.unwrap_or_else(|| match dialect {
        Dialect::Postgres => "public".into(),
        Dialect::Sqlite => "main".into(),
        Dialect::Mysql => String::new(),
    });
    Some((schema, table))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::query::CellKind;
    use crate::transfer::table_column;

    fn col(name: &str, kind: CellKind, nullable: bool) -> TableColumn {
        table_column(name, "text", kind, nullable)
    }

    fn pk(mut column: TableColumn, identity: bool) -> TableColumn {
        column.primary_key = true;
        column.nullable = false;
        column.identity = identity;
        column
    }

    fn value(column: &str, cell: Cell) -> EditValue {
        EditValue {
            column: column.into(),
            cell,
        }
    }

    fn columns() -> Vec<TableColumn> {
        vec![
            pk(col("id", CellKind::Number, false), true),
            col("name", CellKind::Text, true),
            col("data", CellKind::Binary, true),
        ]
    }

    #[test]
    fn detecta_solo_select_simple_a_tabla() {
        assert_eq!(
            simple_select_target("SELECT * FROM \"orders\";", Dialect::Sqlite),
            Some(("main".into(), "orders".into()))
        );
        assert_eq!(
            simple_select_target("select * from \"public\".\"orders\"", Dialect::Postgres),
            Some(("public".into(), "orders".into()))
        );
        assert_eq!(
            simple_select_target("SELECT * FROM `shop`.`orders`", Dialect::Mysql),
            Some(("shop".into(), "orders".into()))
        );
        assert_eq!(
            simple_select_target("SELECT * FROM \"a\"\"b\"", Dialect::Sqlite),
            Some(("main".into(), "a\"b".into()))
        );
        for rejected in [
            "SELECT id FROM orders",
            "SELECT * FROM orders WHERE id = 1",
            "SELECT * FROM orders JOIN customers ON 1 = 1",
            "SELECT * FROM orders; DELETE FROM orders",
            "SELECT * FROM orders LIMIT 10",
            "SELECT * FROM orders AS o",
            "UPDATE orders SET name = 'x'",
        ] {
            assert_eq!(
                simple_select_target(rejected, Dialect::Postgres),
                None,
                "debió rechazarse: {rejected}"
            );
        }
    }

    #[test]
    fn valida_claves_cambios_e_insercion() {
        let cols = columns();
        let keys = resolve_keys(&cols, &[value("id", Cell::number("7"))]).unwrap();
        assert_eq!(keys.len(), 1);
        assert_eq!(keys[0].cell, Cell::number("7"));
        assert!(resolve_keys(&cols, &[value("name", Cell::text("x"))]).is_err());
        assert!(resolve_keys(&cols, &[value("id", Cell::Null)]).is_err());
        assert!(resolve_keys(&cols, &[]).is_err());

        let changes = resolve_changes(&cols, &[value("name", Cell::text("O'Brien"))]).unwrap();
        assert_eq!(changes[0].cell, Cell::text("O'Brien"));
        assert!(resolve_changes(&cols, &[]).is_err());
        assert!(resolve_changes(&cols, &[value("id", Cell::Null)]).is_err());

        let insert = resolve_insert(
            &cols,
            &[
                value("id", Cell::Null),
                value("name", Cell::text("nuevo")),
                value("data", Cell::Null),
            ],
        )
        .unwrap();
        assert_eq!(insert.len(), 2);
        assert!(resolve_insert(&cols, &[value("id", Cell::Number { value: "x".into() })]).is_err());

        let own_pk = vec![
            pk(col("id", CellKind::Number, false), false),
            col("name", CellKind::Text, false),
        ];
        assert!(resolve_insert(&own_pk, &[value("id", Cell::number("1"))]).is_err());
        assert!(resolve_insert(&own_pk, &[value("id", Cell::Null)]).is_err());
    }

    #[test]
    fn genera_sql_parametrizado_por_motor() {
        let cols = columns();
        let keys = resolve_keys(&cols, &[value("id", Cell::number("7"))]).unwrap();
        let changes = resolve_changes(
            &cols,
            &[
                value("name", Cell::text("a'b\"c")),
                value("data", Cell::binary(&[0, 255])),
            ],
        )
        .unwrap();
        let sql = update_sql("\"orders\"", &changes, &keys, Dialect::Sqlite).unwrap();
        assert_eq!(
            sql,
            "UPDATE \"orders\" SET \"name\" = ?, \"data\" = ? WHERE \"id\" = ?"
        );
        assert!(!sql.contains("a'b"));

        let sql = update_sql("\"public\".\"orders\"", &changes, &keys, Dialect::Postgres).unwrap();
        assert_eq!(
            sql,
            "UPDATE \"public\".\"orders\" SET \"name\" = $1::text, \"data\" = $2::text WHERE \"id\" = $3::text"
        );
        let sql = update_sql("`orders`", &changes, &keys, Dialect::Mysql).unwrap();
        assert_eq!(
            sql,
            "UPDATE `orders` SET `name` = ?, `data` = ? WHERE `id` = ?"
        );

        let insert = resolve_insert(&cols, &[value("name", Cell::text("x"))]).unwrap();
        assert_eq!(
            insert_sql("\"orders\"", &insert, Dialect::Sqlite).unwrap(),
            "INSERT INTO \"orders\" (\"name\") VALUES (?)"
        );
        assert_eq!(
            insert_sql("\"orders\"", &[], Dialect::Sqlite).unwrap(),
            "INSERT INTO \"orders\" DEFAULT VALUES"
        );
        assert_eq!(
            insert_sql("`orders`", &[], Dialect::Mysql).unwrap(),
            "INSERT INTO `orders` () VALUES ()"
        );
        assert_eq!(
            delete_sql("\"orders\"", &keys, Dialect::Sqlite).unwrap(),
            "DELETE FROM \"orders\" WHERE \"id\" = ?"
        );
    }

    #[test]
    fn enlaza_texto_nulo_y_binario_sin_concatenar() {
        assert_eq!(bind_text(&Cell::Null), None);
        assert_eq!(bind_text(&Cell::boolean(true)).as_deref(), Some("1"));
        assert_eq!(
            bind_text(&Cell::binary(&[0, 255])).as_deref(),
            Some("\\x00ff")
        );
        assert_eq!(bind_bytes(&Cell::binary(&[0, 255])), Some(vec![0, 255]));
        assert_eq!(bind_bytes(&Cell::Null), None);
        assert_eq!(bind_bytes(&Cell::text("hola")), Some(b"hola".to_vec()));
    }

    #[test]
    fn rechaza_tipos_peligrosos_en_cast_postgres() {
        let mut bad = col("x", CellKind::Text, true);
        bad.type_name = "text); DROP TABLE orders; --".into();
        let keys = resolve_keys(&columns(), &[value("id", Cell::number("1"))]).unwrap();
        let change = Resolved {
            column: bad,
            cell: Cell::text("a"),
        };
        assert!(update_sql("\"t\"", &[change], &keys, Dialect::Postgres).is_err());
    }
}
