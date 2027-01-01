use std::{
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};

use nautilusdb_lib::{
    drivers::{connect, DatabaseDriver},
    error::AppError,
    profiles::{ConnectionProfile, Engine, SslMode},
};
use serde_json::{json, Value};

fn enabled() -> bool {
    std::env::var("NAUTILUSDB_MONGO_TEST").ok().as_deref() == Some("1")
}

fn unique_database(tag: &str) -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    format!("nautilus_it_{tag}_{nanos}")
}

async fn mongo_driver(database: &str, read_only: bool) -> Arc<dyn DatabaseDriver> {
    let host = std::env::var("NAUTILUSDB_MONGO_HOST").unwrap_or_else(|_| "127.0.0.1".into());
    let port = std::env::var("NAUTILUSDB_MONGO_PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(27017);
    let profile = ConnectionProfile {
        id: "mongo-it".into(),
        name: "MongoDB IT".into(),
        engine: Engine::Mongodb,
        host,
        port,
        database: database.into(),
        user: String::new(),
        ssl_mode: SslMode::Disable,
        tls_ca_path: String::new(),
        tls_client_cert_path: String::new(),
        tls_client_key_path: String::new(),
        tls_verify_hostname: true,
        ssh: None,
        read_only,
        group: String::new(),
        color: String::new(),
        order: 0,
        timeout_secs: 60,
    };
    connect(&profile, None, None, None).await.unwrap()
}

async fn run(driver: &Arc<dyn DatabaseDriver>, query: &str) -> Value {
    let result = driver.execute_query(query, 0, 100).await.unwrap();
    serde_json::to_value(result).unwrap()
}

fn invalid_message(error: AppError) -> String {
    assert!(matches!(error, AppError::Invalid(_)), "{error:?}");
    error.detail()
}

#[tokio::test]
async fn mongo_ejecuta_find_agregacion_conteo_distintas_y_escrituras() {
    if !enabled() {
        eprintln!("Prueba de integración MongoDB omitida: define NAUTILUSDB_MONGO_TEST=1.");
        return;
    }
    let database = unique_database("operaciones");
    let driver = mongo_driver(&database, false).await;

    let inserted = run(
        &driver,
        r#"{"operation":"insertOne","collection":"pedidos","document":{"cliente":"Ana","total":12.5,"estado":"pendiente"}}"#,
    )
    .await;
    assert_eq!(inserted["affected"], 1);
    assert_eq!(
        run(
            &driver,
            r#"{"operation":"insertOne","collection":"pedidos","document":{"cliente":"Luis","total":20,"estado":null}}"#,
        )
        .await["affected"],
        1
    );

    let schemas = driver.list_schemas().await.unwrap();
    assert!(schemas.iter().any(|schema| schema == &database));
    let collections = driver.list_objects_in_schema(&database).await.unwrap();
    assert!(collections
        .iter()
        .any(|object| object.name == "pedidos" && object.kind == "collection"));
    let detail = driver.describe_object(&database, "pedidos").await.unwrap();
    assert_eq!(detail.kind, "collection");
    assert_eq!(detail.object_type.as_deref(), Some("collection"));
    assert!(detail
        .columns
        .iter()
        .any(|column| column.name == "_id" && column.primary_key));
    assert!(detail
        .columns
        .iter()
        .any(|column| column.name == "cliente" && column.type_name == "string"));
    assert!(detail
        .indexes
        .iter()
        .any(|index| index.name == "_id_" && index.primary));
    assert!(detail.ddl.contains("createCollection"));
    assert!(detail.ddl.contains("createIndex"));

    let found = run(
        &driver,
        r#"{"collection":"pedidos","filter":{"estado":"pendiente"}}"#,
    )
    .await;
    assert_eq!(found["type"], "documents");
    assert_eq!(found["hasMore"], false);
    assert_eq!(found["documents"].as_array().unwrap().len(), 1);
    assert_eq!(found["documents"][0]["cliente"], "Ana");
    assert_eq!(found["edit"]["engine"], "mongo");
    assert_eq!(found["edit"]["database"], database);
    assert_eq!(found["edit"]["collection"], "pedidos");

    let sorted = run(
        &driver,
        r#"{"operation":"find","collection":"pedidos","sort":{"total":-1},"projection":{"_id":0,"cliente":1,"total":1}}"#,
    )
    .await;
    let docs = sorted["documents"].as_array().unwrap();
    assert_eq!(docs.len(), 2);
    assert_eq!(docs[0]["cliente"], "Luis");
    assert_eq!(docs[1]["cliente"], "Ana");
    assert!(docs[0].get("_id").is_none());

    let paged = driver
        .execute_query(
            r#"{"operation":"find","collection":"pedidos","sort":{"total":1}}"#,
            0,
            1,
        )
        .await
        .unwrap();
    let paged = serde_json::to_value(paged).unwrap();
    assert_eq!(paged["hasMore"], true);
    assert_eq!(paged["documents"].as_array().unwrap().len(), 1);
    let second = driver
        .execute_query(
            r#"{"operation":"find","collection":"pedidos","sort":{"total":1}}"#,
            1,
            1,
        )
        .await
        .unwrap();
    let second = serde_json::to_value(second).unwrap();
    assert_eq!(second["hasMore"], false);
    assert_eq!(second["documents"].as_array().unwrap().len(), 1);

    let count = run(
        &driver,
        r#"{"operation":"countDocuments","collection":"pedidos","filter":{"total":{"$gte":15}}}"#,
    )
    .await;
    assert_eq!(count["type"], "table");
    assert_eq!(count["columns"][0]["name"], "count");
    assert_eq!(count["rows"][0][0], json!({"kind":"number","value":"1"}));

    let distinct = run(
        &driver,
        r#"{"operation":"distinct","collection":"pedidos","field":"estado"}"#,
    )
    .await;
    assert_eq!(distinct["type"], "table");
    assert_eq!(distinct["columns"][0]["name"], "estado");
    let values: Vec<Value> = distinct["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row[0].clone())
        .collect();
    assert!(values.contains(&json!({"kind":"text","value":"pendiente"})));
    assert!(values.contains(&json!({"kind":"null"})));

    let grouped = run(
        &driver,
        r#"{"operation":"aggregate","collection":"pedidos","pipeline":[{"$group":{"_id":null,"total":{"$sum":"$total"},"n":{"$sum":1}}}]}"#,
    )
    .await;
    assert_eq!(grouped["type"], "documents");
    assert!(grouped.get("edit").is_none() || grouped["edit"].is_null());
    let rows = grouped["documents"].as_array().unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["n"], 2);
    assert!((rows[0]["total"].as_f64().unwrap() - 32.5).abs() < 0.001);

    let aggregate_page = driver
        .execute_query(
            r#"{"operation":"aggregate","collection":"pedidos","pipeline":[{"$sort":{"total":1}}]}"#,
            0,
            1,
        )
        .await
        .unwrap();
    let aggregate_page = serde_json::to_value(aggregate_page).unwrap();
    assert_eq!(aggregate_page["hasMore"], true);
    assert_eq!(aggregate_page["documents"].as_array().unwrap().len(), 1);
    let aggregate_next = driver
        .execute_query(
            r#"{"operation":"aggregate","collection":"pedidos","pipeline":[{"$sort":{"total":1}}]}"#,
            1,
            1,
        )
        .await
        .unwrap();
    let aggregate_next = serde_json::to_value(aggregate_next).unwrap();
    assert_eq!(aggregate_next["hasMore"], false);
    assert_eq!(aggregate_next["documents"][0]["cliente"], "Luis");

    let updated = run(
        &driver,
        r#"{"operation":"updateMany","collection":"pedidos","filter":{"cliente":"Ana"},"update":{"$set":{"estado":"pagado"},"$inc":{"total":2.5}}}"#,
    )
    .await;
    assert_eq!(updated["type"], "table");
    assert_eq!(updated["affected"], 1);
    let found = run(
        &driver,
        r#"{"operation":"find","collection":"pedidos","filter":{"cliente":"Ana"}}"#,
    )
    .await;
    assert_eq!(found["documents"][0]["estado"], "pagado");
    assert_eq!(found["documents"][0]["total"], 15.0);

    let removed = run(
        &driver,
        r#"{"operation":"deleteMany","collection":"pedidos","filter":{"cliente":"Luis"}}"#,
    )
    .await;
    assert_eq!(removed["type"], "table");
    assert_eq!(removed["affected"], 1);
    let remaining = run(
        &driver,
        r#"{"operation":"countDocuments","collection":"pedidos"}"#,
    )
    .await;
    assert_eq!(
        remaining["rows"][0][0],
        json!({"kind":"number","value":"1"})
    );

    assert_eq!(
        run(
            &driver,
            r#"{"operation":"deleteMany","collection":"pedidos","filter":{}}"#,
        )
        .await["affected"],
        1
    );
    driver.disconnect().await;
}

#[tokio::test]
async fn mongo_soporta_base_por_consulta_y_valida_entradas() {
    if !enabled() {
        eprintln!("Prueba de integración MongoDB omitida: define NAUTILUSDB_MONGO_TEST=1.");
        return;
    }
    let primary = unique_database("principal");
    let secondary = unique_database("secundaria");
    let driver = mongo_driver(&primary, false).await;

    let inserted = run(
        &driver,
        &format!(
            r#"{{"operation":"insertOne","database":"{secondary}","collection":"pedidos","document":{{"cliente":"Marta","total":30}}}}"#
        ),
    )
    .await;
    assert_eq!(inserted["affected"], 1);

    let in_primary = run(
        &driver,
        r#"{"operation":"countDocuments","collection":"pedidos"}"#,
    )
    .await;
    assert_eq!(
        in_primary["rows"][0][0],
        json!({"kind":"number","value":"0"})
    );
    let in_secondary = run(
        &driver,
        &format!(r#"{{"operation":"find","database":"{secondary}","collection":"pedidos"}}"#),
    )
    .await;
    assert_eq!(in_secondary["documents"].as_array().unwrap().len(), 1);
    assert_eq!(in_secondary["edit"]["database"], secondary);
    assert_eq!(
        run(
            &driver,
            &format!(
                r#"{{"operation":"deleteMany","database":"{secondary}","collection":"pedidos","filter":{{}}}}"#
            ),
        )
        .await["affected"],
        1
    );

    let cases = [
        (
            r#"{"operation":"find"}"#,
            "Indica \"collection\" en la consulta.",
        ),
        (
            r#"{"operation":"desconocida","collection":"pedidos"}"#,
            "Operación MongoDB no admitida: \"desconocida\". Usa find, aggregate, countDocuments, distinct, insertOne, updateMany o deleteMany.",
        ),
        (
            r#"{"operation":"aggregate","collection":"pedidos"}"#,
            "Indica el pipeline de agregación en \"pipeline\".",
        ),
        (
            r#"{"operation":"aggregate","collection":"pedidos","pipeline":{}}"#,
            "El pipeline de agregación debe ser una lista JSON.",
        ),
        (
            r#"{"operation":"distinct","collection":"pedidos"}"#,
            "Indica el campo para distinct en \"field\".",
        ),
        (
            r#"{"operation":"insertOne","collection":"pedidos"}"#,
            "Indica el documento a insertar en \"document\".",
        ),
        (
            r#"{"operation":"updateMany","collection":"pedidos","update":{}}"#,
            "La actualización no puede estar vacía.",
        ),
        (
            r#"{"operation":"deleteMany","collection":"pedidos","filter":[]}"#,
            "Filtro de MongoDB no válido.",
        ),
    ];
    for (query, expected) in cases {
        let error = match driver.execute_query(query, 0, 100).await {
            Err(error) => error,
            Ok(_) => panic!("la consulta no fue rechazada: {query}"),
        };
        assert_eq!(invalid_message(error), expected);
    }

    let read_only = mongo_driver(&primary, true).await;
    let error = match read_only
        .execute_query(
            r#"{"operation":"insertOne","collection":"pedidos","document":{"cliente":"Ana"}}"#,
            0,
            100,
        )
        .await
    {
        Err(error) => error,
        Ok(_) => panic!("insertOne debió rechazarse en solo lectura."),
    };
    assert_eq!(
        invalid_message(error),
        "El perfil está en modo solo lectura; la edición está deshabilitada."
    );
    read_only.disconnect().await;
    driver.disconnect().await;
}
