use std::time::Instant;

use tauri::{AppHandle, State};

use crate::{
    diagnostics,
    drivers::{self, DbObject, ObjectDetail},
    error::{AppError, Result},
    log_event,
    profiles::{self, ConnectionProfile, Engine, SslMode},
    security,
    state::AppState,
    tls,
};

fn ssh_key(id: &str) -> String {
    format!("{id}:ssh")
}

fn tls_key(id: &str) -> String {
    format!("{id}:tls")
}

/// Usa el secreto recibido o, si no llega, el guardado.
fn resolve(given: Option<String>, id: &str, key: &str) -> Result<Option<String>> {
    match given {
        Some(secret) => Ok(Some(secret).filter(|s| !s.is_empty())),
        None if id.is_empty() => Ok(None),
        None => security::get(key),
    }
}

/// Normaliza los metadatos de UI y valida el perfil antes de guardarlo.
fn prepare_profile(profile: &mut ConnectionProfile) -> Result<()> {
    profiles::normalize(profile);
    profiles::validate(profile)
}

async fn close(state: &AppState, id: &str) -> bool {
    let driver = state.active.lock().await.remove(id);
    if let Some(driver) = driver {
        driver.disconnect().await;
        return true;
    }
    false
}

fn profile_by_id(app: &AppHandle, id: &str) -> Option<ConnectionProfile> {
    profiles::load(app).ok()?.into_iter().find(|p| p.id == id)
}

fn closed_event(event: &str, profile: &ConnectionProfile, ok: bool) {
    diagnostics::connection_event(event, profile, 0, ok, None);
}

#[tauri::command]
pub async fn list_profiles(app: AppHandle) -> Result<Vec<ConnectionProfile>> {
    let result = profiles::load(&app);
    if let Err(error) = &result {
        diagnostics::record_error("list_profiles", error);
    }
    result
}

/// `password`: None conserva la guardada; cadena vacía la elimina.
#[tauri::command]
pub async fn save_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    mut profile: ConnectionProfile,
    password: Option<String>,
    ssh_secret: Option<String>,
    tls_key_passphrase: Option<String>,
) -> Result<ConnectionProfile> {
    let result: Result<ConnectionProfile> = async {
        prepare_profile(&mut profile)?;
        let _guard = state.profiles.lock().await;
        let mut all = profiles::load(&app)?;
        if profile.id.is_empty() {
            profile.id = uuid::Uuid::new_v4().to_string();
        }
        let tls_client = profile.engine != Engine::Sqlite
            && profile.ssl_mode != SslMode::Disable
            && !profile.tls_client_cert_path.trim().is_empty();
        let stored_tls = if tls_key_passphrase.is_none() && tls_client {
            security::get(&tls_key(&profile.id))?
        } else {
            None
        };
        let resolved_tls = match tls_key_passphrase.as_deref() {
            Some("") => None,
            Some(value) => Some(value.to_string()),
            None => stored_tls,
        };
        let material = tls::TlsMaterial::load(&profile, resolved_tls.as_deref())?;
        if let Some(password) = password {
            security::set(&profile.id, &password)?;
        }
        if profile.ssh.is_none() {
            security::set(&ssh_key(&profile.id), "")?;
        } else if let Some(secret) = ssh_secret {
            security::set(&ssh_key(&profile.id), &secret)?;
        }
        match (material.client_key_encrypted, tls_key_passphrase.as_deref()) {
            (true, Some(value)) => security::set(&tls_key(&profile.id), value)?,
            (true, None) => {}
            (false, _) => security::set(&tls_key(&profile.id), "")?,
        }
        match all.iter_mut().find(|p| p.id == profile.id) {
            Some(existing) => *existing = profile.clone(),
            None => all.push(profile.clone()),
        }
        profiles::store(&app, &all)?;
        if close(&state, &profile.id).await {
            closed_event("connection_closed", &profile, true);
        }
        Ok(profile.clone())
    }
    .await;
    match &result {
        Ok(saved) => log_event!(
            log::Level::Info,
            "profile_saved",
            "profile_id" => saved.id,
            "engine" => saved.engine,
        ),
        Err(error) => diagnostics::record_error("save_profile", error),
    }
    result
}

