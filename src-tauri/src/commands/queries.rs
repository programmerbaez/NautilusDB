use std::{sync::Arc, time::Duration, time::Instant};

use tauri::{AppHandle, State};

use crate::{
    diagnostics,
    drivers::{DatabaseDriver, RedisScanPage},
    edit::{self, TableEdit},
    error::{AppError, Result},
    log_event,
    profiles::{self, ConnectionProfile},
    query::{split_statements, valid_page_size, ColumnMeta, QueryResult},
    readonly,
    state::AppState,
    transfer,
};

pub(crate) async fn driver(state: &AppState, id: &str) -> Result<Arc<dyn DatabaseDriver>> {
    state
        .active
        .lock()
        .await
        .get(id)
        .cloned()
        .ok_or_else(|| AppError::Invalid("La conexión está cerrada.".into()))
}

pub(crate) fn profile_for(app: &AppHandle, id: &str) -> Result<ConnectionProfile> {
    profiles::load(app)?
        .into_iter()
        .find(|profile| profile.id == id)
        .ok_or_else(|| AppError::Invalid("El perfil ya no existe.".into()))
}

#[tauri::command]
pub async fn execute_query(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    query: String,
    page: usize,
    page_size: usize,
    timeout_secs: Option<u64>,
) -> Result<QueryResult> {
    let started = Instant::now();
    let timeout_secs = timeout_secs.unwrap_or(60);
    let result: Result<QueryResult> = async {
        if !valid_page_size(page_size) {
            return Err(AppError::Invalid(
                "Tamaño de página no válido (100, 500, 1000 o 5000).".into(),
            ));
        }
        if !(1..=600).contains(&timeout_secs) {
            return Err(AppError::Invalid(
                "Tiempo de espera no válido (1 a 600 segundos).".into(),
            ));
        }
        let driver = driver(&state, &id).await?;
        let profile = profile_for(&app, &id)?;
        readonly::ensure_query_allowed(&profile, &query)?;
        let mut result = tokio::time::timeout(
            Duration::from_secs(timeout_secs),
            driver.execute_query(&query, page, page_size),
        )
        .await
        .map_err(|_| {
            AppError::Timeout(format!("La consulta superó los {timeout_secs} segundos."))
        })??;
        if matches!(result, QueryResult::Table { .. }) {
            fill_edit(&driver, &query, &mut result).await;
        } else if let QueryResult::Multi { results } = &mut result {
            let statements = split_statements(&query);
            for (index, child) in results.iter_mut().enumerate() {
                if let Some(statement) = statements.get(index) {
                    fill_edit(&driver, statement, child).await;
                }
            }
        }
        Ok(result)
    }
    .await;
    let duration_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(QueryResult::Table { rows, affected, .. }) => log_event!(
            log::Level::Info,
            "query_executed",
            "profile_id" => id,
            "duration_ms" => duration_ms,
            "page" => page,
            "page_size" => page_size,
            "timeout_secs" => timeout_secs,
            "ok" => true,
            "rows" => rows.len(),
            "affected" => affected,
        ),
        Ok(QueryResult::Multi { results }) => {
            let rows: usize = results
                .iter()
                .map(|item| match item {
                    QueryResult::Table { rows, .. } => rows.len(),
                    _ => 0,
                })
                .sum();
            log_event!(
                log::Level::Info,
                "query_executed",
                "profile_id" => id,
                "duration_ms" => duration_ms,
                "page" => page,
                "page_size" => page_size,
                "timeout_secs" => timeout_secs,
                "ok" => true,
                "statements" => results.len(),
                "rows" => rows,
            )
        }
        Ok(QueryResult::Documents { documents, .. }) => log_event!(
            log::Level::Info,
            "query_executed",
            "profile_id" => id,
            "duration_ms" => duration_ms,
            "page" => page,
            "page_size" => page_size,
            "timeout_secs" => timeout_secs,
            "ok" => true,
            "documents" => documents.len(),
        ),
        Err(error) => {
            log_event!(
                log::Level::Warn,
                "query_failed",
                "profile_id" => id,
                "duration_ms" => duration_ms,
                "page" => page,
                "page_size" => page_size,
                "timeout_secs" => timeout_secs,
                "ok" => false,
                "code" => error.code().as_str(),
            );
            diagnostics::record_error("execute_query", error);
        }
    }
    result
}

