mod postgres;

use std::sync::Arc;

use async_trait::async_trait;
use serde::Serialize;

use crate::{
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine},
};

#[derive(Serialize)]
pub struct DbObject {
    pub schema: String,
    pub name: String,
    pub kind: String,
}

/// `get_schema` y `execute_query` se añaden en la Fase 2.
#[async_trait]
pub trait DatabaseDriver: Send + Sync {
    async fn ping(&self) -> Result<()>;
    async fn list_objects(&self) -> Result<Vec<DbObject>>;
    async fn disconnect(&self);
}

pub async fn connect(
    profile: &ConnectionProfile,
    password: Option<&str>,
) -> Result<Arc<dyn DatabaseDriver>> {
    match profile.engine {
        Engine::Postgresql => Ok(Arc::new(
            postgres::PostgresDriver::connect(profile, password).await?,
        )),
        _ => Err(AppError::Invalid("Este motor aún no está disponible.".into())),
    }
}