#[tauri::command]
pub async fn delete_profile(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<()> {
    let result: Result<()> = async {
        let _guard = state.profiles.lock().await;
        let mut all = profiles::load(&app)?;
        let existing = all.iter().find(|p| p.id == id).cloned();
        all.retain(|p| p.id != id);
        security::set(&id, "")?;
        security::set(&ssh_key(&id), "")?;
        security::set(&tls_key(&id), "")?;
        profiles::store(&app, &all)?;
        if close(&state, &id).await {
            if let Some(profile) = existing {
                closed_event("connection_closed", &profile, true);
            }
        }
        Ok(())
    }
    .await;
    match &result {
        Ok(()) => log_event!(log::Level::Info, "profile_deleted", "profile_id" => id),
        Err(error) => diagnostics::record_error("delete_profile", error),
    }
    result
}

#[tauri::command]
pub async fn duplicate_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<ConnectionProfile> {
    let result: Result<ConnectionProfile> = async {
        let _guard = state.profiles.lock().await;
        let mut all = profiles::load(&app)?;
        let copy = profiles::duplicate(&all, &id)?;
        all.push(copy.clone());
        profiles::store(&app, &all)?;
        Ok(copy)
    }
    .await;
    match &result {
        Ok(copy) => log_event!(
            log::Level::Info,
            "profile_duplicated",
            "profile_id" => copy.id,
            "source_id" => id,
        ),
        Err(error) => diagnostics::record_error("duplicate_profile", error),
    }
    result
}

#[tauri::command]
pub async fn export_profiles(app: AppHandle) -> Result<String> {
    let result =
        profiles::load(&app).and_then(|all| profiles::export_json(&all, crate::logging::now_utc()));
    match &result {
        Ok(_) => log_event!(
            log::Level::Info,
            "profiles_exported",
            "format" => profiles::EXPORT_FORMAT,
        ),
        Err(error) => diagnostics::record_error("export_profiles", error),
    }
    result
}

#[tauri::command]
pub async fn preview_profile_import(
    app: AppHandle,
    contents: String,
) -> Result<profiles::ImportPreview> {
    let result = profiles::load(&app).and_then(|all| {
        let export = profiles::parse_export(&contents)?;
        Ok(profiles::preview_import(&all, &export))
    });
    if let Err(error) = &result {
        diagnostics::record_error("preview_profile_import", error);
    }
    result
}

#[tauri::command]
pub async fn import_profiles(
    app: AppHandle,
    state: State<'_, AppState>,
    contents: String,
    strategy: String,
) -> Result<profiles::ImportResult> {
    let result: Result<profiles::ImportResult> = async {
        let _guard = state.profiles.lock().await;
        let existing = profiles::load(&app)?;
        let export = profiles::parse_export(&contents)?;
        let strategy = profiles::ImportStrategy::parse(&strategy)?;
        let imported = profiles::apply_import(&existing, &export, strategy, || {
            uuid::Uuid::new_v4().to_string()
        })?;
        let changed: Vec<String> = existing
            .iter()
            .filter_map(|old| {
                imported
                    .profiles
                    .iter()
                    .find(|profile| profile.id == old.id)
                    .filter(|profile| !profiles::connection_matches(old, profile))
                    .map(|_| old.id.clone())
            })
            .collect();
        for id in &changed {
            // Un perfil importado no incluye secretos: los locales de una conexión cambiada se descartan.
            security::set(id, "")?;
            security::set(&ssh_key(id), "")?;
            security::set(&tls_key(id), "")?;
            if close(&state, id).await {
                if let Some(profile) = imported.profiles.iter().find(|p| p.id == *id) {
                    closed_event("connection_closed", profile, true);
                }
            }
        }
        profiles::store(&app, &imported.profiles)?;
        Ok(imported)
    }
    .await;
    match &result {
        Ok(imported) => log_event!(
            log::Level::Info,
            "profiles_imported",
            "added" => imported.added,
            "replaced" => imported.replaced,
            "renamed" => imported.renamed,
            "skipped" => imported.skipped,
        ),
        Err(error) => diagnostics::record_error("import_profiles", error),
    }
    result
}

#[tauri::command]
pub async fn test_connection(
    profile: ConnectionProfile,
    password: Option<String>,
    ssh_secret: Option<String>,
    tls_key_passphrase: Option<String>,
    trusted_fingerprint: Option<String>,
) -> Result<()> {
    let started = Instant::now();
    let result: Result<()> = async {
        profiles::validate(&profile)?;
        let password = resolve(password, &profile.id, &profile.id)?;
        let ssh_secret = resolve(ssh_secret, &profile.id, &ssh_key(&profile.id))?;
        let tls_passphrase = resolve(tls_key_passphrase, &profile.id, &tls_key(&profile.id))?;
        let driver = drivers::connect_with_trust(
            &profile,
            password.as_deref(),
            ssh_secret.as_deref(),
            tls_passphrase.as_deref(),
            trusted_fingerprint.as_deref(),
        )
        .await?;
        let result = driver.ping().await;
        driver.disconnect().await;
        result
    }
    .await;
    let elapsed = started.elapsed().as_millis() as u64;
    match &result {
        Ok(()) => diagnostics::connection_event("connection_tested", &profile, elapsed, true, None),
        Err(error) => {
            diagnostics::connection_event(
                "connection_test_failed",
                &profile,
                elapsed,
                false,
                Some(error.code().as_str()),
            );
            diagnostics::record_error("test_connection", error);
        }
    }
    result
}

#[tauri::command]
pub async fn connect(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    trusted_fingerprint: Option<String>,
) -> Result<Vec<DbObject>> {
    let started = Instant::now();
    let Some(profile) = profile_by_id(&app, &id) else {
        let error = AppError::Invalid("El perfil ya no existe.".into());
        diagnostics::record_error("connect", &error);
        return Err(error);
    };
    if close(&state, &id).await {
        closed_event("connection_closed", &profile, true);
    }
    let result: Result<Vec<DbObject>> = async {
        let password = security::get(&id)?;
        let ssh_secret = security::get(&ssh_key(&id))?;
        let tls_passphrase = security::get(&tls_key(&id))?;
        let driver = drivers::connect_with_trust(
            &profile,
            password.as_deref(),
            ssh_secret.as_deref(),
            tls_passphrase.as_deref(),
            trusted_fingerprint.as_deref(),
        )
        .await?;
        let objects = if profile.engine == Engine::Redis {
            Vec::new()
        } else {
            driver.list_objects().await?
        };
        state.active.lock().await.insert(id.clone(), driver);
        Ok(objects)
    }
    .await;
    let elapsed = started.elapsed().as_millis() as u64;
    match &result {
        Ok(_) => diagnostics::connection_event("connection_opened", &profile, elapsed, true, None),
        Err(error) => {
            diagnostics::connection_event(
                "connection_failed",
                &profile,
                elapsed,
                false,
                Some(error.code().as_str()),
            );
            diagnostics::record_error("connect", error);
        }
    }
    result
}

#[tauri::command]
pub async fn disconnect(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<()> {
    let profile = profile_by_id(&app, &id);
    if close(&state, &id).await {
        match &profile {
            Some(profile) => closed_event("connection_closed", profile, true),
            None => log_event!(log::Level::Info, "connection_closed", "profile_id" => id),
        }
    }
    Ok(())
}

async fn active_driver(
    state: &State<'_, AppState>,
    id: &str,
) -> Result<std::sync::Arc<dyn drivers::DatabaseDriver>> {
    state
        .active
        .lock()
        .await
        .get(id)
        .cloned()
        .ok_or_else(|| AppError::Invalid("La conexión está cerrada.".into()))
}

#[tauri::command]
pub async fn list_databases(state: State<'_, AppState>, id: String) -> Result<Vec<String>> {
    let driver = active_driver(&state, &id).await?;
    driver.list_databases().await
}

#[tauri::command]
pub async fn list_schemas(state: State<'_, AppState>, id: String) -> Result<Vec<String>> {
    let driver = active_driver(&state, &id).await?;
    driver.list_schemas().await
}

#[tauri::command]
pub async fn list_objects(
    state: State<'_, AppState>,
    id: String,
    schema: Option<String>,
) -> Result<Vec<DbObject>> {
    let driver = active_driver(&state, &id).await?;
    match schema.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(schema) => driver.list_objects_in_schema(schema).await,
        None => driver.list_objects().await,
    }
}

#[tauri::command]
pub async fn describe_object(
    state: State<'_, AppState>,
    id: String,
    schema: String,
    name: String,
) -> Result<ObjectDetail> {
    let driver = active_driver(&state, &id).await?;
    driver.describe_object(&schema, &name).await
}

#[tauri::command]
pub async fn select_database(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    database: String,
) -> Result<Vec<DbObject>> {
    let started = Instant::now();
    let result: Result<Vec<DbObject>> = async {
        if database.trim().is_empty() {
            return Err(AppError::Invalid("Selecciona una base de datos.".into()));
        }
        let Some(mut profile) = profile_by_id(&app, &id) else {
            return Err(AppError::Invalid("El perfil ya no existe.".into()));
        };
        if !matches!(profile.engine, Engine::Postgresql | Engine::Mariadb) {
            return Err(AppError::Invalid(
                "Este motor no permite cambiar la base de datos.".into(),
            ));
        }
        if !state.active.lock().await.contains_key(&id) {
            return Err(AppError::Invalid("La conexión está cerrada.".into()));
        }
        profile.database = database.clone();
        let password = security::get(&id)?;
        let ssh_secret = security::get(&ssh_key(&id))?;
        let tls_passphrase = security::get(&tls_key(&id))?;
        let driver = drivers::connect(
            &profile,
            password.as_deref(),
            ssh_secret.as_deref(),
            tls_passphrase.as_deref(),
        )
        .await?;
        let objects = match driver.list_objects().await {
            Ok(objects) => objects,
            Err(error) => {
                driver.disconnect().await;
                return Err(error);
            }
        };
        let previous = {
            let mut active = state.active.lock().await;
            let previous = active.get(&id).cloned();
            if previous.is_some() {
                active.insert(id.clone(), driver);
            } else {
                drop(active);
                driver.disconnect().await;
            }
            previous
        };
        let Some(previous) = previous else {
            return Err(AppError::Invalid("La conexión está cerrada.".into()));
        };
        previous.disconnect().await;
        Ok(objects)
    }
    .await;
    let elapsed = started.elapsed().as_millis() as u64;
    match &result {
        Ok(_) => {
            if let Some(profile) = profile_by_id(&app, &id) {
                diagnostics::connection_event("connection_opened", &profile, elapsed, true, None);
            }
            log_event!(
                log::Level::Info,
                "database_changed",
                "profile_id" => id,
                "database" => database,
            );
        }
        Err(error) => {
            diagnostics::record_error("select_database", error);
            log_event!(
                log::Level::Info,
                "database_change_failed",
                "profile_id" => id,
                "database" => database,
                "code" => error.code().as_str(),
            );
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn profile() -> ConnectionProfile {
        ConnectionProfile {
            id: "pg".into(),
            name: "Tienda".into(),
            engine: Engine::Postgresql,
            host: "localhost".into(),
            port: 5432,
            database: "shop".into(),
            user: "postgres".into(),
            ssl_mode: SslMode::Disable,
            tls_ca_path: String::new(),
            tls_client_cert_path: String::new(),
            tls_client_key_path: String::new(),
            tls_verify_hostname: true,
            ssh: None,
            read_only: false,
            group: String::new(),
            color: String::new(),
            order: 0,
            timeout_secs: 60,
        }
    }

    #[test]
    fn construye_claves_de_secretos_por_perfil() {
        assert_eq!(ssh_key("pg"), "pg:ssh");
        assert_eq!(tls_key("pg"), "pg:tls");
    }

    #[test]
    fn resuelve_secretos_recibidos_sin_tocar_el_llavero() {
        assert_eq!(
            resolve(Some("secreto".into()), "pg", &ssh_key("pg")).unwrap(),
            Some("secreto".into())
        );
        assert_eq!(
            resolve(Some(String::new()), "pg", &ssh_key("pg")).unwrap(),
            None
        );
        assert_eq!(resolve(None, "", &ssh_key("")).unwrap(), None);
    }

    #[test]
    fn prepara_y_valida_perfiles_antes_de_guardar() {
        let mut valid = profile();
        valid.group = "  Ventas  ".into();
        valid.color = " BLUE ".into();
        prepare_profile(&mut valid).unwrap();
        assert_eq!(valid.group, "Ventas");
        assert_eq!(valid.color, "blue");

        let mut blank_host = profile();
        blank_host.host = "  ".into();
        let error = prepare_profile(&mut blank_host).unwrap_err();
        assert!(matches!(error, AppError::Invalid(_)));
        assert!(error.detail().contains("campos obligatorios"));

        let mut mongo_prefer = profile();
        mongo_prefer.engine = Engine::Mongodb;
        mongo_prefer.ssl_mode = SslMode::Prefer;
        let error = prepare_profile(&mut mongo_prefer).unwrap_err();
        assert!(error.detail().contains("Preferir SSL"));

        let mut sqlite = profile();
        sqlite.engine = Engine::Sqlite;
        sqlite.host = String::new();
        sqlite.user = String::new();
        sqlite.database = "/tmp/test.sqlite".into();
        prepare_profile(&mut sqlite).unwrap();
    }
}
