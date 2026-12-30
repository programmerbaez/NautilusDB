use async_trait::async_trait;
use futures_util::TryStreamExt;
use sqlx::{
    sqlite::{SqliteConnectOptions, SqlitePool, SqlitePoolOptions},
    Column, Either, Executor, Row,
};

use super::{DatabaseDriver, DbObject};
use crate::{
    error::{AppError, Result},
    profiles::ConnectionProfile,
    query::{single_statement, Page, QueryResult},
};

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

    async fn execute_query(&self, query: &str, page: usize) -> Result<QueryResult> {
        let pageable = single_statement(query);
        if page > 0 && !pageable {
            return Err(AppError::Invalid("Solo se pagina una sentencia.".into()));
        }
        let mut connection = self.pool.acquire().await?;
        // Al repetir para paginar se bloquean las escrituras.
        if page > 0 {
            (&mut *connection)
                .execute(sqlx::raw_sql("PRAGMA query_only = ON"))
                .await?;
        }
        let mut out = Page::new(page);
        let outcome: std::result::Result<(), sqlx::Error> = async {
            let mut stream = (&mut *connection).fetch_many(sqlx::raw_sql(query));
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
            .execute(sqlx::raw_sql("PRAGMA query_only = OFF"))
            .await?;
        outcome?;
        Ok(out.finish(pageable))
    }

    async fn default_query(&self, _schema: &str, name: &str) -> Result<String> {
        Ok(format!("SELECT * FROM \"{}\"", name.replace('"', "\"\"")))
    }

    async fn run_script(&self, script: &str) -> Result<u64> {
        let mut connection = self.pool.acquire().await?;
        let outcome = (&mut *connection).execute(sqlx::raw_sql(script)).await;
        // Si el script dejó una transacción abierta se descarta; sin ella, falla sin efectos.
        let _ = (&mut *connection).execute(sqlx::raw_sql("ROLLBACK")).await;
        Ok(outcome?.rows_affected())
    }

    async fn disconnect(&self) {
        self.pool.close().await;
    }
}
