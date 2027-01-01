use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Url};
use tauri_plugin_updater::UpdaterExt;

use crate::{
    diagnostics,
    error::{AppError, Result},
    log_event,
};

const STABLE_ENDPOINT: &str =
    "https://github.com/programmerbaez/NautilusDB/releases/latest/download/latest.json";
const BETA_ENDPOINT: &str =
    "https://github.com/programmerbaez/NautilusDB/releases/download/beta/latest.json";
const CHECK_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Channel {
    Stable,
    Beta,
}

impl Channel {
    pub fn parse(value: Option<&str>) -> Result<Self> {
        match value
            .unwrap_or("stable")
            .trim()
            .to_ascii_lowercase()
            .as_str()
        {
            "" | "stable" => Ok(Self::Stable),
            "beta" => Ok(Self::Beta),
            other => Err(AppError::Invalid(format!(
                "Canal de actualización desconocido: {other}."
            ))),
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stable => "stable",
            Self::Beta => "beta",
        }
    }

    pub fn endpoint(self) -> &'static str {
        match self {
            Self::Stable => STABLE_ENDPOINT,
            Self::Beta => BETA_ENDPOINT,
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub current_version: String,
    pub date: Option<String>,
    pub body: Option<String>,
    pub channel: String,
}

pub async fn check(app: &AppHandle, channel: Option<&str>) -> Result<Option<UpdateInfo>> {
    let channel = Channel::parse(channel)?;
    let result = check_inner(app, channel).await;
    match &result {
        Ok(Some(info)) => log_event!(
            log::Level::Info,
            "update_available",
            "channel" => channel.as_str(),
            "current_version" => &info.current_version,
            "version" => &info.version,
        ),
        Ok(None) => log_event!(
            log::Level::Info,
            "update_checked",
            "channel" => channel.as_str(),
            "current_version" => env!("CARGO_PKG_VERSION"),
            "available" => false,
        ),
        Err(error) => diagnostics::record_error("check_update", error),
    }
    result
}

async fn check_inner(app: &AppHandle, channel: Channel) -> Result<Option<UpdateInfo>> {
    let updater = build_updater(app, channel)?;
    let update = updater.check().await.map_err(map_updater_error)?;
    Ok(update.map(|update| UpdateInfo {
        version: update.version,
        current_version: update.current_version,
        date: update.date.map(|date| date.to_string()),
        body: update.body,
        channel: channel.as_str().to_string(),
    }))
}

pub async fn install(app: AppHandle, channel: Option<String>) -> Result<()> {
    let channel = Channel::parse(channel.as_deref())?;
    let result = install_inner(&app, channel).await;
    if let Err(error) = &result {
        diagnostics::record_error("install_update", error);
    }
    result?;
    app.restart();
}

async fn install_inner(app: &AppHandle, channel: Channel) -> Result<()> {
    let updater = build_updater(app, channel)?;
    let Some(update) = updater.check().await.map_err(map_updater_error)? else {
        return Err(AppError::Invalid(
            "No hay actualizaciones disponibles para este canal.".into(),
        ));
    };
    let version = update.version.clone();
    log_event!(
        log::Level::Info,
        "update_downloading",
        "channel" => channel.as_str(),
        "version" => &version,
    );
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(map_updater_error)?;
    log_event!(
        log::Level::Info,
        "update_installed",
        "channel" => channel.as_str(),
        "version" => &version,
    );
    Ok(())
}

fn build_updater(app: &AppHandle, channel: Channel) -> Result<tauri_plugin_updater::Updater> {
    let pubkey = configured_pubkey(app)?;
    let endpoint =
        Url::parse(channel.endpoint()).map_err(|error| map_updater_error(error.into()))?;
    app.updater_builder()
        .endpoints(vec![endpoint])
        .map_err(map_updater_error)?
        .pubkey(pubkey)
        .timeout(CHECK_TIMEOUT)
        .build()
        .map_err(map_updater_error)
}

fn configured_pubkey(app: &AppHandle) -> Result<String> {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|config| config.get("pubkey"))
        .and_then(|value| value.as_str())
        .map(str::trim)
        .filter(|value| !value.is_empty() && !value.contains("REEMPLAZAR"))
        .map(str::to_string)
        .ok_or_else(|| {
            AppError::Update(
                "Las actualizaciones no están configuradas: falta la clave pública de firma en plugins.updater.pubkey."
                    .into(),
            )
        })
}

fn map_updater_error(error: tauri_plugin_updater::Error) -> AppError {
    AppError::Update(error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_known_channels_and_defaults_to_stable() {
        assert_eq!(Channel::parse(None).unwrap(), Channel::Stable);
        assert_eq!(Channel::parse(Some("")).unwrap(), Channel::Stable);
        assert_eq!(Channel::parse(Some(" STABLE ")).unwrap(), Channel::Stable);
        assert_eq!(Channel::parse(Some("beta")).unwrap(), Channel::Beta);
        assert!(Channel::parse(Some("nightly")).is_err());
    }

    #[test]
    fn maps_channels_to_signed_github_manifests() {
        assert_eq!(
            Channel::Stable.endpoint(),
            "https://github.com/programmerbaez/NautilusDB/releases/latest/download/latest.json"
        );
        assert_eq!(
            Channel::Beta.endpoint(),
            "https://github.com/programmerbaez/NautilusDB/releases/download/beta/latest.json"
        );
        assert_eq!(Channel::Stable.as_str(), "stable");
        assert_eq!(Channel::Beta.as_str(), "beta");
    }
}
