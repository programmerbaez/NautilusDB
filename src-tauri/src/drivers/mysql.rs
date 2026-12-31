use std::time::Duration;

use async_trait::async_trait;
use futures_util::TryStreamExt;
use sqlx::{
    mysql::{MySqlConnectOptions, MySqlPool, MySqlPoolOptions, MySqlSslMode},
    Column, Either, Executor, Row,
};

use super::{DatabaseDriver, DbObject};
use crate::{
    error::{AppError, Result},
    profiles::{ConnectionProfile, SslMode},
    query::{paginated_sql, single_statement, Page, QueryResult},
};

pub struct MySqlDriver {
    pool: MySqlPool,
}

impl MySqlDriver {
    pub async fn connect(profile: &ConnectionProfile, password: Option<&str>) -> Result<Self> {
        let ssl = match profile.ssl_mode {
            SslMode::Disable => MySqlSslMode::Disabled,
            SslMode::Prefer => MySqlSslMode::Preferred,
            SslMode::Require => MySqlSslMode::Required,
            SslMode::VerifyFull => MySqlSslMode::VerifyIdentity,
        };
        let mut options = MySqlConnectOptions::new()
            .host(&profile.host)
            .port(profile.port)
            .username(&profile.user)
            .ssl_mode(ssl);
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
                            out.columns = row.columns().iter().map(|c| c.name().into()).collect();
                        }
                        if out.skip > 0 {
                            out.skip -= 1;
                            continue;
                        }
                        let mut values = Vec::with_capacity(row.len());
                        for i in 0..row.len() {
                            let bytes = row.try_get_unchecked::<Option<Vec<u8>>, _>(i)?;
                            values.push(bytes.map(|b| String::from_utf8_lossy(&b).into_owned()));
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

    async fn disconnect(&self) {
        self.pool.close().await;
    }
}