async fn fill_edit(driver: &Arc<dyn DatabaseDriver>, query: &str, result: &mut QueryResult) {
    let QueryResult::Table {
        columns,
        edit: meta,
        ..
    } = result
    else {
        return;
    };
    if meta.is_some() {
        return;
    }
    let Some((schema, table)) =
        edit::simple_select_target(query, transfer::dialect(driver.engine()))
    else {
        return;
    };
    if let Ok(Some(info)) = driver.edit_info(&schema, &table).await {
        if columns_match(columns, &info) {
            *meta = Some(info);
        }
    }
}

fn columns_match(columns: &[ColumnMeta], info: &TableEdit) -> bool {
    columns.len() == info.columns.len()
        && columns
            .iter()
            .zip(info.columns.iter())
            .all(|(column, target)| column.name.eq_ignore_ascii_case(&target.name))
}

#[tauri::command]
pub async fn default_query(
    state: State<'_, AppState>,
    id: String,
    schema: String,
    name: String,
) -> Result<String> {
    let started = Instant::now();
    let result: Result<String> = async {
        driver(&state, &id)
            .await?
            .default_query(&schema, &name)
            .await
    }
    .await;
    let duration_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(_) => log_event!(
            log::Level::Info,
            "default_query",
            "profile_id" => id,
            "duration_ms" => duration_ms,
            "ok" => true,
        ),
        Err(error) => {
            log_event!(
                log::Level::Warn,
                "default_query",
                "profile_id" => id,
                "duration_ms" => duration_ms,
                "ok" => false,
                "code" => error.code().as_str(),
            );
            diagnostics::record_error("default_query", error);
        }
    }
    result
}

#[tauri::command]
pub async fn redis_scan(
    state: State<'_, AppState>,
    id: String,
    cursor: Option<String>,
    search: Option<String>,
    count: Option<usize>,
) -> Result<RedisScanPage> {
    driver(&state, &id)
        .await?
        .redis_scan(
            cursor.as_deref().unwrap_or("0"),
            search.as_deref(),
            count.unwrap_or(200),
        )
        .await
}

#[tauri::command]
pub async fn redis_select_database(state: State<'_, AppState>, id: String, db: i64) -> Result<()> {
    driver(&state, &id).await?.redis_select_database(db).await
}

const MAX_SCRIPT: u64 = 50 * 1024 * 1024;

#[tauri::command]
pub async fn import_sql(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    path: String,
) -> Result<u64> {
    let started = Instant::now();
    let result: Result<u64> = async {
        let driver = driver(&state, &id).await?;
        let profile = profile_for(&app, &id)?;
        let unreadable =
            |e: std::io::Error| AppError::Invalid(format!("No se pudo leer el archivo: {e}"));
        if std::fs::metadata(&path).map_err(unreadable)?.len() > MAX_SCRIPT {
            return Err(AppError::Invalid("El archivo supera los 50 MB.".into()));
        }
        let script = std::fs::read_to_string(&path).map_err(unreadable)?;
        readonly::ensure_script_allowed(&profile, &script)?;
        driver.run_script(&script).await
    }
    .await;
    let duration_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(affected) => log_event!(
            log::Level::Info,
            "script_imported",
            "profile_id" => id,
            "duration_ms" => duration_ms,
            "affected" => affected,
        ),
        Err(error) => {
            log_event!(
                log::Level::Warn,
                "script_import_failed",
                "profile_id" => id,
                "duration_ms" => duration_ms,
                "code" => error.code().as_str(),
            );
            diagnostics::record_error("import_sql", error);
        }
    }
    result
}
