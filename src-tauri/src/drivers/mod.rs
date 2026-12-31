mod mongo;
mod mysql;
mod postgres;
mod redis_kv;
mod sqlite;

use std::{sync::Arc, time::Duration};

use async_trait::async_trait;
use serde::Serialize;

use crate::{
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine},
    query::QueryResult,
    ssh::Tunnel,
};

#[derive(Serialize)]
pub struct DbObject {
    pub schema: String,
    pub name: String,
    pub kind: String,
}

#[async_trait]
pub trait DatabaseDriver: Send + Sync {
    async fn ping(&self) -> Result<()>;
    async fn list_objects(&self) -> Result<Vec<DbObject>>;
    async fn execute_query(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
    ) -> Result<QueryResult>;
    /// Consulta inicial al abrir un objeto del explorador.
    async fn default_query(&self, schema: &str, name: &str) -> Result<String>;
    /// Ejecuta un script con varias sentencias y devuelve las filas afectadas.
    async fn run_script(&self, _script: &str) -> Result<u64> {
        Err(AppError::Invalid(
            "Este motor no importa archivos .sql.".into(),
        ))
    }
    async fn disconnect(&self);
}

pub async fn connect(
    profile: &ConnectionProfile,
    password: Option<&str>,
    ssh_secret: Option<&str>,
) -> Result<Arc<dyn DatabaseDriver>> {
    let mut target = profile.clone();
    let tunnel = match &profile.ssh {
        Some(ssh) => {
            let tunnel = Tunnel::open(ssh, ssh_secret, &profile.host, profile.port).await?;
            target.host = "127.0.0.1".into();
            target.port = tunnel.local_port;
            Some(tunnel)
        }
        None => None,
    };
    let attempt = async {
        let driver: Arc<dyn DatabaseDriver> = match target.engine {
            Engine::Postgresql => {
                Arc::new(postgres::PostgresDriver::connect(&target, password).await?)
            }
            Engine::Mariadb => Arc::new(mysql::MySqlDriver::connect(&target, password).await?),
            Engine::Mongodb => Arc::new(mongo::MongoDriver::connect(&target, password)?),
            Engine::Sqlite => Arc::new(sqlite::SqliteDriver::connect(&target).await?),
            Engine::Redis => Arc::new(redis_kv::RedisDriver::connect(&target, password).await?),
        };
        Ok::<_, AppError>(driver)
    };
    let driver = tokio::time::timeout(Duration::from_secs(15), attempt)
        .await
        .map_err(|_| AppError::Timeout("Tiempo de conexión agotado tras 15 segundos.".into()))??;
    Ok(match tunnel {
        Some(tunnel) => Arc::new(Tunneled {
            driver,
            _tunnel: tunnel,
        }),
        None => driver,
    })
}

/// Mantiene vivo el túnel mientras exista el driver.
struct Tunneled {
    driver: Arc<dyn DatabaseDriver>,
    _tunnel: Tunnel,
}

#[async_trait]
impl DatabaseDriver for Tunneled {
    async fn ping(&self) -> Result<()> {
        self.driver.ping().await
    }
    async fn list_objects(&self) -> Result<Vec<DbObject>> {
        self.driver.list_objects().await
    }
    async fn execute_query(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
    ) -> Result<QueryResult> {
        self.driver.execute_query(query, page, page_size).await
    }
    async fn default_query(&self, schema: &str, name: &str) -> Result<String> {
        self.driver.default_query(schema, name).await
    }
    async fn run_script(&self, script: &str) -> Result<u64> {
        self.driver.run_script(script).await
    }
    async fn disconnect(&self) {
        self.driver.disconnect().await;
    }
}
