use std::time::Duration;

use async_trait::async_trait;
use futures_util::TryStreamExt;
use sqlx::{
    postgres::{PgConnectOptions, PgPool, PgPoolOptions, PgSslMode},
    Column, Either, Executor, Row, TypeInfo,
};

use super::{
    DatabaseDriver, DbObject, ObjectColumn, ObjectDetail, ObjectForeignKey, ObjectIndex,
    QueryContext,
};
use crate::{
    edit::{self, EditValue},
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine, SslMode},
    query::{
        hex_decode, iso_datetime, paginated_sql_with, single_statement_with, split_statements_with,
        Cell, CellKind, ColumnMeta, Page, QueryResult, SqlDialect,
    },
    tls::TlsMaterial,
    transfer::{self, ImportFailure, TableColumn},
};

fn pg_kind(type_name: &str) -> CellKind {
    match type_name.to_ascii_lowercase().as_str() {
        "bool" => CellKind::Bool,
        "int2" | "int4" | "int8" | "float4" | "float8" | "numeric" | "oid" => CellKind::Number,
        "json" | "jsonb" => CellKind::Json,
        "date" | "time" | "timetz" | "timestamp" | "timestamptz" => CellKind::Date,
        "bytea" => CellKind::Binary,
        _ => CellKind::Text,
    }
}

fn pg_column(name: &str, type_name: &str) -> ColumnMeta {
    ColumnMeta::new(name, type_name, pg_kind(type_name))
}

/// El protocolo de texto de PostgreSQL conserva números y JSON exactos; `bytea` llega como `\x…`.
pub(crate) fn pg_cell(type_name: &str, raw: Option<&str>) -> Cell {
    let Some(raw) = raw else {
        return Cell::Null;
    };
    let normalized = type_name.to_ascii_lowercase();
    match pg_kind(&normalized) {
        CellKind::Bool => match raw {
            "t" | "true" | "1" => Cell::boolean(true),
            "f" | "false" | "0" => Cell::boolean(false),
            _ => Cell::text(raw),
        },
        CellKind::Number => Cell::number(raw),
        CellKind::Json => Cell::json(raw),
        CellKind::Date => Cell::date(match normalized.as_str() {
            "timestamp" => iso_datetime(raw, false),
            "timestamptz" => iso_datetime(raw, true),
            _ => raw.to_string(),
        }),
        CellKind::Binary => match raw
            .strip_prefix("\\x")
            .or_else(|| raw.strip_prefix("0x"))
            .and_then(hex_decode)
        {
            Some(bytes) => Cell::binary(&bytes),
            None => Cell::text(raw),
        },
        CellKind::Text | CellKind::Null => Cell::text(raw),
    }
}

pub struct PostgresDriver {
    pool: PgPool,
}

impl PostgresDriver {
    pub async fn connect(
        profile: &ConnectionProfile,
        password: Option<&str>,
        tls_key_passphrase: Option<&str>,
    ) -> Result<Self> {
        let tls = TlsMaterial::load(profile, tls_key_passphrase)?;
        let ssl = match profile.ssl_mode {
            SslMode::Disable => PgSslMode::Disable,
            SslMode::Prefer => PgSslMode::Prefer,
            SslMode::Require => PgSslMode::Require,
            SslMode::VerifyFull if tls.verify_hostname => PgSslMode::VerifyFull,
            SslMode::VerifyFull => PgSslMode::VerifyCa,
        };
        let mut options = PgConnectOptions::new()
            .host(&profile.host)
            .port(profile.port)
            .username(&profile.user)
            .ssl_mode(ssl)
            .application_name("NautilusDB");
        if let Some(ca) = tls.ca_pem {
            options = options.ssl_root_cert_from_pem(ca);
        }
        if let Some(cert) = tls.client_cert_pem {
            options = options.ssl_client_cert_from_pem(cert);
        }
        if let Some(key) = tls.client_key_pem {
            options = options.ssl_client_key_from_pem(key);
        }
        if !profile.database.is_empty() {
            options = options.database(&profile.database);
        }
        if let Some(password) = password {
            options = options.password(password);
        }
        let pool = PgPoolOptions::new()
            .max_connections(4)
            .acquire_timeout(Duration::from_secs(10))
            .connect_with(options)
            .await?;
        Ok(Self { pool })
    }

