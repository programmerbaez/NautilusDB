pub mod connections;
pub mod queries;

use serde::Serialize;
use tauri::AppHandle;

use crate::{diagnostics, error::Result, log_event};

#[derive(Serialize)]
pub struct AppInfo {
    version: &'static str,
    os: &'static str,
}

#[tauri::command]
pub fn app_info() -> AppInfo {
    AppInfo { version: env!("CARGO_PKG_VERSION"), os: std::env::consts::OS }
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
