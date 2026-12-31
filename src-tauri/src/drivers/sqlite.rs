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
    query::{paginated_sql, single_statement, Page, QueryResult},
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

    async fn run_page(
        &self,
        sql: &str,
        page: usize,
        page_size: usize,
        server_page: bool,
        pageable: bool,
    ) -> Result<QueryResult> {
        let mut connection = self.pool.acquire().await?;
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
            .execute(sqlx::raw_sql("PRAGMA query_only = OFF"))
            .await?;
        outcome?;
        Ok(out.finish(pageable))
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
                Err(AppError::Database(sqlx::Error::Database(_))) => {}
                Err(error) => return Err(error),
            }
        }
        self.run_page(query, page, page_size, false, pageable).await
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

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    use super::{DatabaseDriver, SqliteDriver};
    use crate::{profiles::ConnectionProfile, query::QueryResult};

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
            ssh: None,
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
        let ids = rows
            .into_iter()
            .map(|row| row[0].as_deref().unwrap().parse::<i64>().unwrap())
            .collect();
        (ids, Some(has_more))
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
            assert_eq!(columns, vec!["id", "sep"]);
            assert!(rows.iter().all(|row| row[1].as_deref() == Some(";")));
            ids.extend(
                rows.iter()
                    .map(|row| row[0].as_deref().unwrap().parse::<i64>().unwrap()),
            );
            assert_eq!(has_more, page < 2);
        }
        assert_eq!(ids, (1..=250).collect::<Vec<_>>());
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
}
