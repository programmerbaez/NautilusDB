use std::{fs, path::Path};

use nautilusdb_lib::{
    drivers::connect,
    profiles::{ConnectionProfile, Engine, SslMode},
    query::{Cell, QueryResult},
};

fn profile(path: &Path) -> ConnectionProfile {
    ConnectionProfile {
        id: "sqlite-it".into(),
        name: "SQLite IT".into(),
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
    }
}

fn table(result: QueryResult) -> (Vec<Vec<Cell>>, bool) {
    match result {
        QueryResult::Table { rows, has_more, .. } => (rows, has_more),
        other => panic!(
            "se esperaba una tabla, se obtuvo {}",
            serde_json::to_string(&other).unwrap_or_default()
        ),
    }
}

#[tokio::test]
async fn sqlite_archivo_real_consulta_paginacion_scripts_y_default_query() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("tienda.sqlite");
    fs::File::create(&path).unwrap();

    let driver = connect(&profile(&path), None, None, None).await.unwrap();
    driver.ping().await.unwrap();
    assert_eq!(driver.engine(), Engine::Sqlite);

    let affected = driver
        .run_script(
            "CREATE TABLE orders (id INTEGER PRIMARY KEY, label TEXT NOT NULL); \
             INSERT INTO orders VALUES (1, 'uno'), (2, 'dos'), (3, 'tres'), \
             (4, 'cuatro'), (5, 'cinco');",
        )
        .await
        .unwrap();
    assert!(affected > 0);

    let objects = driver.list_objects().await.unwrap();
    assert!(objects.iter().any(|object| {
        object.schema == "main" && object.name == "orders" && object.kind == "table"
    }));

    let query = driver.default_query("main", "orders").await.unwrap();
    assert_eq!(query, r#"SELECT * FROM "orders""#);
    assert_eq!(
        driver.default_query("", "or\"ders").await.unwrap(),
        r#"SELECT * FROM "or""ders""#
    );

    let result = driver.execute_query(&query, 0, 2).await.unwrap();
    let (rows, has_more) = table(result);
    assert_eq!(rows.len(), 2);
    assert!(has_more);
    assert_eq!(rows[0], vec![Cell::number("1"), Cell::text("uno")]);

    let result = driver
        .execute_query("SELECT id, label FROM orders ORDER BY id", 1, 2)
        .await
        .unwrap();
    let (rows, has_more) = table(result);
    assert_eq!(rows.len(), 2);
    assert!(has_more);
    assert_eq!(rows[0][0], Cell::number("3"));

    let result = driver
        .execute_query("SELECT id, label FROM orders ORDER BY id", 2, 2)
        .await
        .unwrap();
    let (rows, has_more) = table(result);
    assert_eq!(rows.len(), 1);
    assert!(!has_more);
    assert_eq!(rows[0][0], Cell::number("5"));
    driver.disconnect().await;

    let reopened = connect(&profile(&path), None, None, None).await.unwrap();
    let result = reopened
        .execute_query("SELECT COUNT(*) AS total FROM orders", 0, 100)
        .await
        .unwrap();
    let (rows, has_more) = table(result);
    assert!(!has_more);
    assert_eq!(rows, vec![vec![Cell::number("5")]]);
    reopened.disconnect().await;
}
