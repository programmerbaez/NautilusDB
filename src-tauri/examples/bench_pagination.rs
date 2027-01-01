//! Benchmark reproducible de paginación con 1 000 000 de filas.
//!
//! Compara el recorrido clásico (recibir y descartar `page * page_size` filas en
//! cliente) con la paginación nueva (SELECT envuelto con LIMIT/OFFSET en servidor)
//! usando los drivers de producción.
//!
//! Uso:
//!   cargo run --manifest-path src-tauri/Cargo.toml --example bench_pagination -- sqlite
//!   cargo run --manifest-path src-tauri/Cargo.toml --release --example bench_pagination -- postgres
//!   cargo run --manifest-path src-tauri/Cargo.toml --release --example bench_pagination -- mysql
//!
//! Variables: BENCH_ROWS (máx. 1 000 000, por defecto 1 000 000),
//! BENCH_PAGE_SIZE (por defecto 500), BENCH_REPEAT (por defecto 1).

use std::{
    env,
    path::PathBuf,
    sync::Arc,
    time::{Duration, Instant},
};

use futures_util::TryStreamExt;
use nautilusdb_lib::{
    drivers::{connect, DatabaseDriver},
    profiles::{ConnectionProfile, Engine, SslMode},
    query::{Cell, QueryResult},
};
use sqlx::{
    mysql::{MySqlConnectOptions, MySqlPool, MySqlPoolOptions},
    postgres::{PgConnectOptions, PgPool, PgPoolOptions},
    sqlite::{SqliteConnectOptions, SqlitePool, SqlitePoolOptions},
    Either, Executor, Row,
};

type BenchResult<T> = Result<T, Box<dyn std::error::Error>>;

struct Settings {
    rows: usize,
    page_size: usize,
    repeat: usize,
    pages: Vec<usize>,
}

impl Settings {
    fn from_env() -> BenchResult<Self> {
        let rows = env_usize("BENCH_ROWS", 1_000_000);
        if rows == 0 || rows > 1_000_000 {
            return Err("BENCH_ROWS debe estar entre 1 y 1 000 000.".into());
        }
        let page_size = env_usize("BENCH_PAGE_SIZE", 500);
        if !nautilusdb_lib::query::valid_page_size(page_size) {
            return Err("BENCH_PAGE_SIZE debe ser 100, 500, 1000 o 5000.".into());
        }
        let repeat = env_usize("BENCH_REPEAT", 1).max(1);
        let total_pages = rows.div_ceil(page_size).max(1);
        let mut pages = vec![0, total_pages / 2, total_pages - 1];
        pages.sort_unstable();
        pages.dedup();
        Ok(Self {
            rows,
            page_size,
            repeat,
            pages,
        })
    }

    fn total_pages(&self) -> usize {
        self.rows.div_ceil(self.page_size).max(1)
    }
}

fn env_usize(name: &str, default: usize) -> usize {
    env::var(name)
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(default)
}

fn env_or(name: &str, default: &str) -> String {
    env::var(name).unwrap_or_else(|_| default.into())
}

fn digits_from() -> String {
    (0..10)
        .map(|n| format!("SELECT {n} AS v"))
        .collect::<Vec<_>>()
        .join(" UNION ALL ")
}

/// FROM con seis dígitos cruzados: genera exactamente 1 000 000 de combinaciones.
fn digit_from() -> String {
    let digits = digits_from();
    let mut from = String::new();
    for i in 0..6 {
        if i == 0 {
            from.push_str(&format!("FROM ({digits}) d{i}"));
        } else {
            from.push_str(&format!(" CROSS JOIN ({digits}) d{i}"));
        }
    }
    from
}

fn id_expression() -> String {
    (0..6)
        .map(|i| match i {
            0 => "d0.v".to_string(),
            _ => format!("d{i}.v * {}", 10usize.pow(i as u32)),
        })
        .collect::<Vec<_>>()
        .join(" + ")
        + " + 1"
}

macro_rules! measure_legacy {
    ($call:expr, $repeat:expr) => {{
        let mut durations: Vec<f64> = Vec::new();
        let mut ids: Vec<String> = Vec::new();
        let mut has_more = false;
        for run in 0..$repeat {
            let started = Instant::now();
            let (current, more) = $call.await?;
            durations.push(started.elapsed().as_secs_f64() * 1000.0);
            if run == 0 {
                ids = current;
                has_more = more;
            } else if current != ids || more != has_more {
                return Err("el recorrido clásico devolvió resultados inconsistentes.".into());
            }
        }
        durations.sort_by(|a, b| a.partial_cmp(b).unwrap());
        (durations[durations.len() / 2], ids, has_more)
    }};
}

