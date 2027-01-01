use tauri::{AppHandle, State};

use super::queries::driver;
use crate::{
    diagnostics,
    edit::{EditOutcome, EditValue},
    error::{AppError, Result},
    log_event, profiles,
    query::Cell,
    state::AppState,
};

fn ensure_writable(app: &AppHandle, id: &str) -> Result<()> {
    let found = profiles::load(app)?
        .into_iter()
        .find(|profile| profile.id == id);
    match found {
        Some(profile) if profile.read_only => Err(AppError::ReadOnly(
            "El perfil está en modo solo lectura; la edición está deshabilitada.".into(),
        )),
        _ => Ok(()),
    }
}

fn log_result(event: &str, profile_id: &str, result: &Result<EditOutcome>) {
    match result {
        Ok(outcome) => log_event!(
            log::Level::Info,
            "row_edited",
            "operation" => event,
            "profile_id" => profile_id,
            "affected" => outcome.affected,
            "ok" => true,
        ),
        Err(error) => {
            log_event!(
                log::Level::Warn,
                "row_edit_failed",
                "operation" => event,
                "profile_id" => profile_id,
                "ok" => false,
                "code" => error.code().as_str(),
            );
            diagnostics::record_error(event, error);
        }
    }
}

#[tauri::command]
pub async fn update_row(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    schema: String,
    table: String,
    keys: Vec<EditValue>,
    changes: Vec<EditValue>,
) -> Result<EditOutcome> {
    let result = async {
        ensure_writable(&app, &id)?;
        let affected = driver(&state, &id)
            .await?
            .update_row(&schema, &table, keys, changes)
            .await?;
        Ok(EditOutcome { affected })
    }
    .await;
    log_result("update_row", &id, &result);
    result
}

#[tauri::command]
pub async fn insert_row(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    schema: String,
    table: String,
    values: Vec<EditValue>,
) -> Result<EditOutcome> {
    let result = async {
        ensure_writable(&app, &id)?;
        let affected = driver(&state, &id)
            .await?
            .insert_row(&schema, &table, values)
            .await?;
        Ok(EditOutcome { affected })
    }
    .await;
    log_result("insert_row", &id, &result);
    result
}

#[tauri::command]
pub async fn delete_row(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    schema: String,
    table: String,
    keys: Vec<EditValue>,
) -> Result<EditOutcome> {
    let result = async {
        ensure_writable(&app, &id)?;
        let affected = driver(&state, &id)
            .await?
            .delete_row(&schema, &table, keys)
            .await?;
        Ok(EditOutcome { affected })
    }
    .await;
    log_result("delete_row", &id, &result);
    result
}

#[tauri::command]
pub async fn insert_document(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    database: String,
    collection: String,
    document: String,
) -> Result<EditOutcome> {
    let result = async {
        ensure_writable(&app, &id)?;
        let affected = driver(&state, &id)
            .await?
            .insert_document(&database, &collection, &document)
            .await?;
        Ok(EditOutcome { affected })
    }
    .await;
    log_result("insert_document", &id, &result);
    result
}

#[tauri::command]
pub async fn update_document(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    database: String,
    collection: String,
    document_id: String,
    document: String,
) -> Result<EditOutcome> {
    let result = async {
        ensure_writable(&app, &id)?;
        let affected = driver(&state, &id)
            .await?
            .update_document(&database, &collection, &document_id, &document)
            .await?;
        Ok(EditOutcome { affected })
    }
    .await;
    log_result("update_document", &id, &result);
    result
}

#[tauri::command]
pub async fn delete_document(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    database: String,
    collection: String,
    document_id: String,
) -> Result<EditOutcome> {
    let result = async {
        ensure_writable(&app, &id)?;
        let affected = driver(&state, &id)
            .await?
            .delete_document(&database, &collection, &document_id)
            .await?;
        Ok(EditOutcome { affected })
    }
    .await;
    log_result("delete_document", &id, &result);
    result
}

#[tauri::command]
pub async fn redis_edit(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    key: String,
    action: String,
    field: Option<String>,
    value: Option<Cell>,
) -> Result<EditOutcome> {
    let result = async {
        ensure_writable(&app, &id)?;
        let affected = driver(&state, &id)
            .await?
            .redis_edit(&key, &action, field.as_deref(), value.as_ref())
            .await?;
        Ok(EditOutcome { affected })
    }
    .await;
    log_result("redis_edit", &id, &result);
    result
}
