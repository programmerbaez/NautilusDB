use std::{
    collections::BTreeSet,
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};

use nautilusdb_lib::{
    drivers::{connect, DatabaseDriver},
    error::AppError,
    profiles::{ConnectionProfile, Engine, SslMode},
    query::Cell,
};
use serde_json::{json, Value};

fn enabled() -> bool {
    std::env::var("NAUTILUSDB_REDIS_TEST").ok().as_deref() == Some("1")
}

fn prefix(tag: &str) -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    format!("nautilus:it:{tag}:{nanos}")
}

fn quote(key: &str) -> String {
    format!("\"{}\"", key.replace('\\', "\\\\").replace('"', "\\\""))
}

async fn redis_driver() -> Arc<dyn DatabaseDriver> {
    let host = std::env::var("NAUTILUSDB_REDIS_HOST").unwrap_or_else(|_| "127.0.0.1".into());
    let port = std::env::var("NAUTILUSDB_REDIS_PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(6379);
    let profile = ConnectionProfile {
        id: "redis-it".into(),
        name: "Redis IT".into(),
        engine: Engine::Redis,
        host,
        port,
        database: "0".into(),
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

async fn cleanup(driver: &Arc<dyn DatabaseDriver>, keys: &[String]) {
    for chunk in keys.chunks(100) {
        let mut query = String::from("DEL");
        for key in chunk {
            query.push(' ');
            query.push_str(&quote(key));
        }
        let _ = driver.execute_query(&query, 0, 100).await;
    }
}

#[tokio::test]
async fn redis_scan_pagina_y_busca_sin_corte_de_500() {
    if !enabled() {
        eprintln!("Prueba de integración Redis omitida: define NAUTILUSDB_REDIS_TEST=1.");
        return;
    }
    let driver = redis_driver().await;
    driver.ping().await.unwrap();
    let prefix = prefix("scan");
    let needle = format!("{prefix}:aguja");
    let mut keys = Vec::with_capacity(522);
    keys.push(needle.clone());
    assert_eq!(
        run(&driver, &format!("SET {} \"aguja\"", quote(&needle))).await["documents"],
        json!(["OK"])
    );
    for index in 0..520 {
        let key = format!("{prefix}:bulk:{index:03}");
        assert_eq!(
            run(&driver, &format!("SET {} \"valor {index}\"", quote(&key))).await["documents"],
            json!(["OK"])
        );
        keys.push(key);
    }

    let mut cursor = "0".to_string();
    let mut found = BTreeSet::new();
    let mut pages = 0;
    loop {
        let page = driver
            .redis_scan(&cursor, Some(&prefix), 137)
            .await
            .unwrap();
        assert_eq!(page.database, 0);
        for key in page.keys {
            assert!(key.starts_with(&prefix), "clave ajena: {key}");
            assert!(found.insert(key), "clave duplicada en SCAN");
        }
        cursor = page.cursor;
        pages += 1;
        if page.has_more {
            assert_ne!(cursor, "0");
        } else {
            assert_eq!(cursor, "0");
            break;
        }
    }
    assert!(pages > 1, "SCAN debe recorrer varias páginas");
    assert_eq!(found.len(), 521);
    assert!(found.contains(&needle));

    let search = driver
        .redis_scan("0", Some(&format!("{prefix}:aguja")), 200)
        .await
        .unwrap();
    assert!(search.keys.contains(&needle));
    assert!(search.keys.iter().all(|key| key.contains("aguja")));
    assert!(!search.has_more);
    assert_eq!(search.database, 0);

    let schemas = driver.list_schemas().await.unwrap();
    assert_eq!(schemas, vec!["db0"]);
    let objects = driver.list_objects_in_schema("db0").await.unwrap();
    assert!(objects
        .iter()
        .any(|object| object.schema == "db0" && object.name == needle && object.kind == "key"));
    let detail = driver.describe_object("db0", &needle).await.unwrap();
    assert_eq!(detail.kind, "key");
    assert_eq!(detail.object_type.as_deref(), Some("string"));
    assert_eq!(detail.columns[0].name, "tipo");
    assert_eq!(detail.columns[0].type_name, "string");
    assert!(detail.columns.iter().any(|column| column.name == "ttl"));
    assert!(detail.ddl.contains("TYPE"));

    let invalid = driver
        .redis_scan("no-es-cursor", None, 200)
        .await
        .unwrap_err();
    assert_eq!(invalid_message(invalid), "Cursor de SCAN no válido.");

    let listed: Vec<String> = driver
        .list_objects()
        .await
        .unwrap()
        .into_iter()
        .map(|object| object.name)
        .filter(|name| name.starts_with(&prefix))
        .collect();
    assert_eq!(listed.len(), 521);
    assert!(listed.contains(&needle));

    cleanup(&driver, &keys).await;
    driver.disconnect().await;
}

#[tokio::test]
async fn redis_tipos_escritura_edicion_y_bloqueantes() {
    if !enabled() {
        eprintln!("Prueba de integración Redis omitida: define NAUTILUSDB_REDIS_TEST=1.");
        return;
    }
    let driver = redis_driver().await;
    let prefix = prefix("tipos");
    let string = format!("{prefix}:string");
    let hash = format!("{prefix}:hash");
    let list = format!("{prefix}:list");
    let set = format!("{prefix}:set");
    let zset = format!("{prefix}:zset");
    let stream = format!("{prefix}:stream");
    let counter = format!("{prefix}:counter");

    assert_eq!(
        run(&driver, &format!("SET {} \"hola mundo\"", quote(&string))).await["documents"],
        json!(["OK"])
    );
    let got = run(&driver, &format!("GET {}", quote(&string))).await;
    assert_eq!(got["documents"], json!(["hola mundo"]));
    assert_eq!(got["edit"]["engine"], "redis");
    assert_eq!(got["edit"]["key"], string);
    assert_eq!(got["edit"]["kind"], "string");
    assert_eq!(
        run(&driver, &format!("TYPE {}", quote(&string))).await["documents"],
        json!(["string"])
    );

    assert_eq!(
        run(
            &driver,
            &format!("HSET {} campo valor otro dos", quote(&hash))
        )
        .await["documents"],
        json!([2])
    );
    let hash_reply = run(&driver, &format!("HGETALL {}", quote(&hash))).await;
    assert_eq!(hash_reply["edit"]["kind"], "hash");
    let mut hash_docs: Vec<String> =
        serde_json::from_value(hash_reply["documents"].clone()).unwrap();
    hash_docs.sort();
    assert_eq!(hash_docs, vec!["campo", "dos", "otro", "valor"]);

    assert_eq!(
        run(&driver, &format!("LPUSH {} uno", quote(&list))).await["documents"],
        json!([1])
    );
    assert_eq!(
        run(&driver, &format!("RPUSH {} dos", quote(&list))).await["documents"],
        json!([2])
    );
    let list_reply = run(&driver, &format!("LRANGE {} 0 -1", quote(&list))).await;
    assert_eq!(list_reply["documents"], json!(["uno", "dos"]));
    assert_eq!(list_reply["edit"]["kind"], "list");

    assert_eq!(
        run(&driver, &format!("SADD {} web movil", quote(&set))).await["documents"],
        json!([2])
    );
    let set_reply = run(&driver, &format!("SMEMBERS {}", quote(&set))).await;
    assert_eq!(set_reply["edit"]["kind"], "set");
    let mut members: Vec<String> = serde_json::from_value(set_reply["documents"].clone()).unwrap();
    members.sort();
    assert_eq!(members, vec!["movil", "web"]);

    assert_eq!(
        run(&driver, &format!("ZADD {} 10 ana 20 luis", quote(&zset))).await["documents"],
        json!([2])
    );
    let zset_reply = run(&driver, &format!("ZRANGE {} 0 -1 WITHSCORES", quote(&zset))).await;
    assert_eq!(zset_reply["edit"]["kind"], "zset");
    assert_eq!(zset_reply["documents"], json!(["ana", "10", "luis", "20"]));

    let added = run(
        &driver,
        &format!("XADD {} * tipo pedido total 10", quote(&stream)),
    )
    .await;
    assert!(added["documents"][0]
        .as_str()
        .is_some_and(|id| id.contains('-')));
    run(
        &driver,
        &format!("XADD {} * tipo pago total 25", quote(&stream)),
    )
    .await;
    let stream_reply = run(&driver, &format!("XRANGE {} - + COUNT 100", quote(&stream))).await;
    assert_eq!(stream_reply["edit"]["kind"], "stream");
    assert_eq!(stream_reply["documents"].as_array().unwrap().len(), 2);
    assert_eq!(
        stream_reply["documents"][0][1],
        json!(["tipo", "pedido", "total", "10"])
    );
    let second_page = driver
        .execute_query(&format!("XRANGE {} - + COUNT 100", quote(&stream)), 1, 1)
        .await
        .unwrap();
    let second_page = serde_json::to_value(second_page).unwrap();
    assert_eq!(second_page["hasMore"], false);
    assert_eq!(second_page["documents"].as_array().unwrap().len(), 1);
    assert_eq!(
        second_page["documents"][0][1],
        json!(["tipo", "pago", "total", "25"])
    );

    let edited = driver
        .redis_edit(&string, "set", None, Some(&Cell::text("editado")))
        .await
        .unwrap();
    assert_eq!(edited, 1);
    assert_eq!(
        run(&driver, &format!("GET {}", quote(&string))).await["documents"],
        json!(["editado"])
    );
    assert_eq!(
        driver
            .redis_edit(&hash, "hset", Some("ciudad"), Some(&Cell::text("Lima")))
            .await
            .unwrap(),
        1
    );
    let hash_reply = run(&driver, &format!("HGETALL {}", quote(&hash))).await;
    let hash_docs: Vec<String> = serde_json::from_value(hash_reply["documents"].clone()).unwrap();
    assert!(hash_docs.contains(&"ciudad".to_string()));
    assert!(hash_docs.contains(&"Lima".to_string()));
    assert_eq!(
        driver
            .redis_edit(&hash, "hdel", Some("ciudad"), None)
            .await
            .unwrap(),
        1
    );
    assert_eq!(
        driver
            .redis_edit(&hash, "hdel", Some("ciudad"), None)
            .await
            .unwrap(),
        0
    );
    assert_eq!(
        driver.redis_edit(&hash, "del", None, None).await.unwrap(),
        1
    );
    assert_eq!(
        driver.redis_edit(&hash, "del", None, None).await.unwrap(),
        0
    );
    assert_eq!(
        run(&driver, &format!("TYPE {}", quote(&hash))).await["documents"],
        json!(["none"])
    );

    assert_eq!(
        run(&driver, &format!("INCR {}", quote(&counter))).await["documents"],
        json!([1])
    );
    assert_eq!(
        run(&driver, &format!("INCR {}", quote(&counter))).await["documents"],
        json!([2])
    );
    assert_eq!(
        run(&driver, &format!("EXPIRE {} 60", quote(&counter))).await["documents"],
        json!([1])
    );
    assert_eq!(
        run(&driver, &format!("DEL {}", quote(&counter))).await["documents"],
        json!([1])
    );

    let blocked = [
        (String::from("SELECT 1"), "SELECT"),
        (format!("BLPOP {} 0", quote(&list)), "BLPOP"),
        (String::from("SUBSCRIBE canal"), "SUBSCRIBE"),
        (String::from("MONITOR"), "MONITOR"),
        (
            format!("XREAD BLOCK 0 STREAMS {} $", quote(&stream)),
            "XREAD",
        ),
    ];
    for (command, name) in blocked {
        let error = match driver.execute_query(&command, 0, 100).await {
            Err(error) => error,
            Ok(_) => panic!("{name} no fue rechazado."),
        };
        assert_eq!(
            invalid_message(error),
            format!("{name} no está permitido en el editor.")
        );
    }
    let read_stream = run(&driver, &format!("XREAD STREAMS {} 0-0", quote(&stream))).await;
    assert_eq!(read_stream["documents"].as_array().unwrap().len(), 1);

    cleanup(&driver, &[string, list, set, zset, stream, counter]).await;
    driver.disconnect().await;
}

#[tokio::test]
async fn redis_select_cambia_de_base_sin_bloquear_la_conexion() {
    if !enabled() {
        eprintln!("Prueba de integración Redis omitida: define NAUTILUSDB_REDIS_TEST=1.");
        return;
    }
    let driver = redis_driver().await;
    let prefix = prefix("select");
    let db0_key = format!("{prefix}:db0");
    let db14_key = format!("{prefix}:db14");
    assert_eq!(
        run(&driver, &format!("SET {} \"cero\"", quote(&db0_key))).await["documents"],
        json!(["OK"])
    );

    driver.redis_select_database(14).await.unwrap();
    let in_14 = driver.redis_scan("0", Some(&prefix), 200).await.unwrap();
    assert_eq!(in_14.database, 14);
    assert!(in_14.keys.is_empty());
    assert_eq!(
        run(&driver, &format!("SET {} \"catorce\"", quote(&db14_key))).await["documents"],
        json!(["OK"])
    );
    let got_14 = run(&driver, &format!("GET {}", quote(&db14_key))).await;
    assert_eq!(got_14["documents"], json!(["catorce"]));
    assert_eq!(
        run(&driver, &format!("GET {}", quote(&db0_key))).await["documents"],
        json!([Value::Null])
    );

    let invalid = driver.redis_select_database(-1).await.unwrap_err();
    assert_eq!(
        invalid_message(invalid),
        "La base de Redis debe ser un número positivo."
    );

    driver.redis_select_database(0).await.unwrap();
    let in_0 = driver.redis_scan("0", Some(&prefix), 200).await.unwrap();
    assert_eq!(in_0.database, 0);
    assert_eq!(in_0.keys, vec![db0_key.clone()]);
    let got_0 = run(&driver, &format!("GET {}", quote(&db0_key))).await;
    assert_eq!(got_0["documents"], json!(["cero"]));
    assert_eq!(
        run(&driver, &format!("GET {}", quote(&db14_key))).await["documents"],
        json!([Value::Null])
    );

    cleanup(&driver, &[db0_key]).await;
    driver.redis_select_database(14).await.unwrap();
    cleanup(&driver, &[db14_key]).await;
    driver.redis_select_database(0).await.unwrap();
    driver.disconnect().await;
}
