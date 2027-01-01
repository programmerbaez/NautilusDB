use std::sync::atomic::Ordering;

use async_trait::async_trait;
use futures_util::TryStreamExt;
use sqlx::{
    sqlite::{SqliteConnectOptions, SqlitePool, SqlitePoolOptions},
    Column, Either, Executor, Row, TypeInfo, ValueRef,
};

use super::{
    DatabaseDriver, DbObject, ObjectColumn, ObjectDetail, ObjectForeignKey, ObjectIndex,
    QueryContext,
};
use crate::{
    edit::{self, EditValue},
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine},
    query::{
        iso_datetime, paginated_sql_with, single_statement_with, split_statements_with, Cell,
        CellKind, ColumnMeta, Page, QueryResult, SqlDialect,
    },
    transfer::{self, ImportFailure, TableColumn},
};

fn sqlite_kind(type_name: &str) -> CellKind {
    match type_name.to_ascii_uppercase().as_str() {
        "BOOLEAN" | "BOOL" => CellKind::Bool,
        "DATE" | "DATETIME" | "TIMESTAMP" | "TIME" => CellKind::Date,
        "INTEGER" | "INT4" | "REAL" | "NUMERIC" => CellKind::Number,
        "BLOB" => CellKind::Binary,
        _ => CellKind::Text,
    }
}

fn sqlite_column(name: &str, type_name: &str) -> ColumnMeta {
    ColumnMeta::new(name, type_name, sqlite_kind(type_name))
}

pub(crate) enum SqliteRaw<'a> {
    Null,
    Integer(i64),
    Float(f64),
    Text(&'a [u8]),
    Blob(&'a [u8]),
}

fn looks_like_json(text: &str) -> bool {
    let trimmed = text.trim_start();
    (trimmed.starts_with('{') || trimmed.starts_with('['))
        && serde_json::from_str::<serde_json::Value>(trimmed).is_ok()
}

pub(crate) fn sqlite_cell(type_name: &str, raw: SqliteRaw<'_>) -> Cell {
    let upper = type_name.to_ascii_uppercase();
    let boolean = upper == "BOOLEAN" || upper == "BOOL";
    match raw {
        SqliteRaw::Null => Cell::Null,
        SqliteRaw::Integer(value) if boolean => Cell::boolean(value != 0),
        SqliteRaw::Integer(value) => Cell::number(value.to_string()),
        SqliteRaw::Float(value) => {
            let text = if value.is_infinite() {
                if value.is_sign_positive() {
                    "Infinity"
                } else {
                    "-Infinity"
                }
            } else {
                return Cell::number(value.to_string());
            };
            Cell::number(text)
        }
        SqliteRaw::Text(bytes) => match std::str::from_utf8(bytes) {
            Ok(text) if matches!(upper.as_str(), "DATE" | "DATETIME" | "TIMESTAMP" | "TIME") => {
                Cell::date(if upper == "DATETIME" || upper == "TIMESTAMP" {
                    iso_datetime(text, false)
                } else {
                    text.to_string()
                })
            }
            Ok(text) if looks_like_json(text) => Cell::json(text),
            Ok(text) => Cell::text(text),
            Err(_) => Cell::binary(bytes),
        },
        SqliteRaw::Blob(bytes) => Cell::binary(bytes),
    }
}

pub struct SqliteDriver {
    pool: SqlitePool,
}

impl SqliteDriver {
    /// Abre un archivo existente; nunca crea uno nuevo.
    pub async fn connect(profile: &ConnectionProfile) -> Result<Self> {
        let options = SqliteConnectOptions::new()
            .filename(&profile.database)
            .create_if_missing(false);
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(options)
            .await?;
        Ok(Self { pool })
    }

    async fn execute_query_ctx(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
        ctx: &QueryContext,
    ) -> Result<QueryResult> {
        ctx.check()?;
        let pageable = single_statement_with(query, SqlDialect::Sqlite);
        if page > 0 && !pageable {
            return Err(AppError::Invalid("Solo se pagina una sentencia.".into()));
        }
        if page == 0 {
            let statements = split_statements_with(query, SqlDialect::Sqlite);
            if statements.len() > 1 {
                let mut results = Vec::with_capacity(statements.len());
                for statement in statements {
                    results.push(
                        Box::pin(self.execute_query_ctx(statement, 0, page_size, ctx)).await?,
                    );
                }
                return Ok(QueryResult::Multi { results });
            }
        }
        if let Some(sql) = paginated_sql_with(query, page, page_size, SqlDialect::Sqlite) {
            match self
                .run_page(&sql, page, page_size, true, pageable, ctx)
                .await
            {
                Ok(result) => return Ok(result),
                Err(error) => {
                    ctx.check()?;
                    if !matches!(error, AppError::Database(sqlx::Error::Database(_))) {
                        return Err(error);
                    }
                }
            }
        }
        ctx.check()?;
        self.run_page(query, page, page_size, false, pageable, ctx)
            .await
    }

    async fn run_page(
        &self,
        sql: &str,
        page: usize,
        page_size: usize,
        server_page: bool,
        pageable: bool,
        ctx: &QueryContext,
    ) -> Result<QueryResult> {
        let mut connection = tokio::select! {
            biased;
            _ = ctx.cancelled() => return Err(ctx.error()),
            connection = self.pool.acquire() => connection?,
        };
        let flag = ctx.token().flag();
        {
            let mut handle = connection.lock_handle().await?;
            handle.set_progress_handler(1000, move || !flag.load(Ordering::Relaxed));
        }
        let result: Result<QueryResult> = async {
            ctx.check()?;
            // Al repetir para paginar se bloquean las escrituras.
            if page > 0 {
                (&mut *connection)
                    .execute(sqlx::raw_sql("PRAGMA query_only = ON"))
                    .await?;
            }
            let mut out = if server_page {
                Page::server(page_size)
            } else {
                Page::new(page, page_size)
            };
            let outcome: Result<()> = {
                let run = async {
                    let outcome: std::result::Result<(), sqlx::Error> = async {
                        let mut stream = (&mut *connection)
                            .fetch_many(sqlx::raw_sql(sqlx::AssertSqlSafe(sql)));
                        while let Some(item) = stream.try_next().await? {
                            match item {
                                Either::Left(done) => out.affected += done.rows_affected(),
                                Either::Right(row) => {
                                    if out.columns.is_empty() {
                                        out.columns = row
                                            .columns()
                                            .iter()
                                            .map(|c| sqlite_column(c.name(), c.type_info().name()))
                                            .collect();
                                    }
                                    if out.skip > 0 {
                                        out.skip -= 1;
                                        continue;
                                    }
                                    let mut values = Vec::with_capacity(row.len());
                                    for (i, column) in
                                        out.columns.iter_mut().enumerate().take(row.len())
                                    {
                                        let raw = row.try_get_raw(i)?;
                                        let runtime = raw.type_info();
                                        let runtime_name = runtime.name().to_string();
                                        let is_null = raw.is_null();
                                        drop(raw);
                                        if !is_null && column.type_name == "NULL" {
                                            column.type_name = runtime_name.clone();
                                            column.kind = sqlite_kind(&runtime_name);
                                        }
                                        let declared = column.type_name.clone();
                                        let cell = if is_null {
                                            sqlite_cell(&declared, SqliteRaw::Null)
                                        } else {
                                            match runtime_name.as_str() {
                                                "INTEGER" => {
                                                    let value = row.try_get_unchecked::<i64, _>(i)?;
                                                    sqlite_cell(&declared, SqliteRaw::Integer(value))
                                                }
                                                "REAL" => {
                                                    let value = row.try_get_unchecked::<f64, _>(i)?;
                                                    sqlite_cell(&declared, SqliteRaw::Float(value))
                                                }
                                                "TEXT" => {
                                                    let bytes =
                                                        row.try_get_unchecked::<Vec<u8>, _>(i)?;
                                                    sqlite_cell(
                                                        &declared,
                                                        SqliteRaw::Text(&bytes),
                                                    )
                                                }
                                                "BLOB" => {
                                                    let bytes =
                                                        row.try_get_unchecked::<Vec<u8>, _>(i)?;
                                                    sqlite_cell(
                                                        &declared,
                                                        SqliteRaw::Blob(&bytes),
                                                    )
                                                }
                                                _ => Cell::text(runtime_name.clone()),
                                            }
                                        };
                                        if matches!(cell, Cell::Json { .. })
                                            && column.kind == CellKind::Text
                                        {
                                            column.kind = CellKind::Json;
                                        }
                                        values.push(cell);
                                    }
                                    out.rows.push(values);
                                    if out.full() {
                                        break;
                                    }
                                }
                            }
                        }
                        Ok(())
                    }
                    .await;
                    outcome.map_err(AppError::from)
                };
                tokio::pin!(run);
                tokio::select! {
                    biased;
                    _ = ctx.cancelled() => {
                        let error = ctx.error();
                        let _ = tokio::time::timeout(std::time::Duration::from_secs(3), &mut run).await;
                        Err(error)
                    }
                    result = &mut run => result,
                }
            };
            let cleanup = (&mut *connection)
                .execute(sqlx::raw_sql("PRAGMA query_only = OFF"))
                .await;
            if let Err(error) = cleanup {
                if !ctx.is_cancelled() {
                    return Err(error.into());
                }
            }
            outcome?;
            Ok(out.finish(pageable))
        }
        .await;
        if let Ok(mut handle) = connection.lock_handle().await {
            handle.remove_progress_handler();
        }
        result
    }
}

fn sqlite_bind<'q>(
    query: sqlx::query::Query<'q, sqlx::Sqlite, sqlx::sqlite::SqliteArguments>,
    cell: &'q Cell,
) -> sqlx::query::Query<'q, sqlx::Sqlite, sqlx::sqlite::SqliteArguments> {
    match cell {
        Cell::Null => query.bind(Option::<String>::None),
        Cell::Binary { .. } => query.bind(edit::bind_bytes(cell)),
        _ => query.bind(edit::bind_text(cell)),
    }
}

