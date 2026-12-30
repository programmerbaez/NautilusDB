mod commands;
mod drivers;
mod error;
mod profiles;
mod security;
mod ssh;
mod state;

use commands::connections;

pub fn run() {
    // Varias dependencias traen rustls: se fija un único proveedor criptográfico.
    let _ = rustls::crypto::aws_lc_rs::default_provider().install_default();
    tauri::Builder::default()
        .manage(state::AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            connections::list_profiles,
            connections::save_profile,
            connections::delete_profile,
            connections::test_connection,
            connections::connect,
            connections::disconnect
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar NautilusDB");
}