    async fn cancel_backend(&self, pid: i32) {
        let acquired = tokio::time::timeout(Duration::from_secs(3), self.pool.acquire()).await;
        if let Ok(Ok(mut connection)) = acquired {
            let _ = sqlx::query("SELECT pg_cancel_backend($1)")
                .bind(pid)
                .execute(&mut *connection)
                .await;
        }
    }

    async fn execute_query_ctx(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
        ctx: &QueryContext,
    ) -> Result<QueryResult> {
        ctx.check()?;
        let pageable = single_statement_with(query, SqlDialect::Postgresql);
        if page > 0 && !pageable {
            return Err(AppError::Invalid("Solo se pagina una sentencia.".into()));
        }
        if page == 0 {
            let statements = split_statements_with(query, SqlDialect::Postgresql);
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
        if let Some(sql) = paginated_sql_with(query, page, page_size, SqlDialect::Postgresql) {
            match self
                .run_page(&sql, page, page_size, true, pageable, ctx)
                .await
            {
                Ok(result) => return Ok(result),
                Err(error) => {
                    ctx.check()?;
                    // Si la subconsulta no es válida en el motor, se conserva el recorrido clásico.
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
        ctx.check()?;
        let pid: i32 = tokio::select! {
            biased;
            _ = ctx.cancelled() => return Err(ctx.error()),
            result = sqlx::query_scalar("SELECT pg_backend_pid()").fetch_one(&mut *connection) => result?,
        };
        // Al repetir para paginar, una transacción de solo lectura impide duplicar escrituras.
        if page > 0 {
            (&mut *connection)
                .execute(sqlx::raw_sql("BEGIN READ ONLY"))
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
                    let mut stream =
                        (&mut *connection).fetch_many(sqlx::raw_sql(sqlx::AssertSqlSafe(sql)));
                    while let Some(item) = stream.try_next().await? {
                        match item {
                            Either::Left(done) => {
                                if out.columns.is_empty() {
                                    out.affected += done.rows_affected();
                                }
                            }
                            Either::Right(row) => {
                                if out.columns.is_empty() {
                                    out.columns = row
                                        .columns()
                                        .iter()
                                        .map(|c| pg_column(c.name(), c.type_info().name()))
                                        .collect();
                                }
                                if out.skip > 0 {
                                    out.skip -= 1;
                                    continue;
                                }
                                let mut values = Vec::with_capacity(row.len());
                                for i in 0..row.len() {
                                    let raw = row.try_get_unchecked::<Option<String>, _>(i)?;
                                    let type_name = out
                                        .columns
                                        .get(i)
                                        .map(|c| c.type_name.as_str())
                                        .unwrap_or("");
                                    values.push(pg_cell(type_name, raw.as_deref()));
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
                    self.cancel_backend(pid).await;
                    let _ = tokio::time::timeout(Duration::from_secs(3), &mut run).await;
                    Err(error)
                }
                result = &mut run => result,
            }
        };
        let rollback = (&mut *connection).execute(sqlx::raw_sql("ROLLBACK")).await;
        if let Err(error) = rollback {
            if !ctx.is_cancelled() {
                return Err(error.into());
            }
        }
        outcome?;
        Ok(out.finish(pageable))
    }
}

#[async_trait]
impl DatabaseDriver for PostgresDriver {
    async fn ping(&self) -> Result<()> {
        sqlx::query("SELECT 1").execute(&self.pool).await?;
        Ok(())
    }

    async fn list_objects(&self) -> Result<Vec<DbObject>> {
        let rows = sqlx::query(
            "SELECT table_schema::text, table_name::text, table_type::text \
             FROM information_schema.tables \
             WHERE table_schema NOT IN ('pg_catalog', 'information_schema') \
             ORDER BY 1, 2",
        )
        .fetch_all(&self.pool)
        .await?;

        rows.iter()
            .map(|row| {
                let kind: String = row.try_get(2)?;
                Ok(DbObject {
                    schema: row.try_get(0)?,
                    name: row.try_get(1)?,
                    kind: if kind == "VIEW" { "view" } else { "table" }.into(),
                })
            })
            .collect()
    }

    async fn list_schemas(&self) -> Result<Vec<String>> {
        let rows = sqlx::query(
            "SELECT nspname::text FROM pg_namespace \
             WHERE nspname NOT LIKE 'pg_%' AND nspname <> 'information_schema' ORDER BY 1",
        )
        .fetch_all(&self.pool)
        .await?;
        rows.iter().map(|row| Ok(row.try_get(0)?)).collect()
    }

    async fn list_objects_in_schema(&self, schema: &str) -> Result<Vec<DbObject>> {
        let rows = sqlx::query(
            "SELECT table_schema::text, table_name::text, table_type::text \
             FROM information_schema.tables WHERE table_schema = $1 ORDER BY 1, 2",
        )
        .bind(schema)
        .fetch_all(&self.pool)
        .await?;
        rows.iter()
            .map(|row| {
                let kind: String = row.try_get(2)?;
                Ok(DbObject {
                    schema: row.try_get(0)?,
                    name: row.try_get(1)?,
                    kind: if kind == "VIEW" { "view" } else { "table" }.into(),
                })
            })
            .collect()
    }

    async fn list_databases(&self) -> Result<Vec<String>> {
        let rows = sqlx::query(
            "SELECT datname::text FROM pg_database \
             WHERE datistemplate = false AND datallowconn \
             AND has_database_privilege(datname, 'CONNECT') ORDER BY 1",
        )
        .fetch_all(&self.pool)
        .await?;
        rows.iter().map(|row| Ok(row.try_get(0)?)).collect()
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

    async fn default_query(&self, schema: &str, name: &str) -> Result<String> {
        let quote = |v: &str| format!("\"{}\"", v.replace('"', "\"\""));
        Ok(format!("SELECT * FROM {}.{}", quote(schema), quote(name)))
    }

    async fn run_script(&self, script: &str) -> Result<u64> {
        let mut connection = self.pool.acquire().await?;
        let outcome = (&mut *connection)
            .execute(sqlx::raw_sql(sqlx::AssertSqlSafe(script)))
            .await;
        (&mut *connection)
            .execute(sqlx::raw_sql("ROLLBACK"))
            .await?;
        Ok(outcome?.rows_affected())
    }

    fn engine(&self) -> Engine {
        Engine::Postgresql
    }

    async fn describe_table(&self, schema: &str, name: &str) -> Result<Vec<TableColumn>> {
        let rows = sqlx::query(
            "SELECT a.attname::text, format_type(a.atttypid, a.atttypmod)::text, \
             t.typname::text, NOT a.attnotnull, pg_get_expr(d.adbin, d.adrelid)::text, \
             EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indisprimary \
                     AND a.attnum = ANY(i.indkey)), \
             (a.attidentity <> '' OR COALESCE(pg_get_expr(d.adbin, d.adrelid), '') LIKE 'nextval(%') \
             FROM pg_attribute a \
             JOIN pg_class c ON c.oid = a.attrelid \
             JOIN pg_namespace n ON n.oid = c.relnamespace \
             JOIN pg_type t ON t.oid = a.atttypid \
             LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum \
             WHERE n.nspname = $1 AND c.relname = $2 AND a.attnum > 0 AND NOT a.attisdropped \
             ORDER BY a.attnum",
        )
        .bind(schema)
        .bind(name)
        .fetch_all(&self.pool)
        .await?;
        rows.iter()
            .map(|row| {
                let name: String = row.try_get(0)?;
                let type_name: String = row.try_get(1)?;
                let typname: String = row.try_get(2)?;
                let nullable: bool = row.try_get(3)?;
                let default_value: Option<String> = row.try_get(4)?;
                let primary_key: bool = row.try_get(5)?;
                let identity: bool = row.try_get(6)?;
                Ok(TableColumn {
                    name,
                    kind: pg_kind(&typname),
                    type_name,
                    nullable: nullable && !primary_key,
                    default_value,
                    primary_key,
                    identity,
                })
            })
            .collect()
    }

    async fn table_kind(&self, schema: &str, name: &str) -> Result<Option<String>> {
        let row = sqlx::query(
            "SELECT CASE WHEN c.relkind IN ('v', 'm') THEN 'view' ELSE 'table' END::text \
             FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace \
             WHERE n.nspname = $1 AND c.relname = $2 \
             AND c.relkind IN ('r', 'p', 'v', 'm', 'f')",
        )
        .bind(schema)
        .bind(name)
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(row) => Ok(Some(row.try_get(0)?)),
            None => Ok(None),
        }
    }

    async fn describe_object(&self, schema: &str, name: &str) -> Result<ObjectDetail> {
        let kind = self
            .table_kind(schema, name)
            .await?
            .ok_or_else(|| AppError::Invalid(format!("No se encontró el objeto \"{name}\".")))?;
        let columns = self.describe_table(schema, name).await?;

        let fk_rows = sqlx::query(
            "SELECT con.conname::text, src.attname::text, fn.nspname::text, \
             fc.relname::text, dst.attname::text \
             FROM pg_constraint con \
             JOIN pg_class c ON c.oid = con.conrelid \
             JOIN pg_namespace n ON n.oid = c.relnamespace \
             JOIN pg_class fc ON fc.oid = con.confrelid \
             JOIN pg_namespace fn ON fn.oid = fc.relnamespace \
             JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS s(src_num, ord) ON true \
             JOIN LATERAL unnest(con.confkey) WITH ORDINALITY AS d(dst_num, ord) ON d.ord = s.ord \
             JOIN pg_attribute src ON src.attrelid = con.conrelid AND src.attnum = s.src_num \
             JOIN pg_attribute dst ON dst.attrelid = con.confrelid AND dst.attnum = d.dst_num \
             WHERE con.contype = 'f' AND n.nspname = $1 AND c.relname = $2 \
             ORDER BY con.conname, s.ord",
        )
        .bind(schema)
        .bind(name)
        .fetch_all(&self.pool)
        .await?;
        let mut foreign_keys: Vec<ObjectForeignKey> = Vec::new();
        let mut references = std::collections::HashMap::new();
        for row in &fk_rows {
            let constraint: String = row.try_get(0)?;
            let column: String = row.try_get(1)?;
            let ref_schema: String = row.try_get(2)?;
            let ref_table: String = row.try_get(3)?;
            let ref_column: String = row.try_get(4)?;
            references.insert(
                column.clone(),
                format!("{ref_schema}.{ref_table}.{ref_column}"),
            );
            match foreign_keys.last_mut() {
                Some(fk) if fk.name == constraint => {
                    fk.columns.push(column);
                    fk.referenced_columns.push(ref_column);
                }
                _ => foreign_keys.push(ObjectForeignKey {
                    name: constraint,
                    columns: vec![column],
                    referenced_schema: ref_schema,
                    referenced_table: ref_table,
                    referenced_columns: vec![ref_column],
                }),
            }
        }

        let index_rows = sqlx::query(
            "SELECT ic.relname::text, i.indisunique, i.indisprimary, \
             pg_get_indexdef(i.indexrelid)::text, \
             pg_get_indexdef(i.indexrelid, k, true)::text \
             FROM pg_index i \
             JOIN pg_class c ON c.oid = i.indrelid \
             JOIN pg_namespace n ON n.oid = c.relnamespace \
             JOIN pg_class ic ON ic.oid = i.indexrelid \
             CROSS JOIN LATERAL generate_series(1, GREATEST(i.indnatts::int, 0)) AS k \
             WHERE n.nspname = $1 AND c.relname = $2 \
             ORDER BY i.indisprimary DESC, ic.relname, k",
        )
        .bind(schema)
        .bind(name)
        .fetch_all(&self.pool)
        .await?;
        let mut indexes: Vec<ObjectIndex> = Vec::new();
        for row in &index_rows {
            let index_name: String = row.try_get(0)?;
            let unique: bool = row.try_get(1)?;
            let primary: bool = row.try_get(2)?;
            let definition: String = row.try_get(3)?;
            let column: String = row.try_get(4)?;
            match indexes.last_mut() {
                Some(index) if index.name == index_name => index.columns.push(column),
                _ => indexes.push(ObjectIndex {
                    name: index_name,
                    columns: vec![column],
                    unique,
                    primary,
                    definition: Some(definition),
                }),
            }
        }

        let mut object_columns: Vec<ObjectColumn> =
            columns.iter().map(ObjectColumn::from).collect();
        for column in &mut object_columns {
            column.references = references.get(&column.name).cloned();
        }
        let ddl = self.table_ddl(schema, name).await?;
        Ok(ObjectDetail {
            schema: schema.to_string(),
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
            query = query.bind(edit::bind_text(&item.cell));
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
            query = query.bind(edit::bind_text(&item.cell));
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
            query = query.bind(edit::bind_text(&item.cell));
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
        let kind_row = sqlx::query(
            "SELECT c.relkind::text FROM pg_class c \
             JOIN pg_namespace n ON n.oid = c.relnamespace \
             WHERE n.nspname = $1 AND c.relname = $2",
        )
        .bind(schema)
        .bind(name)
        .fetch_optional(&self.pool)
        .await?;
        let kind: String = match kind_row {
            Some(row) => row.try_get(0)?,
            None => {
                return Err(AppError::Invalid(format!(
                    "No se encontró la tabla \"{name}\"."
                )))
            }
        };
        let table_ref = transfer::sql_table_ref(schema, name, transfer::Dialect::Postgres);
        if kind == "v" || kind == "m" {
            let row = sqlx::query(
                "SELECT pg_get_viewdef(c.oid, true)::text FROM pg_class c \
                 JOIN pg_namespace n ON n.oid = c.relnamespace \
                 WHERE n.nspname = $1 AND c.relname = $2",
            )
            .bind(schema)
            .bind(name)
            .fetch_optional(&self.pool)
            .await?
            .ok_or_else(|| {
                AppError::Invalid(format!("No se encontró la definición de \"{name}\"."))
            })?;
            let definition: String = row.try_get(0)?;
            let keyword = if kind == "m" {
                "MATERIALIZED VIEW"
            } else {
                "VIEW"
            };
            return Ok(format!(
                "CREATE {keyword} {table_ref} AS\n{}",
                definition.trim().trim_end_matches(';')
            ));
        }

        let rows = sqlx::query(
            "SELECT a.attname::text, format_type(a.atttypid, a.atttypmod)::text, \
             pg_get_expr(d.adbin, d.adrelid)::text, NOT a.attnotnull \
             FROM pg_attribute a \
             JOIN pg_class c ON c.oid = a.attrelid \
             JOIN pg_namespace n ON n.oid = c.relnamespace \
             LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum \
             WHERE n.nspname = $1 AND c.relname = $2 AND a.attnum > 0 AND NOT a.attisdropped \
             ORDER BY a.attnum",
        )
        .bind(schema)
        .bind(name)
        .fetch_all(&self.pool)
        .await?;
        if rows.is_empty() {
            return Err(AppError::Invalid(format!(
                "No se encontró la definición de \"{name}\"."
            )));
        }
        let mut parts = Vec::with_capacity(rows.len() + 1);
        for row in &rows {
            let column: String = row.try_get(0)?;
            let type_name: String = row.try_get(1)?;
            let default_value: Option<String> = row.try_get(2)?;
            let nullable: bool = row.try_get(3)?;
            let mut line = format!(
                "  {} {}",
                transfer::quote_identifier(&column, transfer::Dialect::Postgres),
                type_name
            );
            if let Some(default) = default_value {
                line.push_str(&format!(" DEFAULT {default}"));
            }
            if !nullable {
                line.push_str(" NOT NULL");
            }
            parts.push(line);
        }
        let pk_rows = sqlx::query(
            "SELECT a.attname::text FROM pg_index i \
             JOIN pg_class c ON c.oid = i.indrelid \
             JOIN pg_namespace n ON n.oid = c.relnamespace \
             JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey) \
             WHERE n.nspname = $1 AND c.relname = $2 AND i.indisprimary \
             ORDER BY array_position(i.indkey, a.attnum)",
        )
        .bind(schema)
        .bind(name)
        .fetch_all(&self.pool)
        .await?;
        if !pk_rows.is_empty() {
            let keys = pk_rows
                .iter()
                .map(|row| {
                    let column: String = row.try_get(0)?;
                    Ok(transfer::quote_identifier(
                        &column,
                        transfer::Dialect::Postgres,
                    ))
                })
                .collect::<Result<Vec<_>>>()?;
            parts.push(format!("  PRIMARY KEY ({})", keys.join(", ")));
        }
        Ok(format!(
            "CREATE TABLE {table_ref} (\n{}\n)",
            parts.join(",\n")
        ))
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
    use super::{pg_cell, pg_column};
    use crate::query::{Cell, CellKind};

    #[test]
    fn mapea_tipos_postgres_conservando_valores() {
        assert_eq!(
            pg_cell("int8", Some("-9223372036854775808")),
            Cell::number("-9223372036854775808")
        );
        assert_eq!(
            pg_cell("numeric", Some("90071992547409931234567890.123456789")),
            Cell::number("90071992547409931234567890.123456789")
        );
        assert_eq!(pg_cell("bool", Some("t")), Cell::boolean(true));
        assert_eq!(pg_cell("bool", Some("f")), Cell::boolean(false));
        assert_eq!(
            pg_cell("jsonb", Some(r#"{"n":9007199254740993}"#)),
            Cell::json(r#"{"n":9007199254740993}"#)
        );
        assert_eq!(
            pg_cell("date", Some("2026-12-30")),
            Cell::date("2026-12-30")
        );
        assert_eq!(
            pg_cell("timestamptz", Some("2026-12-30 12:34:56.5+00")),
            Cell::date("2026-12-30T12:34:56.5+00:00")
        );
        assert_eq!(pg_cell("text", None), Cell::Null);
        assert_eq!(pg_cell("text", Some("hola")), Cell::text("hola"));
        assert_eq!(pg_column("flag", "bool").kind, CellKind::Bool);
        assert_eq!(pg_column("data", "bytea").kind, CellKind::Binary);
    }

    #[test]
    fn mapea_tipos_postgres_en_mayusculas() {
        assert_eq!(pg_column("id", "INT4").kind, CellKind::Number);
        assert_eq!(pg_cell("INT4", Some("1")), Cell::number("1"));
        assert_eq!(pg_cell("NUMERIC", Some("12.50")), Cell::number("12.50"));
        assert_eq!(pg_cell("BOOL", Some("t")), Cell::boolean(true));
        assert_eq!(
            pg_cell("JSONB", Some(r#"{"a":1}"#)),
            Cell::json(r#"{"a":1}"#)
        );
        assert_eq!(
            pg_cell("TIMESTAMPTZ", Some("2026-12-30 12:34:56.5+00")),
            Cell::date("2026-12-30T12:34:56.5+00:00")
        );
        assert_eq!(
            pg_cell("BYTEA", Some(r"\x00ff")),
            Cell::binary(&[0x00, 0xff])
        );
    }

    #[test]
    fn bytea_no_utf8_se_decodifica_a_binario_sin_perdida() {
        let cell = pg_cell("bytea", Some(r"\xff00fe"));
        assert_eq!(cell, Cell::binary(&[0xff, 0x00, 0xfe]));
        assert_eq!(
            serde_json::to_value(&cell).unwrap(),
            serde_json::json!({ "kind": "binary", "base64": "/wD+", "length": 3 })
        );
    }
}
