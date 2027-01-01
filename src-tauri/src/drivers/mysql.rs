use std::time::Duration;

use async_trait::async_trait;
use futures_util::TryStreamExt;
use sqlx::{
    mysql::{MySqlConnectOptions, MySqlPool, MySqlPoolOptions, MySqlSslMode},
    Column, Either, Executor, Row, TypeInfo,
};

use super::{DatabaseDriver, DbObject};
use crate::{
    edit::{self, EditValue},
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine, SslMode},
    query::{
        iso_datetime, paginated_sql, single_statement, split_statements, Cell, CellKind,
        ColumnMeta, Page, QueryResult,
    },
    tls::TlsMaterial,
    transfer::{self, ImportFailure, TableColumn},
};

fn mysql_base_type(type_name: &str) -> &str {
    type_name.split_whitespace().next().unwrap_or("")
}

fn mysql_kind(type_name: &str) -> CellKind {
    let upper = type_name.to_ascii_uppercase();
    match mysql_base_type(&upper) {
        "BOOLEAN" => CellKind::Bool,
        "TINYINT" | "SMALLINT" | "MEDIUMINT" | "INT" | "INTEGER" | "BIGINT" | "DECIMAL"
        | "NUMERIC" | "FLOAT" | "DOUBLE" | "REAL" | "YEAR" => CellKind::Number,
        "JSON" => CellKind::Json,
        "DATE" | "DATETIME" | "TIMESTAMP" | "TIME" => CellKind::Date,
        "BLOB" | "TINYBLOB" | "MEDIUMBLOB" | "LONGBLOB" | "BINARY" | "VARBINARY" | "BIT"
        | "GEOMETRY" => CellKind::Binary,
        _ => CellKind::Text,
    }
}

fn mysql_column(name: &str, type_name: &str) -> ColumnMeta {
    ColumnMeta::new(name, type_name, mysql_kind(type_name))
}

/// El protocolo de texto de MySQL entrega los bytes crudos de cada columna en orden de columnas.
pub(crate) fn mysql_cell(type_name: &str, raw: Option<&[u8]>) -> Cell {
    let Some(bytes) = raw else {
        return Cell::Null;
    };
    let upper = type_name.to_ascii_uppercase();
    let base = mysql_base_type(&upper);
    match mysql_kind(&upper) {
        CellKind::Bool => match bytes {
            b"0" | b"false" | b"FALSE" => Cell::boolean(false),
            b"1" | b"true" | b"TRUE" => Cell::boolean(true),
            _ => Cell::text_or_binary(bytes),
        },
        CellKind::Number => match std::str::from_utf8(bytes) {
            Ok(text) => Cell::number(text),
            Err(_) => Cell::binary(bytes),
        },
        CellKind::Json => match std::str::from_utf8(bytes) {
            Ok(text) => Cell::json(text),
            Err(_) => Cell::binary(bytes),
        },
        CellKind::Date => match std::str::from_utf8(bytes) {
            Ok(text) => Cell::date(if base == "DATE" || base == "TIME" {
                text.to_string()
            } else {
                iso_datetime(text, false)
            }),
            Err(_) => Cell::binary(bytes),
        },
        CellKind::Binary => Cell::binary(bytes),
        CellKind::Text | CellKind::Null => Cell::text_or_binary(bytes),
    }
}

pub struct MySqlDriver {
    pool: MySqlPool,
}