#[async_trait]
impl DatabaseDriver for SqliteDriver {
    async fn ping(&self) -> Result<()> {
        // Leer el catálogo detecta archivos que no son bases SQLite.
        sqlx::query("SELECT count(*) FROM sqlite_master")
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    async fn list_objects(&self) -> Result<Vec<DbObject>> {
        let rows = sqlx::query(
            "SELECT name, type FROM sqlite_master \
             WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY 1",
        )
        .fetch_all(&self.pool)
        .await?;
        rows.iter()
            .map(|row| {
                Ok(DbObject {
                    schema: "main".into(),
                    name: row.try_get(0)?,
                    kind: row.try_get(1)?,
                })
            })
            .collect()
    }

    async fn list_schemas(&self) -> Result<Vec<String>> {
        let rows = sqlx::query("PRAGMA database_list")
            .fetch_all(&self.pool)
            .await?;
        let mut schemas: Vec<String> = rows
            .iter()
            .filter_map(|row| row.try_get::<String, _>(1).ok())
            .filter(|name| !name.is_empty())
            .collect();
        if schemas.is_empty() {
            schemas.push("main".into());
        }
        Ok(schemas)
    }

    async fn list_objects_in_schema(&self, schema: &str) -> Result<Vec<DbObject>> {
        let schema = if schema.trim().is_empty() {
            "main"
        } else {
            schema
        };
        let quoted = transfer::quote_identifier(schema, transfer::Dialect::Sqlite);
        let sql = format!(
            "SELECT name, type FROM {quoted}.sqlite_master \
             WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY 1"
        );
        let rows = sqlx::query(sqlx::AssertSqlSafe(sql))
            .fetch_all(&self.pool)
            .await?;
        rows.iter()
            .map(|row| {
                Ok(DbObject {
                    schema: schema.to_string(),
                    name: row.try_get(0)?,
                    kind: row.try_get(1)?,
                })
            })
            .collect()
    }

    async fn execute_query(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
    ) -> Result<QueryResult> {
        self.execute_query_ctx(query, page, page_size, &QueryContext::unbounded())
            .await
    }

    async fn execute_query_with(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
        ctx: &QueryContext,
    ) -> Result<QueryResult> {
        self.execute_query_ctx(query, page, page_size, ctx).await
    }

    async fn default_query(&self, _schema: &str, name: &str) -> Result<String> {
        Ok(format!("SELECT * FROM \"{}\"", name.replace('"', "\"\"")))
    }

    async fn run_script(&self, script: &str) -> Result<u64> {
        let mut connection = self.pool.acquire().await?;
        let outcome = (&mut *connection)
            .execute(sqlx::raw_sql(sqlx::AssertSqlSafe(script)))
            .await;
        // Si el script dejó una transacción abierta se descarta; sin ella, falla sin efectos.
        let _ = (&mut *connection).execute(sqlx::raw_sql("ROLLBACK")).await;
        Ok(outcome?.rows_affected())
    }

    fn engine(&self) -> Engine {
        Engine::Sqlite
    }

    async fn describe_table(&self, schema: &str, name: &str) -> Result<Vec<TableColumn>> {
        let _ = schema;
        let sql = format!(
            "PRAGMA table_info({})",
            transfer::quote_identifier(name, transfer::Dialect::Sqlite)
        );
        let rows = sqlx::query(sqlx::AssertSqlSafe(sql))
            .fetch_all(&self.pool)
            .await?;
        let pk_rows = rows
            .iter()
            .filter(|row| row.try_get::<i64, _>(5).unwrap_or(0) > 0)
            .count();
        let ddl_row =
            sqlx::query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1")
                .bind(name)
                .fetch_optional(&self.pool)
                .await?;
        let ddl: String = match ddl_row {
            Some(row) => row.try_get::<Option<String>, _>(0)?.unwrap_or_default(),
            None => String::new(),
        };
        let without_rowid = ddl.to_ascii_uppercase().contains("WITHOUT ROWID");
        rows.iter()
            .map(|row| {
                let name: String = row.try_get(1)?;
                let type_name: String = row.try_get(2)?;
                let not_null: i64 = row.try_get(3)?;
                let default_value: Option<String> = row.try_get(4)?;
                let pk_order: i64 = row.try_get(5)?;
                let primary_key = pk_order > 0;
                let identity = primary_key
                    && pk_rows == 1
                    && !without_rowid
                    && type_name.trim().eq_ignore_ascii_case("INTEGER");
                Ok(TableColumn {
                    kind: sqlite_kind(&type_name),
                    name,
                    type_name,
                    nullable: not_null == 0 && !primary_key,
                    default_value,
                    primary_key,
                    identity,
                })
            })
            .collect()
    }

    async fn table_kind(&self, schema: &str, name: &str) -> Result<Option<String>> {
        let _ = schema;
        let row = sqlx::query(
            "SELECT type FROM sqlite_master WHERE type IN ('table', 'view') AND name = ? LIMIT 1",
        )
        .bind(name)
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(row) => Ok(Some(row.try_get(0)?)),
            None => Ok(None),
        }
    }