async fn measure_new(
    driver: &dyn DatabaseDriver,
    query: &str,
    page: usize,
    page_size: usize,
    repeat: usize,
) -> BenchResult<(f64, Vec<String>, bool)> {
    let mut durations: Vec<f64> = Vec::new();
    let mut ids: Vec<String> = Vec::new();
    let mut has_more = false;
    for run in 0..repeat {
        let started = Instant::now();
        let result = driver.execute_query(query, page, page_size).await?;
        durations.push(started.elapsed().as_secs_f64() * 1000.0);
        let QueryResult::Table {
            rows,
            has_more: more,
            ..
        } = result
        else {
            return Err("la consulta de benchmark no devolvió una tabla.".into());
        };
        let current: Vec<String> = rows
            .into_iter()
            .map(|row| match &row[0] {
                Cell::Number { value } | Cell::Text { value } => value.clone(),
                Cell::Null => String::new(),
                other => format!("{other:?}"),
            })
            .collect();
        if run == 0 {
            ids = current;
            has_more = more;
        } else if current != ids || more != has_more {
            return Err("la paginación nueva devolvió resultados inconsistentes.".into());
        }
    }
    durations.sort_by(|a, b| a.partial_cmp(b).unwrap());
    Ok((durations[durations.len() / 2], ids, has_more))
}

fn print_engine_header(name: &str, settings: &Settings, seed_ms: f64) {
    println!("\n## {name}\n");
    println!(
        "Semilla: {} filas en {:.1} ms · tamaño de página: {} · repeticiones: {}",
        settings.rows, seed_ms, settings.page_size, settings.repeat
    );
    println!();
    println!("| Página | Offset | Anterior (ms) | Nueva (ms) | Mejora |");
    println!("| ---: | ---: | ---: | ---: | ---: |");
}

fn print_row(page: usize, page_size: usize, legacy_ms: f64, new_ms: f64) {
    let offset = page.saturating_mul(page_size);
    let improvement = if new_ms > 0.0 {
        legacy_ms / new_ms
    } else {
        f64::INFINITY
    };
    println!("| {page} | {offset} | {legacy_ms:.2} | {new_ms:.2} | {improvement:.2}× |");
}

fn check_consistency(
    engine: &str,
    page: usize,
    settings: &Settings,
    legacy_ids: &[String],
    new_ids: &[String],
    legacy_more: bool,
    new_more: bool,
) -> BenchResult<()> {
    let expected_more = page + 1 < settings.total_pages();
    if legacy_ids != new_ids || legacy_more != new_more || new_more != expected_more {
        return Err(format!(
            "{engine}: inconsistencia en la página {page} (clásico: {} filas, has_more={legacy_more}; nuevo: {} filas, has_more={new_more}; esperado has_more={expected_more})",
            legacy_ids.len(),
            new_ids.len()
        )
        .into());
    }
    Ok(())
}

async fn legacy_pg(
    pool: &PgPool,
    query: &str,
    page: usize,
    page_size: usize,
) -> Result<(Vec<String>, bool), sqlx::Error> {
    let mut connection = pool.acquire().await?;
    if page > 0 {
        (&mut *connection)
            .execute(sqlx::raw_sql("BEGIN READ ONLY"))
            .await?;
    }
    let outcome: Result<(Vec<String>, bool), sqlx::Error> = async {
        let skip = page.saturating_mul(page_size);
        let mut skipped = 0usize;
        let mut ids = Vec::new();
        let mut stream = (&mut *connection).fetch_many(sqlx::raw_sql(sqlx::AssertSqlSafe(query)));
        while let Some(item) = stream.try_next().await? {
            if let Either::Right(row) = item {
                if skipped < skip {
                    skipped += 1;
                    continue;
                }
                let mut first = String::new();
                for i in 0..row.len() {
                    let value = row.try_get_unchecked::<Option<String>, _>(i)?;
                    if i == 0 {
                        first = value.unwrap_or_default();
                    }
                }
                ids.push(first);
                if ids.len() > page_size {
                    break;
                }
            }
        }
        let has_more = ids.len() > page_size;
        ids.truncate(page_size);
        Ok((ids, has_more))
    }
    .await;
    let rollback = (&mut *connection).execute(sqlx::raw_sql("ROLLBACK")).await;
    let ids = outcome?;
    rollback?;
    Ok(ids)
}

