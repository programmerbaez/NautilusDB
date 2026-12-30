use tauri::{AppHandle, State};

use crate::{
    drivers::{self, DbObject},
    error::{AppError, Result},
    profiles::{self, ConnectionProfile},
    security,
    state::AppState,
};

fn validate(p: &ConnectionProfile) -> Result<()> {
    if [&p.name, &p.host, &p.user].iter().any(|v| v.trim().is_empty()) || p.port == 0 {
        return Err(AppError::Invalid("Completa nombre, host, puerto y usuario.".into()));
    }
    Ok(())
}

async fn close(state: &AppState, id: &str) {
    let driver = state.active.lock().await.remove(id);
    if let Some(driver) = driver {
        driver.disconnect().await;
    }
}

#[tauri::command]
pub async fn list_profiles(app: AppHandle) -> Result<Vec<ConnectionProfile>> {
    profiles::load(&app)
}

/// `password`: None conserva la guardada; cadena vacía la elimina.
#[tauri::command]
pub async fn save_profile(
    app: AppHandle,
    state: State<'_, AppState>,
    mut profile: ConnectionProfile,
    password: Option<String>,
) -> Result<ConnectionProfile> {
    validate(&profile)?;
    let _guard = state.profiles.lock().await;
    let mut all = profiles::load(&app)?;
    if profile.id.is_empty() {
        profile.id = uuid::Uuid::new_v4().to_string();
    }
    if let Some(password) = password {
        security::set(&profile.id, &password)?;
    }
    match all.iter_mut().find(|p| p.id == profile.id) {
        Some(existing) => *existing = profile.clone(),
        None => all.push(profile.clone()),
    }
    profiles::store(&app, &all)?;
    close(&state, &profile.id).await;
    Ok(profile)
}

#[tauri::command]
pub async fn delete_profile(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<()> {
    let _guard = state.profiles.lock().await;
    let mut all = profiles::load(&app)?;
    all.retain(|p| p.id != id);
    security::set(&id, "")?;
    profiles::store(&app, &all)?;
    close(&state, &id).await;
    Ok(())
}

#[tauri::command]
pub async fn test_connection(profile: ConnectionProfile, password: Option<String>) -> Result<()> {
    validate(&profile)?;
    let password = match password {
        Some(p) => Some(p),
        None if profile.id.is_empty() => None,
        None => security::get(&profile.id)?,
    };
    let driver = drivers::connect(&profile, password.as_deref()).await?;
    let result = driver.ping().await;
    driver.disconnect().await;
    result
}

#[tauri::command]
pub async fn connect(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<DbObject>> {
    let profile = profiles::load(&app)?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| AppError::Invalid("El perfil ya no existe.".into()))?;
    close(&state, &id).await;
    let password = security::get(&id)?;
    let driver = drivers::connect(&profile, password.as_deref()).await?;
    let objects = driver.list_objects().await?;
    state.active.lock().await.insert(id, driver);
    Ok(objects)
}

#[tauri::command]
pub async fn disconnect(state: State<'_, AppState>, id: String) -> Result<()> {
    close(&state, &id).await;
    Ok(())
}