    async fn describe_object(&self, schema: &str, name: &str) -> Result<ObjectDetail> {
        let schema_name = if schema.trim().is_empty() {
            "main"
        } else {
            schema
        };
        let kind = self
            .table_kind(schema_name, name)
            .await?
            .ok_or_else(|| AppError::Invalid(format!("No se encontró el objeto \"{name}\".")))?;
        let columns = self.describe_table(schema_name, name).await?;
        let quoted_table = transfer::quote_identifier(name, transfer::Dialect::Sqlite);
        let pragma = |command: &str| {
            if schema_name == "main" {
                format!("PRAGMA {command}({quoted_table})")
            } else {
                format!(
                    "PRAGMA {}.{command}({quoted_table})",
                    transfer::quote_identifier(schema_name, transfer::Dialect::Sqlite)
                )
            }
        };

        let fk_rows = sqlx::query(sqlx::AssertSqlSafe(pragma("foreign_key_list")))
            .fetch_all(&self.pool)
            .await?;
        let mut foreign_keys: Vec<ObjectForeignKey> = Vec::new();
        let mut references = std::collections::HashMap::new();
        for row in &fk_rows {
            let id: i64 = row.try_get(0)?;
            let ref_table: String = row.try_get(2)?;
            let column: String = row.try_get(3)?;
            let ref_column: Option<String> = row.try_get(4)?;
            let ref_column = ref_column.unwrap_or_default();
            let reference = format!("{schema_name}.{ref_table}.{ref_column}");
            references.insert(column.clone(), reference);
            match foreign_keys.last_mut() {
                Some(fk) if fk.name == format!("fk_{name}_{id}") => {
                    fk.columns.push(column);
                    fk.referenced_columns.push(ref_column);
                }
                _ => foreign_keys.push(ObjectForeignKey {
                    name: format!("fk_{name}_{id}"),
                    columns: vec![column],
                    referenced_schema: schema_name.to_string(),
                    referenced_table: ref_table,
                    referenced_columns: vec![ref_column],
                }),
            }
        }

        let index_rows = sqlx::query(sqlx::AssertSqlSafe(pragma("index_list")))
            .fetch_all(&self.pool)
            .await?;
        let mut indexes: Vec<ObjectIndex> = Vec::new();
        for row in &index_rows {
            let index_name: String = row.try_get(1)?;
            let unique: i64 = row.try_get(2)?;
            let origin: String = row.try_get(3)?;
            let primary = origin == "pk";
            let quoted_index = transfer::quote_identifier(&index_name, transfer::Dialect::Sqlite);
            let info_rows = sqlx::query(sqlx::AssertSqlSafe(format!(
                "PRAGMA index_info({quoted_index})"
            )))
            .fetch_all(&self.pool)
            .await?;
            let mut index_columns = Vec::new();
            for info in &info_rows {
                if let Ok(Some(column)) = info.try_get::<Option<String>, _>(2) {
                    index_columns.push(column);
                }
            }
            let definition = sqlx::query(
                "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ? LIMIT 1",
            )
            .bind(&index_name)
            .fetch_optional(&self.pool)
            .await?
            .and_then(|row| row.try_get::<Option<String>, _>(0).ok().flatten());
            indexes.push(ObjectIndex {
                name: index_name,
                columns: index_columns,
                unique: unique != 0,
                primary,
                definition,
            });
        }
        if !indexes.iter().any(|index| index.primary) {
            let pk_columns: Vec<String> = columns
                .iter()
                .filter(|column| column.primary_key)
                .map(|column| column.name.clone())
                .collect();
            if !pk_columns.is_empty() {
                indexes.insert(
                    0,
                    ObjectIndex {
                        name: format!("pk_{name}"),
                        columns: pk_columns,
                        unique: true,
                        primary: true,
                        definition: None,
                    },
                );
            }
        }
        indexes.sort_by(|a, b| b.primary.cmp(&a.primary).then_with(|| a.name.cmp(&b.name)));

        let mut object_columns: Vec<ObjectColumn> =
            columns.iter().map(ObjectColumn::from).collect();
        for column in &mut object_columns {
            column.references = references.get(&column.name).cloned();
        }
        let ddl = self.table_ddl(schema_name, name).await?;
        Ok(ObjectDetail {
            schema: schema_name.to_string(),
            name: name.to_string(),
            kind,
            object_type: None,
            columns: object_columns,
            indexes,
            foreign_keys,
            ddl,
        })
    }

    async fn update_row(
        &self,
        schema: &str,
        table: &str,
        keys: Vec<EditValue>,
        changes: Vec<EditValue>,
    ) -> Result<u64> {
        let kind = self
            .table_kind(schema, table)
            .await?
            .ok_or_else(|| AppError::Invalid(format!("No se encontró la tabla \"{table}\".")))?;
        let columns = self.describe_table(schema, table).await?;
        edit::validate_target(&columns, &kind)?;
        let keys = edit::resolve_keys(&columns, &keys)?;
        let changes = edit::resolve_changes(&columns, &changes)?;
        let dialect = transfer::dialect(self.engine());
        let table_ref = transfer::sql_table_ref(schema, table, dialect);
        let sql = edit::update_sql(&table_ref, &changes, &keys, dialect)?;
        let mut query = sqlx::query(sqlx::AssertSqlSafe(sql));
        for item in changes.iter().chain(keys.iter()) {
            query = sqlite_bind(query, &item.cell);
        }
        let mut tx = self.pool.begin().await?;
        let outcome = query.execute(&mut *tx).await;
        match outcome {
            Ok(result) => {
                tx.commit().await?;
                Ok(result.rows_affected())
            }
            Err(error) => {
                let _ = tx.rollback().await;
                Err(error.into())
            }
        }
    }

    async fn insert_row(&self, schema: &str, table: &str, values: Vec<EditValue>) -> Result<u64> {
        let kind = self
            .table_kind(schema, table)
            .await?
            .ok_or_else(|| AppError::Invalid(format!("No se encontró la tabla \"{table}\".")))?;
        let columns = self.describe_table(schema, table).await?;
        edit::validate_target(&columns, &kind)?;
        let values = edit::resolve_insert(&columns, &values)?;
        let dialect = transfer::dialect(self.engine());
        let table_ref = transfer::sql_table_ref(schema, table, dialect);
        let sql = edit::insert_sql(&table_ref, &values, dialect)?;
        let mut query = sqlx::query(sqlx::AssertSqlSafe(sql));
        for item in &values {
            query = sqlite_bind(query, &item.cell);
        }
        let mut tx = self.pool.begin().await?;
        let outcome = query.execute(&mut *tx).await;
        match outcome {
            Ok(result) => {
                tx.commit().await?;
                Ok(result.rows_affected())
            }
            Err(error) => {
                let _ = tx.rollback().await;
                Err(error.into())
            }
        }
    }