async fn legacy_mysql(
    pool: &MySqlPool,
    query: &str,
    page: usize,
    page_size: usize,
) -> Result<(Vec<String>, bool), sqlx::Error> {
    let mut connection = pool.acquire().await?;
    if page > 0 {
        (&mut *connection)
            .execute(sqlx::raw_sql("START TRANSACTION READ ONLY"))
            .await?;
    }
    let outcome: Result<(Vec<String>, bool), sqlx::Error> = async {
        let skip = page.saturating_mul(page_size);
        let mut skipped = 0usize;
        let mut ids = Vec::new();
        let mut stream = (&mut *connection).fetch_many(sqlx::raw_sql(sqlx::AssertSqlSafe(query)));
        while let Some(item) = stream.try_next().await? {
            if let Either::Right(row) = item {
                if skipped < skip {
                    skipped += 1;
                    continue;
                }
                let mut first = String::new();
                for i in 0..row.len() {
                    let value = row.try_get_unchecked::<Option<Vec<u8>>, _>(i)?;
                    if i == 0 {
                        first = value
                            .map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
                            .unwrap_or_default();
                    }
                }
                ids.push(first);
                if ids.len() > page_size {
                    break;
                }
            }
        }
        let has_more = ids.len() > page_size;
        ids.truncate(page_size);
        Ok((ids, has_more))
    }
    .await;
    let rollback = (&mut *connection).execute(sqlx::raw_sql("ROLLBACK")).await;
    let ids = outcome?;
    rollback?;
    Ok(ids)
}

async fn legacy_sqlite(
    pool: &SqlitePool,
    query: &str,
    page: usize,
    page_size: usize,
) -> Result<(Vec<String>, bool), sqlx::Error> {
    let mut connection = pool.acquire().await?;
    if page > 0 {
        (&mut *connection)
            .execute(sqlx::raw_sql("PRAGMA query_only = ON"))
            .await?;
    }
    let outcome: Result<(Vec<String>, bool), sqlx::Error> = async {
        let skip = page.saturating_mul(page_size);
        let mut skipped = 0usize;
        let mut ids = Vec::new();
        let mut stream = (&mut *connection).fetch_many(sqlx::raw_sql(sqlx::AssertSqlSafe(query)));
        while let Some(item) = stream.try_next().await? {
            if let Either::Right(row) = item {
                if skipped < skip {
                    skipped += 1;
                    continue;
                }
                let mut first = String::new();
                for i in 0..row.len() {
                    let value = row.try_get_unchecked::<Option<Vec<u8>>, _>(i)?;
                    if i == 0 {
                        first = value
                            .map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
                            .unwrap_or_default();
                    }
                }
                ids.push(first);
                if ids.len() > page_size {
                    break;
                }
            }
        }
        let has_more = ids.len() > page_size;
        ids.truncate(page_size);
        Ok((ids, has_more))
    }
    .await;
    let reset = (&mut *connection)
        .execute(sqlx::raw_sql("PRAGMA query_only = OFF"))
        .await;
    let ids = outcome?;
    reset?;
    Ok(ids)
}

async fn bench_sqlite(settings: &Settings) -> BenchResult<()> {
    let path = env::var("BENCH_SQLITE_PATH")
        .map(PathBuf::from)
        .unwrap_or_else(|_| env::temp_dir().join("nautilusdb-bench.sqlite"));
    let _ = std::fs::remove_file(&path);
    std::fs::File::create(&path)?;

    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(
            SqliteConnectOptions::new()
                .filename(&path)
                .create_if_missing(true),
        )
        .await?;
    let seeded = Instant::now();
    {
        let mut connection = pool.acquire().await?;
        (&mut *connection)
            .execute(sqlx::raw_sql("DROP TABLE IF EXISTS bench_items"))
            .await?;
        (&mut *connection)
            .execute(sqlx::raw_sql(
                "CREATE TABLE bench_items (id INTEGER PRIMARY KEY, label TEXT NOT NULL, amount INTEGER NOT NULL)",
            ))
            .await?;
        let id = id_expression();
        let insert = format!(
            "INSERT INTO bench_items (id, label, amount) \
             SELECT {id}, 'fila-' || {id}, ({id}) % 1000 {} WHERE {id} <= {}",
            digit_from(),
            settings.rows
        );
        (&mut *connection)
            .execute(sqlx::raw_sql(sqlx::AssertSqlSafe(insert)))
            .await?;
    }
    let seed_ms = seeded.elapsed().as_secs_f64() * 1000.0;

    let profile = ConnectionProfile {
        id: "bench".into(),
        name: "bench".into(),
        engine: Engine::Sqlite,
        host: String::new(),
        port: 0,
        database: path.to_string_lossy().into_owned(),
        user: String::new(),
        ssl_mode: SslMode::Disable,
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
    };
    let driver = connect(&profile, None, None, None).await?;
    let query = "SELECT * FROM bench_items ORDER BY id";
    driver.ping().await?;
    driver.execute_query(query, 0, settings.page_size).await?;
    legacy_sqlite(&pool, query, 0, settings.page_size).await?;

    print_engine_header("SQLite", settings, seed_ms);
    for &page in &settings.pages {
        let legacy = measure_legacy!(
            legacy_sqlite(&pool, query, page, settings.page_size),
            settings.repeat
        );
        let (new_ms, new_ids, new_more) = measure_new(
            driver.as_ref(),
            query,
            page,
            settings.page_size,
            settings.repeat,
        )
        .await?;
        check_consistency(
            "SQLite", page, settings, &legacy.1, &new_ids, legacy.2, new_more,
        )?;
        print_row(page, settings.page_size, legacy.0, new_ms);
    }
    driver.disconnect().await;
    pool.close().await;
    let _ = std::fs::remove_file(&path);
    Ok(())
}

