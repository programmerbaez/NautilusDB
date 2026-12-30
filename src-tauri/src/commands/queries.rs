use std::{sync::Arc, time::Duration};

use tauri::State;

use crate::{
    drivers::DatabaseDriver,
    error::{AppError, Result},
    query::QueryResult,
    state::AppState,
};

async fn driver(state: &AppState, id: &str) -> Result<Arc<dyn DatabaseDriver>> {
    state
        .active
        .lock()
        .await
        .get(id)
        .cloned()
        .ok_or_else(|| AppError::Invalid("La conexión está cerrada.".into()))
}

#[tauri::command]
pub async fn execute_query(
    state: State<'_, AppState>,
    id: String,
    query: String,
    page: usize,
) -> Result<QueryResult> {
    let driver = driver(&state, &id).await?;
    tokio::time::timeout(Duration::from_secs(60), driver.execute_query(&query, page))
        .await
        .map_err(|_| AppError::Driver("La consulta superó los 60 segundos.".into()))?
}

#[tauri::command]
pub async fn default_query(
    state: State<'_, AppState>,
    id: String,
    schema: String,
    name: String,
) -> Result<String> {
    driver(&state, &id).await?.default_query(&schema, &name).await
}

const MAX_SCRIPT: u64 = 50 * 1024 * 1024;

#[tauri::command]
pub async fn import_sql(state: State<'_, AppState>, id: String, path: String) -> Result<u64> {
    let driver = driver(&state, &id).await?;
    let unreadable = |e: std::io::Error| AppError::Invalid(format!("No se pudo leer el archivo: {e}"));
    if std::fs::metadata(&path).map_err(unreadable)?.len() > MAX_SCRIPT {
        return Err(AppError::Invalid("El archivo supera los 50 MB.".into()));
    }
    let script = std::fs::read_to_string(&path).map_err(unreadable)?;
    driver.run_script(&script).await
}
