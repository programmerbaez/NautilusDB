mod common;

use std::{sync::Arc, time::Duration};

use common::containers::{docker_available, EphemeralContainer};
use nautilusdb_lib::{
    drivers::{connect, DatabaseDriver},
    profiles::{ConnectionProfile, Engine, SslMode},
    query::{Cell, QueryResult},
};
use serde_json::{json, Value};
use tokio::{net::TcpStream, time::sleep};

fn require_docker(engine: &str) -> bool {
    if docker_available() {
        return true;
    }
    eprintln!("Prueba de integración {engine} omitida: Docker no está disponible en este entorno.");
    false
}

fn profile(engine: Engine, port: u16, database: &str, user: &str) -> ConnectionProfile {
    ConnectionProfile {
        id: format!("it-{port}"),
        name: format!("Integración {engine:?}"),
        engine,
        host: "127.0.0.1".into(),
        port,
        database: database.into(),
        user: user.into(),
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

async fn wait_for_port(port: u16) {
    for _ in 0..240 {
        if TcpStream::connect(("127.0.0.1", port)).await.is_ok() {
            return;
        }
        sleep(Duration::from_millis(250)).await;
    }
    panic!("El puerto {port} no abrió a tiempo");
}

async fn connect_when_ready(
    profile: &ConnectionProfile,
    password: Option<&str>,
) -> Arc<dyn DatabaseDriver> {
    let mut last_error = String::from("sin intentos");
    for _ in 0..60 {
        match connect(profile, password, None, None).await {
            Ok(driver) => match driver.ping().await {
                Ok(()) => return driver,
                Err(error) => {
                    last_error = error.detail();
                    driver.disconnect().await;
                }
            },
            Err(error) => last_error = error.detail(),
        }
        sleep(Duration::from_secs(1)).await;
    }
    panic!(
        "El motor {:?} no aceptó conexiones: {last_error}",
        profile.engine
    );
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

fn documents(result: QueryResult) -> (Vec<Value>, bool) {
    match result {
        QueryResult::Documents {
            documents,
            has_more,
            ..
        } => (documents, has_more),
        other => panic!(
            "se esperaban documentos, se obtuvo {}",
            serde_json::to_string(&other).unwrap_or_default()
        ),
    }
}

async fn assert_sql_pagination(driver: &Arc<dyn DatabaseDriver>, query: &str) {
    let (rows, has_more) = table(driver.execute_query(query, 0, 2).await.unwrap());
    assert_eq!(rows.len(), 2);
    assert!(has_more);
    assert_eq!(rows[0][0], Cell::number("1"));

    let (rows, has_more) = table(driver.execute_query(query, 1, 2).await.unwrap());
    assert_eq!(rows.len(), 2);
    assert!(has_more);
    assert_eq!(rows[0][0], Cell::number("3"));

    let (rows, has_more) = table(driver.execute_query(query, 2, 2).await.unwrap());
    assert_eq!(rows.len(), 1);
    assert!(!has_more);
    assert_eq!(rows[0][0], Cell::number("5"));
}

#[tokio::test]
async fn postgres_contenedor_efimero_conecta_lista_consulta_y_pagina() {
    if !require_docker("PostgreSQL") {
        return;
    }
    let container = EphemeralContainer::start(
        "postgres",
        "postgres:16",
        5432,
        &[
            ("POSTGRES_USER", "postgres"),
            ("POSTGRES_PASSWORD", "postgres"),
            ("POSTGRES_DB", "shop"),
        ],
        &[],
    );
    wait_for_port(container.port()).await;
    let profile = profile(Engine::Postgresql, container.port(), "shop", "postgres");
    let driver = connect_when_ready(&profile, Some("postgres")).await;
    driver.ping().await.unwrap();

    driver
        .run_script(
            "CREATE TABLE orders (id INTEGER PRIMARY KEY, label TEXT NOT NULL); \
             INSERT INTO orders VALUES (1, 'uno'), (2, 'dos'), (3, 'tres'), \
             (4, 'cuatro'), (5, 'cinco');",
        )
        .await
        .unwrap();

    let objects = driver.list_objects().await.unwrap();
    assert!(objects.iter().any(|object| {
        object.schema == "public" && object.name == "orders" && object.kind == "table"
    }));
    let default = driver.default_query("public", "orders").await.unwrap();
    assert_eq!(default, r#"SELECT * FROM "public"."orders""#);
    let (rows, has_more) = table(driver.execute_query(&default, 0, 2).await.unwrap());
    assert_eq!(rows.len(), 2);
    assert!(has_more);

    assert_sql_pagination(&driver, "SELECT id, label FROM orders ORDER BY id").await;
    driver.disconnect().await;
}

#[tokio::test]
async fn mariadb_contenedor_efimero_conecta_lista_consulta_y_pagina() {
    if !require_docker("MariaDB") {
        return;
    }
    let container = EphemeralContainer::start(
        "mariadb",
        "mariadb:11",
        3306,
        &[
            ("MARIADB_ROOT_PASSWORD", "rootpass"),
            ("MARIADB_DATABASE", "shop"),
            ("MARIADB_USER", "nautilus"),
            ("MARIADB_PASSWORD", "nautiluspass"),
        ],
        &[],
    );
    wait_for_port(container.port()).await;
    let profile = profile(Engine::Mariadb, container.port(), "shop", "nautilus");
    let driver = connect_when_ready(&profile, Some("nautiluspass")).await;
    driver.ping().await.unwrap();

    driver
        .run_script(
            "CREATE TABLE orders (id INT PRIMARY KEY, label VARCHAR(50) NOT NULL); \
             INSERT INTO orders VALUES (1, 'uno'), (2, 'dos'), (3, 'tres'), \
             (4, 'cuatro'), (5, 'cinco');",
        )
        .await
        .unwrap();

    let objects = driver.list_objects().await.unwrap();
    assert!(objects.iter().any(|object| {
        object.schema == "shop" && object.name == "orders" && object.kind == "table"
    }));
    let default = driver.default_query("shop", "orders").await.unwrap();
    assert_eq!(default, "SELECT * FROM `shop`.`orders`");
    let (rows, has_more) = table(driver.execute_query(&default, 0, 2).await.unwrap());
    assert_eq!(rows.len(), 2);
    assert!(has_more);

    assert_sql_pagination(&driver, "SELECT id, label FROM orders ORDER BY id").await;
    driver.disconnect().await;
}

#[tokio::test]
async fn mongodb_contenedor_efimero_conecta_lista_consulta_y_pagina() {
    if !require_docker("MongoDB") {
        return;
    }
    let container = EphemeralContainer::start("mongo", "mongo:7", 27017, &[], &[]);
    wait_for_port(container.port()).await;
    let profile = profile(Engine::Mongodb, container.port(), "shop", "");
    let driver = connect_when_ready(&profile, None).await;
    driver.ping().await.unwrap();

    for index in 1..=5 {
        let insert = json!({
            "operation": "insertOne",
            "collection": "orders",
            "document": { "id": index, "label": format!("fila-{index}") }
        })
        .to_string();
        let _ = driver.execute_query(&insert, 0, 100).await.unwrap();
    }

    let objects = driver.list_objects().await.unwrap();
    assert!(objects.iter().any(|object| {
        object.schema == "shop" && object.name == "orders" && object.kind == "collection"
    }));
    let default = driver.default_query("shop", "orders").await.unwrap();
    let parsed: Value = serde_json::from_str(&default).unwrap();
    assert_eq!(parsed["operation"], "find");
    assert_eq!(parsed["database"], "shop");
    assert_eq!(parsed["collection"], "orders");

    let find = r#"{"operation":"find","collection":"orders","sort":{"id":1}}"#;
    let (docs, has_more) = documents(driver.execute_query(find, 0, 2).await.unwrap());
    assert_eq!(docs.len(), 2);
    assert!(has_more);
    assert_eq!(docs[0]["id"], json!(1));
    let (docs, has_more) = documents(driver.execute_query(find, 1, 2).await.unwrap());
    assert_eq!(docs.len(), 2);
    assert!(has_more);
    assert_eq!(docs[0]["id"], json!(3));
    let (docs, has_more) = documents(driver.execute_query(find, 2, 2).await.unwrap());
    assert_eq!(docs.len(), 1);
    assert!(!has_more);
    assert_eq!(docs[0]["id"], json!(5));

    driver.disconnect().await;
}

#[tokio::test]
async fn redis_contenedor_efimero_conecta_lista_consulta_y_pagina() {
    if !require_docker("Redis") {
        return;
    }
    let container = EphemeralContainer::start(
        "redis",
        "redis:7",
        6379,
        &[],
        &["redis-server", "--save", "", "--appendonly", "no"],
    );
    wait_for_port(container.port()).await;
    let profile = profile(Engine::Redis, container.port(), "0", "");
    let driver = connect_when_ready(&profile, None).await;
    driver.ping().await.unwrap();

    for index in 1..=5 {
        let key = format!("it:key:{index}");
        driver
            .execute_query(&format!("SET {key} \"valor-{index}\""), 0, 100)
            .await
            .unwrap();
    }
    driver
        .execute_query("RPUSH it:list uno dos tres cuatro cinco", 0, 100)
        .await
        .unwrap();

    let objects = driver.list_objects().await.unwrap();
    assert!(objects.iter().any(|object| {
        object.schema == "db0" && object.name == "it:key:1" && object.kind == "key"
    }));
    let (docs, _) = documents(driver.execute_query("GET it:key:1", 0, 100).await.unwrap());
    assert_eq!(docs, vec![json!("valor-1")]);
    let default = driver.default_query("db0", "it:key:1").await.unwrap();
    assert_eq!(default, r#"GET "it:key:1""#);
    let (docs, _) = documents(driver.execute_query(&default, 0, 100).await.unwrap());
    assert_eq!(docs, vec![json!("valor-1")]);

    let list = "LRANGE it:list 0 -1";
    let (docs, has_more) = documents(driver.execute_query(list, 0, 2).await.unwrap());
    assert_eq!(docs, vec![json!("uno"), json!("dos")]);
    assert!(has_more);
    let (docs, has_more) = documents(driver.execute_query(list, 1, 2).await.unwrap());
    assert_eq!(docs, vec![json!("tres"), json!("cuatro")]);
    assert!(has_more);
    let (docs, has_more) = documents(driver.execute_query(list, 2, 2).await.unwrap());
    assert_eq!(docs, vec![json!("cinco")]);
    assert!(!has_more);

    driver.disconnect().await;
}