async fn bench_postgres(settings: &Settings) -> BenchResult<()> {
    let host = env_or("BENCH_PG_HOST", "127.0.0.1");
    let port: u16 = env_or("BENCH_PG_PORT", "5432").parse()?;
    let user = env_or("BENCH_PG_USER", "postgres");
    let password = env_or("BENCH_PG_PASSWORD", "bench");
    let database = env_or("BENCH_PG_DATABASE", "nautilus_bench");
    let options = PgConnectOptions::new()
        .host(&host)
        .port(port)
        .username(&user)
        .password(&password)
        .database(&database)
        .application_name("NautilusDB-bench");
    let pool = PgPoolOptions::new()
        .max_connections(2)
        .acquire_timeout(Duration::from_secs(10))
        .connect_with(options)
        .await
        .map_err(|e| {
            format!(
                "No se pudo conectar a PostgreSQL en {host}:{port}/{database} (crea la base y revisa BENCH_PG_*): {e}"
            )
        })?;
    let seeded = Instant::now();
    {
        let mut connection = pool.acquire().await?;
        (&mut *connection)
            .execute(sqlx::raw_sql("DROP TABLE IF EXISTS bench_items"))
            .await?;
        (&mut *connection)
            .execute(sqlx::raw_sql(
                "CREATE TABLE bench_items (id BIGINT PRIMARY KEY, label TEXT NOT NULL, amount BIGINT NOT NULL)",
            ))
            .await?;
        let insert = format!(
            "INSERT INTO bench_items (id, label, amount) \
             SELECT g, 'fila-' || g, g % 1000 FROM generate_series(1, {}) AS g",
            settings.rows
        );
        (&mut *connection)
            .execute(sqlx::raw_sql(sqlx::AssertSqlSafe(insert)))
            .await?;
    }
    let seed_ms = seeded.elapsed().as_secs_f64() * 1000.0;

    let profile = ConnectionProfile {
        id: "bench".into(),
        name: "bench".into(),
        engine: Engine::Postgresql,
        host,
        port,
        database,
        user,
        ssl_mode: SslMode::Disable,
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
    };
    let driver: Arc<dyn DatabaseDriver> = connect(&profile, Some(&password), None, None).await?;
    let query = "SELECT * FROM bench_items ORDER BY id";
    driver.ping().await?;
    driver.execute_query(query, 0, settings.page_size).await?;
    legacy_pg(&pool, query, 0, settings.page_size).await?;

    print_engine_header("PostgreSQL", settings, seed_ms);
    for &page in &settings.pages {
        let legacy = measure_legacy!(
            legacy_pg(&pool, query, page, settings.page_size),
            settings.repeat
        );
        let (new_ms, new_ids, new_more) = measure_new(
            driver.as_ref(),
            query,
            page,
            settings.page_size,
            settings.repeat,
        )
        .await?;
        check_consistency(
            "PostgreSQL",
            page,
            settings,
            &legacy.1,
            &new_ids,
            legacy.2,
            new_more,
        )?;
        print_row(page, settings.page_size, legacy.0, new_ms);
    }
    driver.disconnect().await;
    pool.close().await;
    Ok(())
}

