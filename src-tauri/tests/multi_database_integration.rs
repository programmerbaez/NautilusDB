use std::{env, sync::Arc};

use nautilusdb_lib::{
    drivers::{connect, DatabaseDriver, DbObject},
    profiles::{ConnectionProfile, Engine, SslMode},
    query::{Cell, QueryResult},
};

fn enabled() -> bool {
    env::var("NAUTILUSDB_MULTIDB_TEST").ok().as_deref() == Some("1")
}

fn port(name: &str, default: u16) -> u16 {
    env::var(name)
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(default)
}

fn engine_name(engine: Engine) -> &'static str {
    match engine {
        Engine::Mariadb => "mariadb",
        Engine::Postgresql => "postgresql",
        Engine::Mongodb => "mongodb",
        Engine::Redis => "redis",
        Engine::Sqlite => "sqlite",
    }
}

fn credential(engine: Engine, kind: &str, default: &str) -> String {
    let prefix = if engine == Engine::Postgresql {
        "NAUTILUSDB_MULTIDB_POSTGRES"
    } else {
        "NAUTILUSDB_MULTIDB_MYSQL"
    };
    env::var(format!("{prefix}_{kind}")).unwrap_or_else(|_| default.into())
}

fn profile(engine: Engine, port: u16, database: &str) -> ConnectionProfile {
    ConnectionProfile {
        id: format!("multidb-{}-{database}", engine_name(engine)),
        name: format!("Multidb IT {} {database}", engine_name(engine)),
        engine,
        host: env::var("NAUTILUSDB_MULTIDB_HOST").unwrap_or_else(|_| "127.0.0.1".into()),
        port,
        database: database.into(),
        user: credential(engine, "USER", "nautilus"),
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

fn password(engine: Engine) -> String {
    credential(engine, "PASSWORD", "nautiluspass")
}

async fn open(profile: &ConnectionProfile) -> Arc<dyn DatabaseDriver> {
    let driver = connect(profile, Some(&password(profile.engine)), None, None)
        .await
        .unwrap();
    driver.ping().await.unwrap();
    driver
}

fn assert_object(objects: &[DbObject], schema: &str, name: &str, kind: &str) {
    assert!(
        objects
            .iter()
            .any(|object| object.schema == schema && object.name == name && object.kind == kind),
        "faltó el objeto {schema}.{name} ({kind}) en el listado"
    );
}

fn assert_database(databases: &[String], database: &str) {
    assert!(
        databases.iter().any(|item| item == database),
        "faltó la base de datos {database} en el listado"
    );
}

fn table_rows(result: QueryResult) -> Vec<Vec<Cell>> {
    match result {
        QueryResult::Table { rows, .. } => rows,
        other => panic!(
            "se esperaba un resultado tabular, se obtuvo {}",
            serde_json::to_string(&other).unwrap_or_default()
        ),
    }
}

fn expect_table(result: &QueryResult) -> (&[nautilusdb_lib::query::ColumnMeta], &[Vec<Cell>], u64) {
    match result {
        QueryResult::Table {
            columns,
            rows,
            affected,
            ..
        } => (columns, rows, *affected),
        other => panic!(
            "se esperaba un resultado tabular, se obtuvo {}",
            serde_json::to_string(other).unwrap_or_default()
        ),
    }
}

async fn assert_multi_script(driver: &Arc<dyn DatabaseDriver>, qualified: &str) {
    let script = format!(
        "SELECT ';' AS sep; INSERT INTO {qualified} (id, label) VALUES (1, 'nueva'); \
         SELECT id, label FROM {qualified} WHERE id = 1;"
    );
    let result = driver.execute_query(&script, 0, 100).await.unwrap();
    let QueryResult::Multi { results } = result else {
        panic!("se esperaba un resultado múltiple para {qualified}");
    };
    assert_eq!(results.len(), 3);

    let (columns, rows, affected) = expect_table(&results[0]);
    assert_eq!(
        columns.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
        vec!["sep"]
    );
    assert_eq!(rows, &vec![vec![Cell::text(";")]]);
    assert_eq!(affected, 0);

    let (columns, rows, affected) = expect_table(&results[1]);
    assert!(columns.is_empty());
    assert!(rows.is_empty());
    assert_eq!(affected, 1);

    let (columns, rows, affected) = expect_table(&results[2]);
    assert_eq!(
        columns.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
        vec!["id", "label"]
    );
    assert_eq!(rows, &vec![vec![Cell::number("1"), Cell::text("nueva")]]);
    assert_eq!(affected, 0);
}

#[tokio::test]
async fn postgresql_cambia_entre_dos_bases_y_lista_varios_esquemas() {
    if !enabled() {
        eprintln!(
            "Prueba de integración multidatabase PostgreSQL omitida: define NAUTILUSDB_MULTIDB_TEST=1."
        );
        return;
    }
    let port = port("NAUTILUSDB_MULTIDB_POSTGRES_PORT", 55433);
    let shop = profile(Engine::Postgresql, port, "shop");
    let first = open(&shop).await;

    let databases = first.list_databases().await.unwrap();
    assert_database(&databases, "shop");
    assert_database(&databases, "warehouse");

    let objects = first.list_objects().await.unwrap();
    assert_object(&objects, "public", "orders", "table");
    assert_object(&objects, "public", "order_totals", "view");
    assert_object(&objects, "analytics", "daily_revenue", "table");
    assert!(objects.iter().all(|object| object.schema != "reporting"));

    let schemas = first.list_schemas().await.unwrap();
    assert!(schemas.iter().any(|schema| schema == "public"));
    assert!(schemas.iter().any(|schema| schema == "analytics"));
    assert!(!schemas.iter().any(|schema| schema == "information_schema"));
    let public_objects = first.list_objects_in_schema("public").await.unwrap();
    assert_object(&public_objects, "public", "orders", "table");
    assert!(public_objects
        .iter()
        .all(|object| object.schema == "public"));
    let analytics_objects = first.list_objects_in_schema("analytics").await.unwrap();
    assert_object(&analytics_objects, "analytics", "daily_revenue", "table");
    let orders = first.describe_object("public", "orders").await.unwrap();
    assert_eq!(orders.kind, "table");
    assert_eq!(orders.columns.len(), 3);
    let id = orders
        .columns
        .iter()
        .find(|column| column.name == "id")
        .unwrap();
    assert!(id.primary_key && !id.nullable);
    assert!(orders.indexes.iter().any(|index| index.primary));
    assert!(orders.ddl.contains("CREATE TABLE"));
    let view = first
        .describe_object("public", "order_totals")
        .await
        .unwrap();
    assert_eq!(view.kind, "view");
    assert!(view.ddl.contains("VIEW"));
    assert_eq!(view.columns.len(), 2);

    let main_query = first
        .default_query("analytics", "daily_revenue")
        .await
        .unwrap();
    assert_eq!(main_query, r#"SELECT * FROM "analytics"."daily_revenue""#);
    let rows = table_rows(first.execute_query(&main_query, 0, 100).await.unwrap());
    assert!(!rows.is_empty());

    let mut warehouse_profile = shop.clone();
    warehouse_profile.id = "multidb-postgresql-warehouse".into();
    warehouse_profile.database = "warehouse".into();
    let second = open(&warehouse_profile).await;

    let databases = second.list_databases().await.unwrap();
    assert_database(&databases, "shop");
    assert_database(&databases, "warehouse");

    let objects = second.list_objects().await.unwrap();
    assert_object(&objects, "public", "shipments", "table");
    assert_object(&objects, "reporting", "monthly_sales", "table");
    assert_object(&objects, "reporting", "sales_summary", "view");
    assert!(objects.iter().all(|object| object.schema != "analytics"));

    let query = second
        .default_query("reporting", "monthly_sales")
        .await
        .unwrap();
    assert_eq!(query, r#"SELECT * FROM "reporting"."monthly_sales""#);
    let rows = table_rows(second.execute_query(&query, 0, 100).await.unwrap());
    assert!(
        rows.iter().any(|row| row.contains(&Cell::text("2026-11"))),
        "la consulta a la segunda base no devolvió la fila esperada"
    );

    first.ping().await.unwrap();
    second.ping().await.unwrap();
    second.disconnect().await;
    first.disconnect().await;
}

#[tokio::test]
async fn mariadb_cambia_entre_dos_bases_y_califica_base_y_esquema() {
    if !enabled() {
        eprintln!(
            "Prueba de integración multidatabase MariaDB omitida: define NAUTILUSDB_MULTIDB_TEST=1."
        );
        return;
    }
    let port = port("NAUTILUSDB_MULTIDB_MYSQL_PORT", 53307);
    let billing = profile(Engine::Mariadb, port, "billing");
    let first = open(&billing).await;

    let databases = first.list_databases().await.unwrap();
    assert_database(&databases, "billing");
    assert_database(&databases, "archive");
    for system in ["mysql", "information_schema", "performance_schema", "sys"] {
        assert!(!databases.iter().any(|item| item == system));
    }

    let objects = first.list_objects().await.unwrap();
    assert_object(&objects, "billing", "invoices", "table");
    assert_object(&objects, "billing", "pending_balance", "view");
    assert!(objects.iter().all(|object| object.schema == "billing"));

    let schemas = first.list_schemas().await.unwrap();
    assert!(schemas.iter().any(|schema| schema == "billing"));
    assert!(schemas.iter().any(|schema| schema == "archive"));
    let billing_objects = first.list_objects_in_schema("billing").await.unwrap();
    assert_object(&billing_objects, "billing", "invoices", "table");
    assert!(billing_objects
        .iter()
        .all(|object| object.schema == "billing"));
    let invoices = first.describe_object("billing", "invoices").await.unwrap();
    assert_eq!(invoices.kind, "table");
    assert_eq!(invoices.columns.len(), 3);
    let id = invoices
        .columns
        .iter()
        .find(|column| column.name == "id")
        .unwrap();
    assert!(id.primary_key && !id.nullable);
    assert!(invoices.indexes.iter().any(|index| index.primary));
    assert!(invoices.ddl.to_uppercase().contains("CREATE TABLE"));
    let view = first
        .describe_object("billing", "pending_balance")
        .await
        .unwrap();
    assert_eq!(view.kind, "view");
    assert!(view.ddl.to_uppercase().contains("VIEW"));
    assert_eq!(view.columns.len(), 3);

    let query = first.default_query("billing", "invoices").await.unwrap();
    assert_eq!(query, "SELECT * FROM `billing`.`invoices`");
    let rows = table_rows(first.execute_query(&query, 0, 100).await.unwrap());
    assert!(
        rows.iter().any(|row| row.contains(&Cell::text("Ana"))),
        "la consulta a la primera base no devolvió la fila esperada"
    );

    let mut archive_profile = billing.clone();
    archive_profile.id = "multidb-mariadb-archive".into();
    archive_profile.database = "archive".into();
    let second = open(&archive_profile).await;

    let databases = second.list_databases().await.unwrap();
    assert_database(&databases, "billing");
    assert_database(&databases, "archive");

    let objects = second.list_objects().await.unwrap();
    assert_object(&objects, "archive", "old_invoices", "table");
    assert!(objects.iter().all(|object| object.schema == "archive"));

    let query = second
        .default_query("archive", "old_invoices")
        .await
        .unwrap();
    assert_eq!(query, "SELECT * FROM `archive`.`old_invoices`");
    let rows = table_rows(second.execute_query(&query, 0, 100).await.unwrap());
    assert!(
        rows.iter().any(|row| row.contains(&Cell::text("Marta"))),
        "la consulta a la segunda base no devolvió la fila esperada"
    );

    first.ping().await.unwrap();
    second.ping().await.unwrap();
    second.disconnect().await;
    first.disconnect().await;
}

#[tokio::test]
async fn postgresql_script_multi_sentencia_y_select_punto_y_coma() {
    if !enabled() {
        eprintln!(
            "Prueba de integración multidatabase PostgreSQL omitida: define NAUTILUSDB_MULTIDB_TEST=1."
        );
        return;
    }
    let port = port("NAUTILUSDB_MULTIDB_POSTGRES_PORT", 55433);
    let profile = profile(Engine::Postgresql, port, "shop");
    let driver = open(&profile).await;
    let table = format!("multi_script_{}", uuid::Uuid::new_v4().simple());
    let qualified = format!("public.{table}");
    driver
        .execute_query(
            &format!("CREATE TABLE {qualified} (id integer primary key, label text not null)"),
            0,
            100,
        )
        .await
        .unwrap();

    assert_multi_script(&driver, &qualified).await;

    let quoted = driver
        .execute_query(
            "SELECT $$;$$ AS sep, $tag$; SELECT 2$tag$ AS tagged;",
            0,
            100,
        )
        .await
        .unwrap();
    let (columns, rows, affected) = expect_table(&quoted);
    assert_eq!(
        columns.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
        vec!["sep", "tagged"]
    );
    assert_eq!(rows, &vec![vec![Cell::text(";"), Cell::text("; SELECT 2")]]);
    assert_eq!(affected, 0);

    let paired = driver
        .execute_query("SELECT $$;$$ AS sep; SELECT 2 AS two;", 0, 100)
        .await
        .unwrap();
    let QueryResult::Multi { results } = paired else {
        panic!("se esperaba un resultado múltiple con dollar quoting");
    };
    assert_eq!(results.len(), 2);
    assert_eq!(expect_table(&results[0]).1, &vec![vec![Cell::text(";")]]);
    assert_eq!(expect_table(&results[1]).1, &vec![vec![Cell::number("2")]]);

    driver
        .execute_query(&format!("DROP TABLE {qualified}"), 0, 100)
        .await
        .unwrap();
    driver.disconnect().await;
}

#[tokio::test]
async fn mariadb_script_multi_sentencia_y_select_punto_y_coma() {
    if !enabled() {
        eprintln!(
            "Prueba de integración multidatabase MariaDB omitida: define NAUTILUSDB_MULTIDB_TEST=1."
        );
        return;
    }
    let port = port("NAUTILUSDB_MULTIDB_MYSQL_PORT", 53307);
    let profile = profile(Engine::Mariadb, port, "billing");
    let driver = open(&profile).await;
    let table = format!("multi_script_{}", uuid::Uuid::new_v4().simple());
    let qualified = format!("billing.{table}");
    driver
        .execute_query(
            &format!("CREATE TABLE {qualified} (id INT PRIMARY KEY, label VARCHAR(50) NOT NULL)"),
            0,
            100,
        )
        .await
        .unwrap();

    assert_multi_script(&driver, &qualified).await;

    let escaped = driver
        .execute_query(r"SELECT 'it\'s;' AS v; SELECT 2 AS two;", 0, 100)
        .await
        .unwrap();
    let QueryResult::Multi { results } = escaped else {
        panic!("se esperaba un resultado múltiple con escape de cadena");
    };
    assert_eq!(results.len(), 2);
    assert_eq!(
        expect_table(&results[0]).1,
        &vec![vec![Cell::text("it's;")]]
    );
    assert_eq!(expect_table(&results[1]).1, &vec![vec![Cell::number("2")]]);

    driver
        .execute_query(&format!("DROP TABLE {qualified}"), 0, 100)
        .await
        .unwrap();
    driver.disconnect().await;
}
