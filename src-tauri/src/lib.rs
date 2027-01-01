mod commands;
mod diagnostics;
pub mod drivers;
mod edit;
pub mod error;
mod logging;
pub mod profiles;
pub mod query;
mod readonly;
mod security;
pub mod ssh;
mod state;
mod tls;
mod transfer;
mod updater;

use tauri::Manager;

use commands::{connections, queries};

pub fn run() {
    // Varias dependencias traen rustls: se fija un único proveedor criptográfico.
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            if let Ok(dir) = app.path().app_config_dir() {
                logging::init(&dir);
            }
            crate::log_event!(
                log::Level::Info,
                "app_started",
                "version" => env!("CARGO_PKG_VERSION"),
                "os" => std::env::consts::OS,
                "arch" => std::env::consts::ARCH,
            );
            if std::env::var_os("NAUTILUSDB_SMOKE_TEST").is_some() {
                println!("nautilusdb smoke ok v{}", env!("CARGO_PKG_VERSION"));
                app.handle().exit(0);
            }
            Ok(())
        })
        .manage(state::AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::export_diagnostics,
            commands::save_export_file,
            commands::check_update,
            commands::install_update,
            connections::list_profiles,
            connections::save_profile,
            connections::delete_profile,
            connections::duplicate_profile,
            connections::export_profiles,
            connections::preview_profile_import,
            connections::import_profiles,
            connections::test_connection,
            connections::connect,
            connections::disconnect,
            connections::list_databases,
            connections::list_schemas,
            connections::list_objects,
            connections::describe_object,
            connections::select_database,
            queries::import_sql,
            queries::execute_query,
            queries::cancel_query,
            queries::default_query,
            queries::redis_scan,
            queries::redis_select_database,
            commands::edit::update_row,
            commands::edit::insert_row,
            commands::edit::delete_row,
            commands::edit::insert_document,
            commands::edit::update_document,
            commands::edit::delete_document,
            commands::edit::redis_edit,
            commands::transfer::read_import_file,
            commands::transfer::describe_table,
            commands::transfer::export_table,
            commands::transfer::import_rows
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar NautilusDB");
}