async fn bench_mysql(settings: &Settings) -> BenchResult<()> {
    let host = env_or("BENCH_MYSQL_HOST", "127.0.0.1");
    let port: u16 = env_or("BENCH_MYSQL_PORT", "3306").parse()?;
    let user = env_or("BENCH_MYSQL_USER", "root");
    let password = env_or("BENCH_MYSQL_PASSWORD", "bench");
    let database = env_or("BENCH_MYSQL_DATABASE", "nautilus_bench");
    let options = MySqlConnectOptions::new()
        .host(&host)
        .port(port)
        .username(&user)
        .password(&password)
        .database(&database);
    let pool = MySqlPoolOptions::new()
        .max_connections(2)
        .acquire_timeout(Duration::from_secs(10))
        .connect_with(options)
        .await
        .map_err(|e| {
            format!(
                "No se pudo conectar a MySQL/MariaDB en {host}:{port}/{database} (crea la base y revisa BENCH_MYSQL_*): {e}"
            )
        })?;
    let seeded = Instant::now();
    {
        let mut connection = pool.acquire().await?;
        (&mut *connection)
            .execute(sqlx::raw_sql("DROP TABLE IF EXISTS bench_items"))
            .await?;
        (&mut *connection)
            .execute(sqlx::raw_sql(
                "CREATE TABLE bench_items (id BIGINT PRIMARY KEY, label VARCHAR(64) NOT NULL, amount BIGINT NOT NULL)",
            ))
            .await?;
        let id = id_expression();
        let insert = format!(
            "INSERT INTO bench_items (id, label, amount) \
             SELECT {id}, CONCAT('fila-', {id}), ({id}) % 1000 {} WHERE {id} <= {}",
            digit_from(),
            settings.rows
        );
        (&mut *connection)
            .execute(sqlx::raw_sql(sqlx::AssertSqlSafe(insert)))
            .await?;
    }
    let seed_ms = seeded.elapsed().as_secs_f64() * 1000.0;

    let profile = ConnectionProfile {
        id: "bench".into(),
        name: "bench".into(),
        engine: Engine::Mariadb,
        host,
        port,
        database,
        user,
        ssl_mode: SslMode::Disable,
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
    };
    let driver: Arc<dyn DatabaseDriver> = connect(&profile, Some(&password), None, None).await?;
    let query = "SELECT * FROM bench_items ORDER BY id";
    driver.ping().await?;
    driver.execute_query(query, 0, settings.page_size).await?;
    legacy_mysql(&pool, query, 0, settings.page_size).await?;

    print_engine_header("MySQL / MariaDB", settings, seed_ms);
    for &page in &settings.pages {
        let legacy = measure_legacy!(
            legacy_mysql(&pool, query, page, settings.page_size),
            settings.repeat
        );
        let (new_ms, new_ids, new_more) = measure_new(
            driver.as_ref(),
            query,
            page,
            settings.page_size,
            settings.repeat,
        )
        .await?;
        check_consistency(
            "MySQL / MariaDB",
            page,
            settings,
            &legacy.1,
            &new_ids,
            legacy.2,
            new_more,
        )?;
        print_row(page, settings.page_size, legacy.0, new_ms);
    }
    driver.disconnect().await;
    pool.close().await;
    Ok(())
}

#[tokio::main]
async fn main() -> BenchResult<()> {
    let settings = Settings::from_env()?;
    let requested = env::args()
        .nth(1)
        .or_else(|| env::var("BENCH_ENGINE").ok())
        .unwrap_or_else(|| "sqlite".into());
    let engines: Vec<&str> = match requested.as_str() {
        "all" => vec!["sqlite", "postgres", "mysql"],
        "sqlite" => vec!["sqlite"],
        "postgres" | "postgresql" => vec!["postgres"],
        "mysql" | "mariadb" => vec!["mysql"],
        other => {
            return Err(
                format!("Motor desconocido: {other}. Usa sqlite, postgres, mysql o all.").into(),
            )
        }
    };

    println!("# Benchmark de paginación de NautilusDB\n");
    println!("- Filas: {}", settings.rows);
    println!("- Tamaño de página: {}", settings.page_size);
    println!("- Páginas medidas: {:?}", settings.pages);
    println!("- Repeticiones por medición (mediana): {}", settings.repeat);

    let mut failed = false;
    for engine in engines {
        let result = match engine {
            "sqlite" => bench_sqlite(&settings).await,
            "postgres" => bench_postgres(&settings).await,
            "mysql" => bench_mysql(&settings).await,
            _ => Ok(()),
        };
        if let Err(error) = result {
            eprintln!("\n[error] {engine}: {error}");
            failed = true;
        }
    }
    if failed {
        std::process::exit(1);
    }
    Ok(())
}
