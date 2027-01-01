use std::time::Instant;

use tauri::{AppHandle, State};

use super::queries::{driver, profile_for};
use crate::{
    diagnostics,
    error::{AppError, Result},
    log_event,
    query::Cell,
    readonly,
    state::AppState,
    transfer::{ExportPayload, ImportOutcome, TableColumn},
};

const MAX_IMPORT_FILE: u64 = 50 * 1024 * 1024;
const MAX_IMPORT_ROWS: usize = 500_000;

#[tauri::command]
pub async fn read_import_file(path: String) -> Result<String> {
    let unreadable =
        |e: std::io::Error| AppError::Invalid(format!("No se pudo leer el archivo: {e}"));
    if std::fs::metadata(&path).map_err(unreadable)?.len() > MAX_IMPORT_FILE {
        return Err(AppError::Invalid("El archivo supera los 50 MB.".into()));
    }
    std::fs::read_to_string(&path).map_err(unreadable)
}

#[tauri::command]
pub async fn describe_table(
    state: State<'_, AppState>,
    id: String,
    schema: String,
    table: String,
) -> Result<Vec<TableColumn>> {
    driver(&state, &id)
        .await?
        .describe_table(&schema, &table)
        .await
}

#[tauri::command]
pub async fn export_table(
    state: State<'_, AppState>,
    id: String,
    schema: String,
    table: String,
    format: String,
) -> Result<ExportPayload> {
    let started = Instant::now();
    let result: Result<ExportPayload> = async {
        let driver = driver(&state, &id).await?;
        driver.export_table(&schema, &table, &format).await
    }
    .await;
    let duration_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(payload) => log_event!(
            log::Level::Info,
            "table_exported",
            "profile_id" => id,
            "duration_ms" => duration_ms,
            "format" => &format,
            "rows" => payload.row_count,
            "ok" => true,
        ),
        Err(error) => {
            log_event!(
                log::Level::Warn,
                "table_export_failed",
                "profile_id" => id,
                "duration_ms" => duration_ms,
                "format" => &format,
                "ok" => false,
                "code" => error.code().as_str(),
            );
            diagnostics::record_error("export_table", error);
        }
    }
    result
}

#[tauri::command]
pub async fn import_rows(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    schema: String,
    table: String,
    columns: Vec<String>,
    rows: Vec<Vec<Cell>>,
) -> Result<ImportOutcome> {
    let started = Instant::now();
    let result: Result<ImportOutcome> = async {
        if rows.len() > MAX_IMPORT_ROWS {
            return Err(AppError::Invalid(format!(
                "La importación supera el máximo de {MAX_IMPORT_ROWS} filas."
            )));
        }
        let driver = driver(&state, &id).await?;
        let profile = profile_for(&app, &id)?;
        readonly::ensure_writable(&profile, "no se pueden importar filas")?;
        driver.import_rows(&schema, &table, columns, rows).await
    }
    .await;
    let duration_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(outcome) => log_event!(
            log::Level::Info,
            "rows_imported",
            "profile_id" => id,
            "duration_ms" => duration_ms,
            "table" => &table,
            "inserted" => outcome.inserted,
            "errors" => outcome.errors.len(),
            "ok" => true,
        ),
        Err(error) => {
            log_event!(
                log::Level::Warn,
                "rows_import_failed",
                "profile_id" => id,
                "duration_ms" => duration_ms,
                "table" => &table,
                "ok" => false,
                "code" => error.code().as_str(),
            );
            diagnostics::record_error("import_rows", error);
        }
    }
    result
}
