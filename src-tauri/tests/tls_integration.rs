use std::{env, path::PathBuf};

use nautilusdb_lib::{
    drivers::connect,
    error::AppError,
    profiles::{ConnectionProfile, Engine, SslMode},
};

fn enabled() -> bool {
    env::var("NAUTILUSDB_TLS_TEST").ok().as_deref() == Some("1")
}

fn dir() -> PathBuf {
    env::var("NAUTILUSDB_TLS_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("tls-certs"))
}

fn file(name: &str) -> String {
    dir().join(name).display().to_string()
}

fn passphrase() -> String {
    env::var("NAUTILUSDB_TLS_PASSPHRASE").unwrap_or_else(|_| "nautilus-tls-test".into())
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

fn profile(engine: Engine, port: u16, user: &str, database: &str) -> ConnectionProfile {
    ConnectionProfile {
        id: format!("tls-it-{}", engine_name(engine)),
        name: format!("TLS IT {}", engine_name(engine)),
        engine,
        host: env::var("NAUTILUSDB_TLS_HOST").unwrap_or_else(|_| "127.0.0.1".into()),
        port,
        database: database.into(),
        user: user.into(),
        ssl_mode: SslMode::VerifyFull,
        tls_ca_path: file("ca.crt"),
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

fn with_mtls(mut base: ConnectionProfile) -> ConnectionProfile {
    base.tls_client_cert_path = file("client.crt");
    base.tls_client_key_path = file("client-encrypted.key");
    base
}

async fn check(
    profile: &ConnectionProfile,
    password: Option<&str>,
    tls_passphrase: Option<&str>,
) -> Result<(), AppError> {
    let driver = connect(profile, password, None, tls_passphrase).await?;
    let result = driver.ping().await;
    driver.disconnect().await;
    result
}

#[tokio::test]
async fn postgresql_conecta_con_ca_personalizada_y_mtls() {
    if !enabled() {
        eprintln!("Prueba de integración TLS PostgreSQL omitida: define NAUTILUSDB_TLS_TEST=1.");
        return;
    }
    let port = port("NAUTILUSDB_TLS_POSTGRES_PORT", 55432);
    let ca = profile(Engine::Postgresql, port, "ca_user", "postgres");
    check(&ca, Some("cappass"), None).await.unwrap();

    let mut no_ca = ca.clone();
    no_ca.tls_ca_path.clear();
    assert!(check(&no_ca, Some("cappass"), None).await.is_err());

    let mtls = with_mtls(profile(Engine::Postgresql, port, "mtls_user", "postgres"));
    check(&mtls, Some("mtlspass"), Some(&passphrase()))
        .await
        .unwrap();

    let mut without_cert = mtls.clone();
    without_cert.tls_client_cert_path.clear();
    without_cert.tls_client_key_path.clear();
    assert!(check(&without_cert, Some("mtlspass"), None).await.is_err());

    let error = check(&mtls, Some("mtlspass"), Some("incorrecta"))
        .await
        .unwrap_err();
    assert_eq!(
        error.detail(),
        "No se pudo descifrar la clave privada; revisa la passphrase de la clave de cliente."
    );
}

#[tokio::test]
async fn mariadb_conecta_con_ca_personalizada_y_mtls() {
    if !enabled() {
        eprintln!("Prueba de integración TLS MariaDB omitida: define NAUTILUSDB_TLS_TEST=1.");
        return;
    }
    let port = port("NAUTILUSDB_TLS_MYSQL_PORT", 53306);
    let ca = profile(Engine::Mariadb, port, "ca_user", "tlsdb");
    check(&ca, Some("cappass"), None).await.unwrap();

    let mut no_ca = ca.clone();
    no_ca.tls_ca_path.clear();
    assert!(check(&no_ca, Some("cappass"), None).await.is_err());

    let mtls = with_mtls(profile(Engine::Mariadb, port, "mtls_user", "tlsdb"));
    check(&mtls, Some("mtlspass"), Some(&passphrase()))
        .await
        .unwrap();

    let mut without_cert = mtls.clone();
    without_cert.tls_client_cert_path.clear();
    without_cert.tls_client_key_path.clear();
    assert!(check(&without_cert, Some("mtlspass"), None).await.is_err());
}

#[tokio::test]
async fn mongodb_conecta_con_ca_personalizada_y_mtls() {
    if !enabled() {
        eprintln!("Prueba de integración TLS MongoDB omitida: define NAUTILUSDB_TLS_TEST=1.");
        return;
    }
    let port = port("NAUTILUSDB_TLS_MONGO_PORT", 57017);
    let ca = profile(Engine::Mongodb, port, "", "admin");
    check(&ca, None, None).await.unwrap();

    let mut no_ca = ca.clone();
    no_ca.tls_ca_path.clear();
    assert!(check(&no_ca, None, None).await.is_err());

    let mtls = with_mtls(profile(Engine::Mongodb, port, "", "admin"));
    check(&mtls, None, Some(&passphrase())).await.unwrap();

    let mut without_hostname = ca.clone();
    without_hostname.tls_verify_hostname = false;
    let error = check(&without_hostname, None, None).await.unwrap_err();
    assert!(matches!(error, AppError::Invalid(_)), "{error:?}");
    assert!(error
        .detail()
        .contains("MongoDB no permite desactivar la verificación del nombre del host"));
}

#[tokio::test]
async fn redis_conecta_con_ca_personalizada_y_mtls() {
    if !enabled() {
        eprintln!("Prueba de integración TLS Redis omitida: define NAUTILUSDB_TLS_TEST=1.");
        return;
    }
    let port = port("NAUTILUSDB_TLS_REDIS_PORT", 56379);
    let ca = profile(Engine::Redis, port, "", "0");
    check(&ca, None, None).await.unwrap();

    let mut no_ca = ca.clone();
    no_ca.tls_ca_path.clear();
    assert!(check(&no_ca, None, None).await.is_err());

    let mtls = with_mtls(profile(Engine::Redis, port, "", "0"));
    check(&mtls, None, Some(&passphrase())).await.unwrap();

    let mut without_hostname = ca.clone();
    without_hostname.tls_verify_hostname = false;
    check(&without_hostname, None, None).await.unwrap();
}
