pub mod connections;
pub mod edit;
pub mod queries;
pub mod transfer;

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::{
    diagnostics,
    error::{AppError, Result},
    log_event,
    updater::{self, UpdateInfo},
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: &'static str,
    os: &'static str,
    license: &'static str,
    repository: &'static str,
    config_path: Option<String>,
}

#[tauri::command]
pub fn app_info(app: AppHandle) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION"),
        os: std::env::consts::OS,
        license: env!("CARGO_PKG_LICENSE"),
        repository: env!("CARGO_PKG_REPOSITORY"),
        config_path: app
            .path()
            .app_config_dir()
            .ok()
            .map(|path| path.to_string_lossy().into_owned()),
    }
}

#[tauri::command]
pub fn export_diagnostics(app: AppHandle, path: Option<String>) -> Result<String> {
    let result = diagnostics::export(&app, path);
    match &result {
        Ok(saved) => log_event!(log::Level::Info, "diagnostics_exported", "path" => saved),
        Err(error) => diagnostics::record_error("export_diagnostics", error),
    }
    result
}

#[tauri::command]
pub fn save_export_file(path: String, contents: String) -> Result<String> {
    std::fs::write(&path, contents).map_err(|error| AppError::Storage(error.to_string()))?;
    log_event!(log::Level::Info, "export_saved", "path" => path);
    Ok(path)
}

#[tauri::command]
pub async fn check_update(app: AppHandle, channel: Option<String>) -> Result<Option<UpdateInfo>> {
    updater::check(&app, channel.as_deref()).await
}

#[tauri::command]
pub async fn install_update(app: AppHandle, channel: Option<String>) -> Result<()> {
    updater::install(app, channel).await
}
