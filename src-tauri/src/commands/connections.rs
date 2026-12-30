use tauri::{AppHandle, State};

use crate::{
    drivers::{self, DbObject},
    error::{AppError, Result},
    profiles::{self, ConnectionProfile, Engine, SslMode},
    security,
    state::AppState,
};

fn validate(p: &ConnectionProfile) -> Result<()> {
    let sql = matches!(p.engine, Engine::Postgresql | Engine::Mariadb);
    let blank = |v: &str| v.trim().is_empty();
    let invalid = if p.engine == Engine::Sqlite {
        blank(&p.name) || blank(&p.database) || p.ssh.is_some()
    } else {
        blank(&p.name) || blank(&p.host) || p.port == 0 || (sql && blank(&p.user))
    };
    if invalid {
        return Err(AppError::Invalid("Completa los campos obligatorios.".into()));
    }
    if !sql && p.ssl_mode == SslMode::Prefer {
        return Err(AppError::Invalid("Este motor no admite \"Preferir SSL\".".into()));
    }
    if let Some(ssh) = &p.ssh {
        if blank(&ssh.host) || blank(&ssh.user) || ssh.port == 0 {
            return Err(AppError::Invalid("Completa los datos del servidor SSH.".into()));
        }
        if p.ssl_mode == SslMode::VerifyFull {
            return Err(AppError::Invalid(
                "Con túnel SSH no se puede verificar el nombre del certificado.".into(),
            ));
        }
    }
    Ok(())
}

fn ssh_key(id: &str) -> String {
    format!("{id}:ssh")
}

/// Usa el secreto recibido o, si no llega, el guardado.
fn resolve(given: Option<String>, id: &str, key: &str) -> Result<Option<String>> {
    match given {
        Some(secret) => Ok(Some(secret).filter(|s| !s.is_empty())),
        None if id.is_empty() => Ok(None),
        None => security::get(key),
    }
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
    ssh_secret: Option<String>,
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
    if profile.ssh.is_none() {
        security::set(&ssh_key(&profile.id), "")?;
    } else if let Some(secret) = ssh_secret {
        security::set(&ssh_key(&profile.id), &secret)?;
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
    security::set(&ssh_key(&id), "")?;
    profiles::store(&app, &all)?;
    close(&state, &id).await;
    Ok(())
}

#[tauri::command]
pub async fn test_connection(
    profile: ConnectionProfile,
    password: Option<String>,
    ssh_secret: Option<String>,
) -> Result<()> {
    validate(&profile)?;
    let password = resolve(password, &profile.id, &profile.id)?;
    let ssh_secret = resolve(ssh_secret, &profile.id, &ssh_key(&profile.id))?;
    let driver = drivers::connect(&profile, password.as_deref(), ssh_secret.as_deref()).await?;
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
    let ssh_secret = security::get(&ssh_key(&id))?;
    let driver = drivers::connect(&profile, password.as_deref(), ssh_secret.as_deref()).await?;
    let objects = driver.list_objects().await?;
    state.active.lock().await.insert(id, driver);
    Ok(objects)
}

#[tauri::command]
pub async fn disconnect(state: State<'_, AppState>, id: String) -> Result<()> {
    close(&state, &id).await;
    Ok(())
}