impl MySqlDriver {
    pub async fn connect(
        profile: &ConnectionProfile,
        password: Option<&str>,
        tls_key_passphrase: Option<&str>,
    ) -> Result<Self> {
        let tls = TlsMaterial::load(profile, tls_key_passphrase)?;
        let ssl = match profile.ssl_mode {
            SslMode::Disable => MySqlSslMode::Disabled,
            SslMode::Prefer => MySqlSslMode::Preferred,
            SslMode::Require => MySqlSslMode::Required,
            SslMode::VerifyFull if tls.verify_hostname => MySqlSslMode::VerifyIdentity,
            SslMode::VerifyFull => MySqlSslMode::VerifyCa,
        };
        let mut options = MySqlConnectOptions::new()
            .host(&profile.host)
            .port(profile.port)
            .username(&profile.user)
            .ssl_mode(ssl);
        if let Some(ca) = tls.ca_pem {
            options = options.ssl_ca_from_pem(ca);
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
        let pool = MySqlPoolOptions::new()
            .max_connections(4)
            .acquire_timeout(Duration::from_secs(10))
            .connect_with(options)
            .await?;
        Ok(Self { pool })
    }

    async fn run_page(
        &self,
        sql: &str,
        page: usize,
        page_size: usize,
        server_page: bool,
        pageable: bool,
    ) -> Result<QueryResult> {
        let mut connection = self.pool.acquire().await?;
        // Al repetir para paginar, una transacción de solo lectura impide duplicar escrituras.
        if page > 0 {
            (&mut *connection)
                .execute(sqlx::raw_sql("START TRANSACTION READ ONLY"))
                .await?;
        }
        let mut out = if server_page {
            Page::server(page_size)
        } else {
            Page::new(page, page_size)
        };
        let outcome: std::result::Result<(), sqlx::Error> = async {
            let mut stream = (&mut *connection).fetch_many(sqlx::raw_sql(sql));
            while let Some(item) = stream.try_next().await? {
                match item {
                    Either::Left(done) => out.affected += done.rows_affected(),
                    Either::Right(row) => {
                        if out.columns.is_empty() {
                            out.columns = row
                                .columns()
                                .iter()
                                .map(|c| mysql_column(c.name(), c.type_info().name()))
                                .collect();
                        }
                        if out.skip > 0 {
                            out.skip -= 1;
                            continue;
                        }
                        let mut values = Vec::with_capacity(row.len());
                        for i in 0..row.len() {
                            let bytes = row.try_get_unchecked::<Option<Vec<u8>>, _>(i)?;
                            let type_name = out
                                .columns
                                .get(i)
                                .map(|c| c.type_name.as_str())
                                .unwrap_or("");
                            values.push(mysql_cell(type_name, bytes.as_deref()));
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
        (&mut *connection)
            .execute(sqlx::raw_sql("ROLLBACK"))
            .await?;
        outcome?;
        Ok(out.finish(pageable))
    }
}

fn mysql_bind<'q>(
    query: sqlx::query::Query<'q, sqlx::MySql, sqlx::mysql::MySqlArguments>,
    cell: &Cell,
) -> sqlx::query::Query<'q, sqlx::MySql, sqlx::mysql::MySqlArguments> {
    match cell {
        Cell::Null => query.bind(Option::<String>::None),
        Cell::Binary { .. } => query.bind(edit::bind_bytes(cell)),
        _ => query.bind(edit::bind_text(cell)),
    }
}

#[async_trait]
impl DatabaseDriver for MySqlDriver {
    async fn ping(&self) -> Result<()> {
        sqlx::query("SELECT 1").execute(&self.pool).await?;
        Ok(())
    }

    async fn list_objects(&self) -> Result<Vec<DbObject>> {
        let rows = sqlx::query(
            "SELECT CAST(table_schema AS CHAR), CAST(table_name AS CHAR), \
             CAST(table_type AS CHAR) FROM information_schema.tables \
             WHERE table_schema = DATABASE() OR (DATABASE() IS NULL AND table_schema \
             NOT IN ('mysql', 'information_schema', 'performance_schema', 'sys')) \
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

    async fn list_databases(&self) -> Result<Vec<String>> {
        let rows = sqlx::query(
            "SELECT CAST(schema_name AS CHAR) FROM information_schema.schemata \
             WHERE schema_name NOT IN ('mysql', 'information_schema', 'performance_schema', 'sys') \
             ORDER BY 1",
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
        let pageable = single_statement(query);
        if page > 0 && !pageable {
            return Err(AppError::Invalid("Solo se pagina una sentencia.".into()));
        }
        if page == 0 {
            let statements = split_statements(query);
            if statements.len() > 1 {
                let mut results = Vec::with_capacity(statements.len());
                for statement in statements {
                    results.push(self.execute_query(statement, 0, page_size).await?);
                }
                return Ok(QueryResult::Multi { results });
            }
        }
        if let Some(sql) = paginated_sql(query, page, page_size) {
            match self.run_page(&sql, page, page_size, true, pageable).await {
                Ok(result) => return Ok(result),
                // MariaDB/MySQL rechaza columnas duplicadas en tablas derivadas; se reintenta clásico.
                Err(AppError::Database(sqlx::Error::Database(_))) => {}
                Err(error) => return Err(error),
            }
        }
        self.run_page(query, page, page_size, false, pageable).await
    }

    async fn default_query(&self, schema: &str, name: &str) -> Result<String> {
        let quote = |v: &str| format!("`{}`", v.replace('`', "``"));
        Ok(format!("SELECT * FROM {}.{}", quote(schema), quote(name)))
    }

    async fn run_script(&self, script: &str) -> Result<u64> {
        let mut connection = self.pool.acquire().await?;
        let outcome = (&mut *connection).execute(sqlx::raw_sql(script)).await;
        (&mut *connection)
            .execute(sqlx::raw_sql("ROLLBACK"))
            .await?;
        Ok(outcome?.rows_affected())
    }

    fn engine(&self) -> Engine {
        Engine::Mariadb
    }

    async fn describe_table(&self, schema: &str, name: &str) -> Result<Vec<TableColumn>> {
        let rows = sqlx::query(
            "SELECT CAST(column_name AS CHAR), CAST(column_type AS CHAR), \
             CAST(is_nullable AS CHAR), CAST(column_default AS CHAR), \
             CAST(column_key AS CHAR), CAST(extra AS CHAR) \
             FROM information_schema.columns \
             WHERE table_schema = COALESCE(NULLIF(?, ''), DATABASE()) AND table_name = ? \
             ORDER BY ordinal_position",
        )
        .bind(schema)
        .bind(name)
        .fetch_all(&self.pool)
        .await?;
        rows.iter()
            .map(|row| {
                let name: String = row.try_get(0)?;
                let type_name: String = row.try_get(1)?;
                let nullable: String = row.try_get(2)?;
                let default_value: Option<String> = row.try_get(3)?;
                let column_key: String = row.try_get(4)?;
                let extra: String = row.try_get(5)?;
                let primary_key = column_key.eq_ignore_ascii_case("PRI");
                let identity = primary_key && extra.to_ascii_lowercase().contains("auto_increment");
                Ok(TableColumn {
                    kind: mysql_kind(&type_name),
                    name,
                    type_name,
                    nullable: nullable.eq_ignore_ascii_case("YES") && !primary_key,
                    default_value,
                    primary_key,
                    identity,
                })
            })
            .collect()
    }

    async fn table_kind(&self, schema: &str, name: &str) -> Result<Option<String>> {
        let row = sqlx::query(
            "SELECT CAST(table_type AS CHAR) FROM information_schema.tables \
             WHERE table_schema = COALESCE(NULLIF(?, ''), DATABASE()) AND table_name = ?",
        )
        .bind(schema)
        .bind(name)
        .fetch_optional(&self.pool)
        .await?;
        match row {
            Some(row) => {
                let kind: String = row.try_get(0)?;
                Ok(Some(if kind.eq_ignore_ascii_case("VIEW") {
                    "view".into()
                } else {
                    "table".into()
                }))
            }
            None => Ok(None),
        }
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
        let mut query = sqlx::query(&sql);
        for item in changes.iter().chain(keys.iter()) {
            query = mysql_bind(query, &item.cell);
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
        let mut query = sqlx::query(&sql);
        for item in &values {
            query = mysql_bind(query, &item.cell);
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
        let mut query = sqlx::query(&sql);
        for item in &keys {
            query = mysql_bind(query, &item.cell);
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
        let table_ref = transfer::sql_table_ref(schema, name, transfer::Dialect::Mysql);
        let row = sqlx::query(&format!("SHOW CREATE TABLE {table_ref}"))
            .fetch_optional(&self.pool)
            .await?;
        let row = row.ok_or_else(|| {
            AppError::Invalid(format!("No se encontró la definición de \"{name}\"."))
        })?;
        let raw: Vec<u8> = row.try_get_unchecked(1)?;
        Ok(String::from_utf8_lossy(&raw).into_owned())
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
            if let Err(error) = (&mut *tx).execute(sqlx::raw_sql(statement)).await {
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
    use super::{mysql_cell, mysql_column};
    use crate::query::{Cell, CellKind};

    #[test]
    fn mapea_tipos_mysql_conservando_valores() {
        assert_eq!(mysql_cell("BOOLEAN", Some(b"1")), Cell::boolean(true));
        assert_eq!(mysql_cell("BOOLEAN", Some(b"0")), Cell::boolean(false));
        assert_eq!(
            mysql_cell("BIGINT UNSIGNED", Some(b"18446744073709551615")),
            Cell::number("18446744073709551615")
        );
        assert_eq!(
            mysql_cell("DECIMAL", Some(b"90071992547409931234567890.123456789")),
            Cell::number("90071992547409931234567890.123456789")
        );
        assert_eq!(
            mysql_cell("DATETIME", Some(b"2026-12-30 12:34:56.123456")),
            Cell::date("2026-12-30T12:34:56.123456")
        );
        assert_eq!(
            mysql_cell("JSON", Some(br#"{"n":9007199254740993}"#)),
            Cell::json(r#"{"n":9007199254740993}"#)
        );
        assert_eq!(mysql_cell("VARCHAR", Some(b"hola")), Cell::text("hola"));
        assert_eq!(mysql_cell("VARCHAR", None), Cell::Null);
        assert_eq!(mysql_column("activo", "BOOLEAN").kind, CellKind::Bool);
        assert_eq!(mysql_column("datos", "LONGBLOB").kind, CellKind::Binary);
        assert_eq!(mysql_column("precio", "DECIMAL").kind, CellKind::Number);
    }

    #[test]
    fn blob_no_utf8_y_texto_invalido_se_conservan_como_binario() {
        let bytes = [0xff, 0x00, 0xfe];
        let blob = mysql_cell("BLOB", Some(&bytes));
        assert_eq!(blob, Cell::binary(&bytes));
        assert_eq!(
            serde_json::to_value(&blob).unwrap(),
            serde_json::json!({ "kind": "binary", "base64": "/wD+", "length": 3 })
        );
        assert_eq!(mysql_cell("TEXT", Some(&bytes)), Cell::binary(&bytes));
        assert_eq!(mysql_cell("VARBINARY", Some(&bytes)), Cell::binary(&bytes));
    }
}