    async fn delete_row(&self, schema: &str, table: &str, keys: Vec<EditValue>) -> Result<u64> {
        let kind = self
            .table_kind(schema, table)
            .await?
            .ok_or_else(|| AppError::Invalid(format!("No se encontró la tabla \"{table}\".")))?;
        let columns = self.describe_table(schema, table).await?;
        edit::validate_target(&columns, &kind)?;
        let keys = edit::resolve_keys(&columns, &keys)?;
        let dialect = transfer::dialect(self.engine());
        let table_ref = transfer::sql_table_ref(schema, table, dialect);
        let sql = edit::delete_sql(&table_ref, &keys, dialect)?;
        let mut query = sqlx::query(sqlx::AssertSqlSafe(sql));
        for item in &keys {
            query = sqlite_bind(query, &item.cell);
        }
        let mut tx = self.pool.begin().await?;
        let outcome = query.execute(&mut *tx).await;
        match outcome {
            Ok(result) => {
                tx.commit().await?;
                Ok(result.rows_affected())
            }
            Err(error) => {
                let _ = tx.rollback().await;
                Err(error.into())
            }
        }
    }

    async fn table_ddl(&self, schema: &str, name: &str) -> Result<String> {
        let _ = schema;
        let row = sqlx::query(
            "SELECT sql FROM sqlite_master WHERE type IN ('table', 'view') AND name = ? LIMIT 1",
        )
        .bind(name)
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(row) => {
                let sql: Option<String> = row.try_get(0)?;
                sql.filter(|value| !value.trim().is_empty()).ok_or_else(|| {
                    AppError::Invalid(format!("No se encontró la definición SQL de \"{name}\"."))
                })
            }
            None => Err(AppError::Invalid(format!(
                "No se encontró la definición SQL de \"{name}\"."
            ))),
        }
    }

    async fn import_statements(
        &self,
        statements: &[String],
    ) -> std::result::Result<(), ImportFailure> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|error| ImportFailure::Before(error.into()))?;
        for (index, statement) in statements.iter().enumerate() {
            if let Err(error) = (&mut *tx)
                .execute(sqlx::raw_sql(sqlx::AssertSqlSafe(statement.as_str())))
                .await
            {
                let _ = tx.rollback().await;
                return Err(ImportFailure::Statement {
                    index,
                    error: error.into(),
                });
            }
        }
        tx.commit()
            .await
            .map_err(|error| ImportFailure::Before(error.into()))
    }

    async fn disconnect(&self) {
        self.pool.close().await;
    }
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    use std::time::{Duration, Instant};

    use super::{sqlite_cell, DatabaseDriver, QueryContext, SqliteDriver, SqliteRaw};
    use crate::{
        error::ErrorCode,
        profiles::ConnectionProfile,
        query::{Cell, CellKind, QueryResult},
    };

    fn profile(path: &Path) -> ConnectionProfile {
        ConnectionProfile {
            id: "test".into(),
            name: "test".into(),
            engine: crate::profiles::Engine::Sqlite,
            host: String::new(),
            port: 0,
            database: path.to_string_lossy().into_owned(),
            user: String::new(),
            ssl_mode: crate::profiles::SslMode::Disable,
            tls_ca_path: String::new(),
            tls_client_cert_path: String::new(),
            tls_client_key_path: String::new(),
            tls_verify_hostname: true,
            ssh: None,
            read_only: false,
            group: String::new(),
            color: String::new(),
            order: 0,
            timeout_secs: 60,
        }
    }

    async fn seeded() -> (SqliteDriver, PathBuf) {
        let path = std::env::temp_dir().join(format!(
            "nautilusdb-pagination-{}.sqlite",
            uuid::Uuid::new_v4()
        ));
        std::fs::File::create(&path).unwrap();
        let driver = SqliteDriver::connect(&profile(&path)).await.unwrap();
        driver
            .run_script(
                "CREATE TABLE items (id INTEGER PRIMARY KEY, label TEXT NOT NULL); \
                 WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 1000) \
                 INSERT INTO items (id, label) SELECT n, 'fila-' || n FROM seq;",
            )
            .await
            .unwrap();
        (driver, path)
    }

    fn id_pages(result: QueryResult) -> (Vec<i64>, Option<bool>) {
        let QueryResult::Table { rows, has_more, .. } = result else {
            return (Vec::new(), None);
        };
        let ids = rows.into_iter().map(|row| number_i64(&row[0])).collect();
        (ids, Some(has_more))
    }

    fn number_i64(cell: &Cell) -> i64 {
        match cell {
            Cell::Number { value } => value.parse().unwrap(),
            other => panic!("se esperaba un número, llegó {other:?}"),
        }
    }

    #[tokio::test]
    async fn paginacion_sin_duplicados_ni_saltos_en_orden_estable() {
        let (driver, path) = seeded().await;
        let expected: Vec<i64> = (1..=1000).collect();
        for page_size in [100usize, 500, 1000, 5000] {
            for (query, want) in [
                ("SELECT id FROM items ORDER BY id;", expected.clone()),
                (
                    "SELECT id FROM items ORDER BY id DESC",
                    expected.iter().rev().copied().collect::<Vec<_>>(),
                ),
            ] {
                let mut ids = Vec::new();
                let mut page = 0usize;
                loop {
                    let result = driver.execute_query(query, page, page_size).await.unwrap();
                    let (got, has_more) = id_pages(result);
                    let has_more = has_more.expect("se esperaba una tabla");
                    assert!(
                        !got.is_empty(),
                        "página vacía en {page} con tamaño {page_size}"
                    );
                    ids.extend(got);
                    if !has_more {
                        break;
                    }
                    page += 1;
                    assert!(page < 100, "demasiadas páginas con tamaño {page_size}");
                }
                assert_eq!(ids, want, "tamaño {page_size}, consulta {query}");
            }
        }
        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    #[tokio::test]
    async fn literales_con_punto_y_coma_y_alternativas_se_paginan() {
        let (driver, path) = seeded().await;
        let query = "SELECT id, ';' AS sep FROM items WHERE id <= 250 ORDER BY id;";
        let mut ids = Vec::new();
        for page in 0..3 {
            let result = driver.execute_query(query, page, 100).await.unwrap();
            let QueryResult::Table {
                columns,
                rows,
                has_more,
                ..
            } = result
            else {
                panic!("se esperaba una tabla");
            };
            assert_eq!(
                columns.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
                vec!["id", "sep"]
            );
            assert!(rows.iter().all(|row| row[1] == Cell::text(";")));
            ids.extend(rows.iter().map(|row| number_i64(&row[0])));
            assert_eq!(has_more, page < 2);
        }
        assert_eq!(ids, (1..=250).collect::<Vec<_>>());
        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    #[tokio::test]
    async fn script_multi_sentencia_devuelve_resultados_independientes() {
        let (driver, path) = seeded().await;
        let result = driver
            .execute_query(
                "SELECT ';' AS sep; INSERT INTO items (id, label) VALUES (1001, 'nueva'); \
                 SELECT id, label FROM items WHERE id = 1001;",
                0,
                100,
            )
            .await
            .unwrap();
        let QueryResult::Multi { results } = result else {
            panic!("se esperaba un resultado múltiple");
        };
        assert_eq!(results.len(), 3);

        let QueryResult::Table {
            columns,
            rows,
            affected,
            ..
        } = &results[0]
        else {
            panic!("se esperaba la primera consulta");
        };
        assert_eq!(
            columns.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
            vec!["sep"]
        );
        assert_eq!(rows, &vec![vec![Cell::text(";")]]);
        assert_eq!(*affected, 0);

        let QueryResult::Table {
            columns,
            rows,
            affected,
            ..
        } = &results[1]
        else {
            panic!("se esperaba el insert");
        };
        assert!(columns.is_empty());
        assert!(rows.is_empty());
        assert_eq!(*affected, 1);

        let QueryResult::Table {
            columns,
            rows,
            affected,
            ..
        } = &results[2]
        else {
            panic!("se esperaba la segunda consulta");
        };
        assert_eq!(
            columns.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
            vec!["id", "label"]
        );
        assert_eq!(rows, &vec![vec![Cell::number("1001"), Cell::text("nueva")]]);
        assert_eq!(*affected, 0);

        let single = driver
            .execute_query("SELECT ';' AS sep", 0, 100)
            .await
            .unwrap();
        let QueryResult::Table {
            columns,
            rows,
            has_more,
            ..
        } = single
        else {
            panic!("se esperaba una tabla paginable");
        };
        assert_eq!(
            columns.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
            vec!["sep"]
        );
        assert_eq!(rows, vec![vec![Cell::text(";")]]);
        assert!(!has_more);

        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    #[tokio::test]
    async fn sentencias_no_select_y_multiples_conservan_su_comportamiento() {
        let (driver, path) = seeded().await;

        let insert = driver
            .execute_query(
                "INSERT INTO items (id, label) VALUES (1001, 'nueva')",
                0,
                100,
            )
            .await
            .unwrap();
        let QueryResult::Table {
            rows,
            affected,
            has_more,
            ..
        } = insert
        else {
            panic!("se esperaba una tabla");
        };
        assert!(rows.is_empty());
        assert_eq!(affected, 1);
        assert!(!has_more);

        assert!(driver
            .execute_query("SELECT 1; SELECT 2", 1, 100)
            .await
            .is_err());

        let multi = driver
            .execute_query(
                "UPDATE items SET label = 'script' WHERE id = 2; SELECT label FROM items WHERE id = 2; -- fin",
                0,
                100,
            )
            .await
            .unwrap();
        let QueryResult::Multi { results } = multi else {
            panic!("se esperaba un resultado múltiple");
        };
        assert_eq!(results.len(), 2);
        let QueryResult::Table { affected, .. } = &results[0] else {
            panic!("se esperaba la actualización");
        };
        assert_eq!(*affected, 1);
        let QueryResult::Table { rows, .. } = &results[1] else {
            panic!("se esperaba la consulta");
        };
        assert_eq!(rows, &vec![vec![Cell::text("script")]]);

        let update = driver
            .execute_query("UPDATE items SET label = 'cambiada' WHERE id = 1", 1, 100)
            .await;
        assert!(update.is_err(), "la página > 0 no debe permitir escrituras");
        let (ids, _) = id_pages(
            driver
                .execute_query("SELECT id FROM items WHERE label = 'cambiada'", 0, 100)
                .await
                .unwrap(),
        );
        assert!(ids.is_empty());

        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn mapea_tipos_sqlite_conservando_valores() {
        assert_eq!(sqlite_cell("INTEGER", SqliteRaw::Null), Cell::Null);
        assert_eq!(
            sqlite_cell("INTEGER", SqliteRaw::Integer(i64::MAX)),
            Cell::number("9223372036854775807")
        );
        assert_eq!(
            sqlite_cell("BOOLEAN", SqliteRaw::Integer(1)),
            Cell::boolean(true)
        );
        assert_eq!(
            sqlite_cell("BOOLEAN", SqliteRaw::Integer(0)),
            Cell::boolean(false)
        );
        assert_eq!(
            sqlite_cell("REAL", SqliteRaw::Float(12.5)),
            Cell::number("12.5")
        );
        assert_eq!(
            sqlite_cell("DATETIME", SqliteRaw::Text(b"2026-12-30 12:34:56")),
            Cell::date("2026-12-30T12:34:56")
        );
        assert_eq!(
            sqlite_cell("TEXT", SqliteRaw::Text(br#"{"n":9007199254740993}"#)),
            Cell::json(r#"{"n":9007199254740993}"#)
        );
        assert_eq!(
            sqlite_cell("TEXT", SqliteRaw::Text(b"texto normal")),
            Cell::text("texto normal")
        );
        assert_eq!(
            sqlite_cell("TEXT", SqliteRaw::Text(&[0xff, 0x00, 0xfe])),
            Cell::binary(&[0xff, 0x00, 0xfe])
        );
    }

    #[test]
    fn blob_no_utf8_en_sqlite_se_conserva_y_se_expone_como_binario() {
        let raw = [0xff, 0x00, 0xfe];
        let cell = sqlite_cell("BLOB", SqliteRaw::Blob(&raw));
        assert_eq!(cell, Cell::binary(&raw));
        assert_eq!(
            serde_json::to_value(&cell).unwrap(),
            serde_json::json!({ "kind": "binary", "base64": "/wD+", "length": 3 })
        );
    }

    #[tokio::test]
    async fn consulta_sqlite_devuelve_celdas_tipadas_sin_corromper_blob() {
        let path =
            std::env::temp_dir().join(format!("nautilusdb-types-{}.sqlite", uuid::Uuid::new_v4()));
        std::fs::File::create(&path).unwrap();
        let driver = SqliteDriver::connect(&profile(&path)).await.unwrap();
        driver
            .run_script(
                "CREATE TABLE typed (id INTEGER PRIMARY KEY, flag BOOLEAN, created DATETIME, \
                 payload BLOB NOT NULL, huge INTEGER, meta JSON); \
                 INSERT INTO typed VALUES (1, 1, '2026-12-30 12:34:56', X'FF00FE', \
                 9223372036854775807, '{\"n\":9007199254740993}');",
            )
            .await
            .unwrap();
        let result = driver
            .execute_query("SELECT * FROM typed ORDER BY id", 0, 100)
            .await
            .unwrap();
        let QueryResult::Table { columns, rows, .. } = result else {
            panic!("se esperaba una tabla");
        };
        assert_eq!(
            columns.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
            vec!["id", "flag", "created", "payload", "huge", "meta"]
        );
        assert_eq!(columns[1].kind, CellKind::Bool);
        assert_eq!(columns[2].kind, CellKind::Date);
        assert_eq!(columns[3].kind, CellKind::Binary);
        let row = &rows[0];
        assert_eq!(row[0], Cell::number("1"));
        assert_eq!(row[1], Cell::boolean(true));
        assert_eq!(row[2], Cell::date("2026-12-30T12:34:56"));
        assert_eq!(row[3], Cell::binary(&[0xff, 0x00, 0xfe]));
        assert_eq!(row[4], Cell::number("9223372036854775807"));
        assert_eq!(row[5], Cell::json(r#"{"n":9007199254740993}"#));
        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    async fn transfer_table() -> (SqliteDriver, PathBuf) {
        let path = std::env::temp_dir().join(format!(
            "nautilusdb-transfer-{}.sqlite",
            uuid::Uuid::new_v4()
        ));
        std::fs::File::create(&path).unwrap();
        let driver = SqliteDriver::connect(&profile(&path)).await.unwrap();
        driver
            .run_script(
                "CREATE TABLE typed (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, \
                 activo BOOLEAN, creado DATETIME, meta JSON, payload BLOB);",
            )
            .await
            .unwrap();
        driver
            .execute_query(
                "INSERT INTO typed VALUES (1, 'Ana \"la jefa\", línea 1\nlínea 2', 1, \
                 '2026-12-30 12:34:56', '{\"n\":9007199254740993}', X'FF00FE');",
                0,
                100,
            )
            .await
            .unwrap();
        driver
            .execute_query(
                "INSERT INTO typed VALUES (2, '', 0, NULL, NULL, NULL);",
                0,
                100,
            )
            .await
            .unwrap();
        (driver, path)
    }

    async fn typed_rows(driver: &SqliteDriver) -> Vec<Vec<Cell>> {
        let QueryResult::Table { rows, .. } = driver
            .execute_query("SELECT * FROM typed ORDER BY id", 0, 100)
            .await
            .unwrap()
        else {
            panic!("se esperaba una tabla");
        };
        rows
    }

    #[tokio::test]
    async fn describe_table_expone_tipos_nulabilidad_y_valores_por_defecto() {
        let path = std::env::temp_dir().join(format!(
            "nautilusdb-describe-{}.sqlite",
            uuid::Uuid::new_v4()
        ));
        std::fs::File::create(&path).unwrap();
        let driver = SqliteDriver::connect(&profile(&path)).await.unwrap();
        driver
            .run_script(
                "CREATE TABLE items (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, \
                 activo BOOLEAN DEFAULT 1, creado DATETIME, payload BLOB);",
            )
            .await
            .unwrap();
        let columns = driver.describe_table("main", "items").await.unwrap();
        let names: Vec<_> = columns.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, vec!["id", "nombre", "activo", "creado", "payload"]);
        let kinds: Vec<_> = columns.iter().map(|c| c.kind).collect();
        assert_eq!(
            kinds,
            vec![
                CellKind::Number,
                CellKind::Text,
                CellKind::Bool,
                CellKind::Date,
                CellKind::Binary,
            ]
        );
        assert!(!columns[1].nullable);
        assert_eq!(columns[2].default_value.as_deref(), Some("1"));
        assert_eq!(
            driver.table_ddl("main", "items").await.unwrap(),
            "CREATE TABLE items (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, \
             activo BOOLEAN DEFAULT 1, creado DATETIME, payload BLOB)"
        );
        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    #[tokio::test]
    async fn exporta_csv_json_insert_y_volcado_en_sqlite() {
        let (driver, path) = transfer_table().await;

        let csv = driver.export_table("main", "typed", "csv").await.unwrap();
        assert_eq!(csv.row_count, 2);
        assert_eq!(
            csv.contents,
            "id,nombre,activo,creado,meta,payload\n\
             1,\"Ana \"\"la jefa\"\", línea 1\nlínea 2\",true,2026-12-30T12:34:56,\
             \"{\"\"n\"\":9007199254740993}\",0xff00fe\n\
             2,\"\",false,,,\n"
        );

        let json = driver.export_table("main", "typed", "json").await.unwrap();
        assert_eq!(json.row_count, 2);
        assert!(json.contents.starts_with("[\n"));
        assert!(json
            .contents
            .contains("\"id\": 1, \"nombre\": \"Ana \\\"la jefa\\\", línea 1\\nlínea 2\""));
        assert!(json.contents.contains("\"activo\": true"));
        assert!(json.contents.contains("\"meta\": {\"n\":9007199254740993}"));
        assert!(json
            .contents
            .contains("\"payload\": {\"$binary\":{\"base64\":\"/wD+\",\"length\":3}}"));
        assert!(json.contents.contains(
            "    { \"id\": 2, \"nombre\": \"\", \"activo\": false, \"creado\": null, \"meta\": null, \"payload\": null }"
        ));
        let parsed: serde_json::Value = serde_json::from_str(&json.contents).unwrap();
        assert!(parsed.is_array());

        let sql = driver.export_table("main", "typed", "sql").await.unwrap();
        assert_eq!(sql.row_count, 2);
        assert!(sql.contents.contains(
            "INSERT INTO \"typed\" (\"id\", \"nombre\", \"activo\", \"creado\", \"meta\", \"payload\") VALUES (1, 'Ana \"la jefa\", línea 1\nlínea 2', TRUE, '2026-12-30T12:34:56', '{\"n\":9007199254740993}', X'ff00fe');"
        ));
        assert!(sql
            .contents
            .contains("VALUES (2, '', FALSE, NULL, NULL, NULL);"));

        let dump = driver
            .export_table("main", "typed", "sql-dump")
            .await
            .unwrap();
        assert_eq!(dump.row_count, 2);
        assert!(dump
            .contents
            .starts_with("-- NautilusDB: volcado de typed\nBEGIN;\n"));
        assert!(dump.contents.contains("CREATE TABLE typed ("));
        assert!(dump.contents.ends_with("COMMIT;\n"));
        assert_eq!(dump.contents.matches("INSERT INTO \"typed\"").count(), 2);

        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    #[tokio::test]
    async fn ida_y_vuelta_sql_e_insert_y_volcado_en_sqlite() {
        let (driver, path) = transfer_table().await;
        let original = typed_rows(&driver).await;
        assert_eq!(original.len(), 2);

        let sql = driver.export_table("main", "typed", "sql").await.unwrap();
        driver.run_script("DELETE FROM typed;").await.unwrap();
        assert!(typed_rows(&driver).await.is_empty());
        driver.run_script(&sql.contents).await.unwrap();
        assert_eq!(typed_rows(&driver).await, original);

        let dump = driver
            .export_table("main", "typed", "sql-dump")
            .await
            .unwrap();
        driver.run_script("DROP TABLE typed;").await.unwrap();
        driver.run_script(&dump.contents).await.unwrap();
        assert_eq!(typed_rows(&driver).await, original);
        let columns = driver.describe_table("main", "typed").await.unwrap();
        assert!(!columns[1].nullable);

        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    #[tokio::test]
    async fn importacion_es_todo_o_nada_ante_error_de_validacion_o_de_base() {
        let path =
            std::env::temp_dir().join(format!("nautilusdb-import-{}.sqlite", uuid::Uuid::new_v4()));
        std::fs::File::create(&path).unwrap();
        let driver = SqliteDriver::connect(&profile(&path)).await.unwrap();
        driver
            .run_script(
                "CREATE TABLE items (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, \
                 CHECK (nombre <> 'prohibido'));",
            )
            .await
            .unwrap();
        let columns = vec!["id".to_string(), "nombre".to_string()];

        let invalid_number = driver
            .import_rows(
                "main",
                "items",
                columns.clone(),
                vec![
                    vec![Cell::number("1"), Cell::text("válida")],
                    vec![Cell::number("dos"), Cell::text("mala")],
                ],
            )
            .await
            .unwrap();
        assert_eq!(invalid_number.inserted, 0);
        assert_eq!(invalid_number.errors.len(), 1);
        assert_eq!(invalid_number.errors[0].row, 2);
        assert_eq!(invalid_number.errors[0].column.as_deref(), Some("id"));
        assert!(typed_count(&driver, "items").await == 0);

        let db_error = driver
            .import_rows(
                "main",
                "items",
                columns.clone(),
                vec![
                    vec![Cell::number("1"), Cell::text("válida")],
                    vec![Cell::number("2"), Cell::text("prohibido")],
                    vec![Cell::number("3"), Cell::text("otra válida")],
                ],
            )
            .await
            .unwrap();
        assert_eq!(db_error.inserted, 0);
        assert_eq!(db_error.errors.len(), 1);
        assert_eq!(db_error.errors[0].row, 2);
        assert!(db_error.errors[0]
            .message
            .contains("No se pudo insertar la fila"));
        assert!(typed_count(&driver, "items").await == 0);

        let duplicate = driver
            .import_rows(
                "main",
                "items",
                columns.clone(),
                vec![
                    vec![Cell::number("1"), Cell::text("primera")],
                    vec![Cell::number("1"), Cell::text("duplicada")],
                ],
            )
            .await
            .unwrap();
        assert_eq!(duplicate.inserted, 0);
        assert_eq!(duplicate.errors[0].row, 2);
        assert!(typed_count(&driver, "items").await == 0);

        let ok = driver
            .import_rows(
                "main",
                "items",
                columns,
                vec![
                    vec![Cell::number("1"), Cell::text("uno")],
                    vec![Cell::number("2"), Cell::text("dos")],
                ],
            )
            .await
            .unwrap();
        assert_eq!(ok.inserted, 2);
        assert!(ok.errors.is_empty());
        assert_eq!(typed_count(&driver, "items").await, 2);

        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    async fn typed_count(driver: &SqliteDriver, table: &str) -> i64 {
        let QueryResult::Table { rows, .. } = driver
            .execute_query(&format!("SELECT COUNT(*) FROM {table}"), 0, 100)
            .await
            .unwrap()
        else {
            panic!("se esperaba una tabla");
        };
        number_i64(&rows[0][0])
    }

    fn edit_value(column: &str, cell: Cell) -> crate::edit::EditValue {
        crate::edit::EditValue {
            column: column.into(),
            cell,
        }
    }

    #[tokio::test]
    async fn detecta_pk_identidad_vistas_y_tablas_sin_pk() {
        let (driver, path) = seeded().await;
        let columns = driver.describe_table("main", "items").await.unwrap();
        assert_eq!(columns.len(), 2);
        assert!(columns[0].primary_key);
        assert!(columns[0].identity);
        assert!(!columns[0].nullable);
        assert!(!columns[1].primary_key);
        assert!(!columns[1].nullable);

        let info = driver
            .edit_info("main", "items")
            .await
            .unwrap()
            .expect("items es editable");
        assert_eq!(info.kind, "table");
        assert_eq!(info.primary_key, vec!["id".to_string()]);

        driver
            .run_script(
                "CREATE TABLE logs (msg TEXT); \
                 CREATE TABLE codes (a TEXT NOT NULL, b INTEGER NOT NULL, label TEXT, PRIMARY KEY (a, b)); \
                 CREATE VIEW item_labels AS SELECT id, label FROM items;",
            )
            .await
            .unwrap();

        let logs = driver.edit_info("main", "logs").await.unwrap().unwrap();
        assert!(logs.primary_key.is_empty());
        assert!(driver
            .insert_row("main", "logs", vec![edit_value("msg", Cell::text("no"))])
            .await
            .is_err());
        assert!(driver
            .update_row(
                "main",
                "logs",
                vec![edit_value("msg", Cell::text("x"))],
                vec![edit_value("msg", Cell::text("y"))]
            )
            .await
            .is_err());

        let codes = driver.edit_info("main", "codes").await.unwrap().unwrap();
        assert_eq!(codes.primary_key, vec!["a".to_string(), "b".to_string()]);
        assert!(codes.columns[0].primary_key && !codes.columns[0].identity);
        assert!(codes.columns[1].primary_key);

        let view = driver
            .edit_info("main", "item_labels")
            .await
            .unwrap()
            .unwrap();
        assert_eq!(view.kind, "view");
        assert!(view.primary_key.is_empty());
        assert!(driver
            .update_row(
                "main",
                "item_labels",
                vec![edit_value("id", Cell::number("1"))],
                vec![edit_value("label", Cell::text("x"))]
            )
            .await
            .is_err());
        assert!(driver
            .insert_row(
                "main",
                "item_labels",
                vec![edit_value("label", Cell::text("x"))]
            )
            .await
            .is_err());

        assert!(driver
            .edit_info("main", "inexistente")
            .await
            .unwrap()
            .is_none());

        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    #[tokio::test]
    async fn crud_parametrizado_sqlite_con_comillas_nulos_y_binarios() {
        let path =
            std::env::temp_dir().join(format!("nautilusdb-edit-{}.sqlite", uuid::Uuid::new_v4()));
        std::fs::File::create(&path).unwrap();
        let driver = SqliteDriver::connect(&profile(&path)).await.unwrap();
        driver
            .run_script(
                "CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, \
                 note TEXT, payload BLOB, price NUMERIC); \
                 CREATE TABLE codes (a TEXT NOT NULL, b INTEGER NOT NULL, label TEXT, \
                 PRIMARY KEY (a, b));",
            )
            .await
            .unwrap();

        let tricky = "O'Brien \"quoted\" \n x'; DROP TABLE products; --";
        let insert = driver
            .insert_row(
                "main",
                "products",
                vec![
                    edit_value("name", Cell::text(tricky)),
                    edit_value("note", Cell::Null),
                    edit_value("payload", Cell::binary(&[0, 255, 16, 128])),
                    edit_value("price", Cell::number("12.5")),
                ],
            )
            .await
            .unwrap();
        assert_eq!(insert, 1);

        let QueryResult::Table { rows, .. } = driver
            .execute_query("SELECT * FROM products ORDER BY id", 0, 100)
            .await
            .unwrap()
        else {
            panic!("se esperaba una tabla");
        };
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0][0], Cell::number("1"));
        assert_eq!(rows[0][1], Cell::text(tricky));
        assert_eq!(rows[0][2], Cell::Null);
        assert_eq!(rows[0][3], Cell::binary(&[0, 255, 16, 128]));
        assert_eq!(rows[0][4], Cell::number("12.5"));

        let update = driver
            .update_row(
                "main",
                "products",
                vec![edit_value("id", Cell::number("1"))],
                vec![
                    edit_value("name", Cell::text("nuevo 'valor'")),
                    edit_value("note", Cell::text("")),
                    edit_value("payload", Cell::binary(&[1, 2, 3, 254])),
                    edit_value("price", Cell::number("99.95")),
                ],
            )
            .await
            .unwrap();
        assert_eq!(update, 1);

        let QueryResult::Table { rows, .. } = driver
            .execute_query("SELECT * FROM products WHERE id = 1", 0, 100)
            .await
            .unwrap()
        else {
            panic!("se esperaba una tabla");
        };
        assert_eq!(rows[0][1], Cell::text("nuevo 'valor'"));
        assert_eq!(rows[0][2], Cell::text(""));
        assert_eq!(rows[0][3], Cell::binary(&[1, 2, 3, 254]));
        assert_eq!(rows[0][4], Cell::number("99.95"));

        assert_eq!(
            driver
                .update_row(
                    "main",
                    "products",
                    vec![edit_value("id", Cell::number("999"))],
                    vec![edit_value("name", Cell::text("fantasma"))]
                )
                .await
                .unwrap(),
            0
        );
        assert!(driver
            .update_row(
                "main",
                "products",
                vec![edit_value("id", Cell::number("1"))],
                vec![edit_value("name", Cell::Null)]
            )
            .await
            .is_err());

        assert_eq!(
            driver
                .delete_row(
                    "main",
                    "products",
                    vec![edit_value("id", Cell::number("1"))]
                )
                .await
                .unwrap(),
            1
        );
        assert_eq!(typed_count(&driver, "products").await, 0);

        driver
            .insert_row(
                "main",
                "codes",
                vec![
                    edit_value("a", Cell::text("clave'1")),
                    edit_value("b", Cell::number("2")),
                    edit_value("label", Cell::Null),
                ],
            )
            .await
            .unwrap();
        driver
            .insert_row(
                "main",
                "codes",
                vec![
                    edit_value("a", Cell::text("clave'1")),
                    edit_value("b", Cell::number("3")),
                    edit_value("label", Cell::text("otra")),
                ],
            )
            .await
            .unwrap();
        let keys = vec![
            edit_value("a", Cell::text("clave'1")),
            edit_value("b", Cell::number("2")),
        ];
        assert_eq!(
            driver
                .update_row(
                    "main",
                    "codes",
                    keys.clone(),
                    vec![edit_value("label", Cell::text("actualizada"))]
                )
                .await
                .unwrap(),
            1
        );
        let QueryResult::Table { rows, .. } = driver
            .execute_query("SELECT a, b, label FROM codes ORDER BY b", 0, 100)
            .await
            .unwrap()
        else {
            panic!("se esperaba una tabla");
        };
        assert_eq!(rows[0][2], Cell::text("actualizada"));
        assert_eq!(rows[1][2], Cell::text("otra"));
        assert_eq!(driver.delete_row("main", "codes", keys).await.unwrap(), 1);
        assert_eq!(typed_count(&driver, "codes").await, 1);

        driver
            .insert_row(
                "main",
                "codes",
                vec![
                    edit_value("a", Cell::text("dup")),
                    edit_value("b", Cell::number("1")),
                ],
            )
            .await
            .unwrap();
        assert!(driver
            .insert_row(
                "main",
                "codes",
                vec![
                    edit_value("a", Cell::text("dup")),
                    edit_value("b", Cell::number("1")),
                ]
            )
            .await
            .is_err());
        assert_eq!(typed_count(&driver, "codes").await, 2);

        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    #[tokio::test]
    async fn metadatos_de_esquema_columnas_claves_indices_y_ddl() {
        let path = std::env::temp_dir().join(format!(
            "nautilusdb-metadata-{}.sqlite",
            uuid::Uuid::new_v4()
        ));
        std::fs::File::create(&path).unwrap();
        let driver = SqliteDriver::connect(&profile(&path)).await.unwrap();
        driver
            .run_script(
                "CREATE TABLE customers (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE); \
                 CREATE TABLE orders ( \
                   id INTEGER PRIMARY KEY, \
                   customer_id INTEGER NOT NULL REFERENCES customers(id), \
                   estado TEXT DEFAULT 'pendiente' \
                 ); \
                 CREATE INDEX idx_orders_estado ON orders (estado); \
                 CREATE VIEW order_summary AS SELECT id, estado FROM orders;",
            )
            .await
            .unwrap();

        let schemas = driver.list_schemas().await.unwrap();
        assert!(schemas.iter().any(|schema| schema == "main"), "{schemas:?}");
        let objects = driver.list_objects_in_schema("main").await.unwrap();
        assert!(objects
            .iter()
            .any(|object| object.name == "orders" && object.kind == "table"));
        assert!(objects
            .iter()
            .any(|object| object.name == "order_summary" && object.kind == "view"));

        let detail = driver.describe_object("main", "orders").await.unwrap();
        assert_eq!(detail.kind, "table");
        assert!(detail
            .columns
            .iter()
            .any(|column| column.name == "id" && column.primary_key));
        let customer = detail
            .columns
            .iter()
            .find(|column| column.name == "customer_id")
            .unwrap();
        assert_eq!(customer.references.as_deref(), Some("main.customers.id"));
        assert!(detail
            .foreign_keys
            .iter()
            .any(|fk| fk.referenced_table == "customers" && fk.columns == vec!["customer_id"]));
        assert!(detail
            .indexes
            .iter()
            .any(|index| index.name == "idx_orders_estado" && index.columns == vec!["estado"]));
        assert!(detail.ddl.to_uppercase().contains("CREATE TABLE"));
        let default = detail
            .columns
            .iter()
            .find(|column| column.name == "estado")
            .unwrap();
        assert_eq!(default.default_value.as_deref(), Some("'pendiente'"));

        let view = driver
            .describe_object("main", "order_summary")
            .await
            .unwrap();
        assert_eq!(view.kind, "view");
        assert!(view.ddl.to_uppercase().contains("CREATE VIEW"));
        assert!(!view.columns.is_empty());

        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    const CONSULTA_LARGA: &str = "WITH RECURSIVE cnt(x) AS ( \
        SELECT 1 UNION ALL SELECT x + 1 FROM cnt WHERE x < 100000000) \
        SELECT sum(x) FROM cnt";

    async fn driver_vacio() -> (SqliteDriver, PathBuf) {
        let path =
            std::env::temp_dir().join(format!("nautilusdb-cancel-{}.sqlite", uuid::Uuid::new_v4()));
        std::fs::File::create(&path).unwrap();
        let driver = SqliteDriver::connect(&profile(&path)).await.unwrap();
        (driver, path)
    }

    #[tokio::test]
    async fn cancelacion_interrumpe_la_consulta_y_deja_el_driver_disponible() {
        let (driver, path) = driver_vacio().await;
        let ctx = QueryContext::new("cancel-sqlite", Duration::from_secs(30));
        let token = ctx.token();
        let canceller = tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(100)).await;
            token.cancel();
        });
        let started = Instant::now();
        let error = match driver
            .execute_query_with(CONSULTA_LARGA, 0, 100, &ctx)
            .await
        {
            Ok(_) => panic!("se esperaba cancelación"),
            Err(error) => error,
        };
        canceller.await.unwrap();
        assert_eq!(error.code(), ErrorCode::Cancelled);
        assert!(started.elapsed() < Duration::from_secs(5));

        let result = driver
            .execute_query_with("SELECT 1 AS n", 0, 100, &QueryContext::unbounded())
            .await
            .unwrap();
        let QueryResult::Table { rows, .. } = result else {
            panic!("se esperaba una tabla");
        };
        assert_eq!(number_i64(&rows[0][0]), 1);

        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }

    #[tokio::test]
    async fn timeout_del_contexto_interrumpe_la_consulta_en_sqlite() {
        let (driver, path) = driver_vacio().await;
        let ctx = QueryContext::new("timeout-sqlite", Duration::from_secs(1));
        let error = match driver
            .execute_query_with(CONSULTA_LARGA, 0, 100, &ctx)
            .await
        {
            Ok(_) => panic!("se esperaba timeout"),
            Err(error) => error,
        };
        assert_eq!(error.code(), ErrorCode::Timeout);
        assert!(error.detail().contains("superó los 1 segundos"));

        let result = driver
            .execute_query_with("SELECT 2 AS n", 0, 100, &QueryContext::unbounded())
            .await
            .unwrap();
        let QueryResult::Table { rows, .. } = result else {
            panic!("se esperaba una tabla");
        };
        assert_eq!(number_i64(&rows[0][0]), 2);

        driver.disconnect().await;
        let _ = std::fs::remove_file(path);
    }
}
