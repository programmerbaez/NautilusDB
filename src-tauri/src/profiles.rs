use std::{collections::HashSet, fs, path::PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::{
    error::{AppError, Result},
    tls,
};

pub const EXPORT_FORMAT: &str = "nautilusdb-profiles";
pub const EXPORT_VERSION: u32 = 1;
pub const PROFILE_COLORS: [&str; 6] = ["red", "amber", "green", "blue", "purple", "slate"];
pub const MAX_GROUP_LEN: usize = 80;
const MAX_IMPORT_PROFILES: usize = 500;

fn default_true() -> bool {
    true
}

pub fn default_timeout_secs() -> u64 {
    60
}

#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Mariadb,
    Postgresql,
    Mongodb,
    Redis,
    Sqlite,
}

#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SslMode {
    Disable,
    Prefer,
    Require,
    VerifyFull,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SshAuth {
    Password,
    Key,
    Agent,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshConfig {
    pub host: String,
    pub port: u16,
    pub user: String,
    /// Vacío = autenticación por contraseña en perfiles antiguos sin `auth`.
    #[serde(default)]
    pub key_path: String,
    #[serde(default)]
    pub auth: Option<SshAuth>,
}

impl SshConfig {
    /// Infiere el modo en perfiles antiguos que solo guardaban `key_path`.
    pub fn auth_mode(&self) -> SshAuth {
        self.auth.unwrap_or_else(|| {
            if self.key_path.trim().is_empty() {
                SshAuth::Password
            } else {
                SshAuth::Key
            }
        })
    }
}

/// La contraseña nunca forma parte del perfil: vive en el llavero.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionProfile {
    #[serde(default)]
    pub id: String,
    pub name: String,
    pub engine: Engine,
    pub host: String,
    pub port: u16,
    pub database: String,
    pub user: String,
    pub ssl_mode: SslMode,
    #[serde(default)]
    pub tls_ca_path: String,
    #[serde(default)]
    pub tls_client_cert_path: String,
    #[serde(default)]
    pub tls_client_key_path: String,
    #[serde(default = "default_true")]
    pub tls_verify_hostname: bool,
    #[serde(default)]
    pub ssh: Option<SshConfig>,
    #[serde(default)]
    pub read_only: bool,
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub color: String,
    #[serde(default)]
    pub order: i64,
    #[serde(default = "default_timeout_secs")]
    pub timeout_secs: u64,
}

/// Valida solo los campos del perfil, sin comprobar archivos TLS en disco.
pub fn validate_fields(p: &ConnectionProfile) -> Result<()> {
    let sql = matches!(p.engine, Engine::Postgresql | Engine::Mariadb);
    let blank = |v: &str| v.trim().is_empty();
    let invalid = if p.engine == Engine::Sqlite {
        blank(&p.name) || blank(&p.database) || p.ssh.is_some()
    } else {
        blank(&p.name) || blank(&p.host) || p.port == 0 || (sql && blank(&p.user))
    };
    if invalid {
        return Err(AppError::Invalid(
            "Completa los campos obligatorios.".into(),
        ));
    }
    if !sql && p.ssl_mode == SslMode::Prefer {
        return Err(AppError::Invalid(
            "Este motor no admite \"Preferir SSL\".".into(),
        ));
    }
    if let Some(ssh) = &p.ssh {
        if blank(&ssh.host) || blank(&ssh.user) || ssh.port == 0 {
            return Err(AppError::Invalid(
                "Completa los datos del servidor SSH.".into(),
            ));
        }
        if ssh.auth_mode() == SshAuth::Key && blank(&ssh.key_path) {
            return Err(AppError::Invalid(
                "Indica la ruta de la clave privada SSH.".into(),
            ));
        }
        if p.ssl_mode == SslMode::VerifyFull && p.tls_verify_hostname {
            return Err(AppError::Invalid(
                "Con túnel SSH no se puede verificar el nombre del certificado.".into(),
            ));
        }
    }
    if p.group.trim().chars().count() > MAX_GROUP_LEN {
        return Err(AppError::Invalid(format!(
            "El grupo no puede superar los {MAX_GROUP_LEN} caracteres."
        )));
    }
    let color = p.color.trim();
    if !color.is_empty() && !PROFILE_COLORS.contains(&color) {
        return Err(AppError::Invalid(format!(
            "Color de perfil no admitido: \"{color}\"."
        )));
    }
    if p.order < 0 {
        return Err(AppError::Invalid(
            "El orden del perfil no puede ser negativo.".into(),
        ));
    }
    if !(1..=600).contains(&p.timeout_secs) {
        return Err(AppError::Invalid(
            "Tiempo de espera no válido (1 a 600 segundos).".into(),
        ));
    }
    Ok(())
}

/// Validación completa usada al guardar un perfil o probar la conexión.
pub fn validate(p: &ConnectionProfile) -> Result<()> {
    validate_fields(p)?;
    tls::validate_profile(p)
}

pub fn normalize(p: &mut ConnectionProfile) {
    p.group = p.group.trim().to_string();
    p.color = p.color.trim().to_ascii_lowercase();
}

/// Indica si dos perfiles apuntan a la misma conexión y credenciales, obviando metadatos de UI.
pub fn connection_matches(a: &ConnectionProfile, b: &ConnectionProfile) -> bool {
    a.engine == b.engine
        && a.host == b.host
        && a.port == b.port
        && a.database == b.database
        && a.user == b.user
        && a.ssl_mode == b.ssl_mode
        && a.tls_ca_path == b.tls_ca_path
        && a.tls_client_cert_path == b.tls_client_cert_path
        && a.tls_client_key_path == b.tls_client_key_path
        && a.tls_verify_hostname == b.tls_verify_hostname
        && a.ssh == b.ssh
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileExport {
    pub format: String,
    pub version: u32,
    #[serde(default)]
    pub exported_at: String,
    pub profiles: Vec<ConnectionProfile>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportConflict {
    /// `id` o `name`.
    pub kind: String,
    pub existing_id: String,
    pub existing_name: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreviewEntry {
    pub profile: ConnectionProfile,
    pub conflict: Option<ImportConflict>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    pub format: String,
    pub version: u32,
    pub exported_at: String,
    pub profiles: Vec<ImportPreviewEntry>,
    pub conflicts: usize,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub added: usize,
    pub replaced: usize,
    pub renamed: usize,
    pub skipped: usize,
    pub profiles: Vec<ConnectionProfile>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ImportStrategy {
    Skip,
    Replace,
    Rename,
}

impl ImportStrategy {
    pub fn parse(value: &str) -> Result<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "skip" => Ok(Self::Skip),
            "replace" => Ok(Self::Replace),
            "rename" => Ok(Self::Rename),
            other => Err(AppError::Invalid(format!(
                "Estrategia de importación no admitida: \"{other}\"."
            ))),
        }
    }
}

fn conflict_against(
    existing: &[ConnectionProfile],
    incoming: &ConnectionProfile,
) -> Option<ImportConflict> {
    if !incoming.id.is_empty() {
        if let Some(found) = existing.iter().find(|p| p.id == incoming.id) {
            return Some(ImportConflict {
                kind: "id".into(),
                existing_id: found.id.clone(),
                existing_name: found.name.clone(),
            });
        }
    }
    let name = incoming.name.trim();
    existing
        .iter()
        .find(|p| p.name.trim().eq_ignore_ascii_case(name))
        .map(|found| ImportConflict {
            kind: "name".into(),
            existing_id: found.id.clone(),
            existing_name: found.name.clone(),
        })
}

fn unique_name(base: &str, profiles: &[ConnectionProfile], suffix: &str) -> String {
    let base = base.trim();
    let taken = |candidate: &str| {
        profiles
            .iter()
            .any(|p| p.name.trim().eq_ignore_ascii_case(candidate))
    };
    let first = format!("{base} ({suffix})");
    if !taken(&first) {
        return first;
    }
    let mut counter = 2;
    loop {
        let candidate = format!("{base} ({suffix} {counter})");
        if !taken(&candidate) {
            return candidate;
        }
        counter += 1;
    }
}

fn next_order(profiles: &[ConnectionProfile]) -> i64 {
    profiles
        .iter()
        .map(|p| p.order)
        .max()
        .unwrap_or(-1)
        .saturating_add(1)
        .max(0)
}

/// Copia sin secretos: el perfil no los contiene y el nuevo id no hereda entradas del llavero.
pub fn duplicate(existing: &[ConnectionProfile], id: &str) -> Result<ConnectionProfile> {
    let source = existing
        .iter()
        .find(|p| p.id == id)
        .ok_or_else(|| AppError::Invalid("El perfil ya no existe.".into()))?;
    let mut copy = source.clone();
    copy.id = uuid::Uuid::new_v4().to_string();
    copy.name = unique_name(&source.name, existing, "copia");
    copy.order = next_order(existing);
    Ok(copy)
}

pub fn export_document(profiles: &[ConnectionProfile], exported_at: String) -> ProfileExport {
    ProfileExport {
        format: EXPORT_FORMAT.into(),
        version: EXPORT_VERSION,
        exported_at,
        profiles: profiles.to_vec(),
    }
}

pub fn export_json(profiles: &[ConnectionProfile], exported_at: String) -> Result<String> {
    let document = export_document(profiles, exported_at);
    serde_json::to_string_pretty(&document)
        .map_err(|e| AppError::Storage(format!("No se pudo serializar la exportación: {e}")))
}

pub fn parse_export(contents: &str) -> Result<ProfileExport> {
    let mut document: ProfileExport = serde_json::from_str(contents).map_err(|e| {
        AppError::Invalid(format!("No se pudo leer la exportación de perfiles: {e}"))
    })?;
    if document.format != EXPORT_FORMAT {
        return Err(AppError::Invalid(
            "El archivo no es una exportación de perfiles de NautilusDB.".into(),
        ));
    }
    if document.version != EXPORT_VERSION {
        return Err(AppError::Invalid(format!(
            "Versión de exportación no admitida: {}.",
            document.version
        )));
    }
    if document.profiles.len() > MAX_IMPORT_PROFILES {
        return Err(AppError::Invalid(format!(
            "La exportación supera el máximo de {MAX_IMPORT_PROFILES} perfiles."
        )));
    }
    let mut ids = HashSet::new();
    for profile in &mut document.profiles {
        normalize(profile);
        validate_fields(profile)?;
        if !profile.id.is_empty() && !ids.insert(profile.id.clone()) {
            return Err(AppError::Invalid(format!(
                "La exportación repite el identificador \"{}\".",
                profile.id
            )));
        }
    }
    Ok(document)
}

pub fn preview_import(existing: &[ConnectionProfile], export: &ProfileExport) -> ImportPreview {
    let entries: Vec<ImportPreviewEntry> = export
        .profiles
        .iter()
        .map(|profile| ImportPreviewEntry {
            profile: profile.clone(),
            conflict: conflict_against(existing, profile),
        })
        .collect();
    let conflicts = entries
        .iter()
        .filter(|entry| entry.conflict.is_some())
        .count();
    ImportPreview {
        format: export.format.clone(),
        version: export.version,
        exported_at: export.exported_at.clone(),
        profiles: entries,
        conflicts,
    }
}

pub fn apply_import<F>(
    existing: &[ConnectionProfile],
    export: &ProfileExport,
    strategy: ImportStrategy,
    mut next_id: F,
) -> Result<ImportResult>
where
    F: FnMut() -> String,
{
    let mut working = existing.to_vec();
    let mut added = 0;
    let mut replaced = 0;
    let mut renamed = 0;
    let mut skipped = 0;

    for incoming in &export.profiles {
        let conflict = conflict_against(&working, incoming);
        match strategy {
            ImportStrategy::Skip if conflict.is_some() => {
                skipped += 1;
            }
            ImportStrategy::Replace => {
                if let Some(conflict) = &conflict {
                    let index = working
                        .iter()
                        .position(|p| p.id == conflict.existing_id)
                        .expect("el conflicto siempre apunta a un perfil existente");
                    let mut replacement = incoming.clone();
                    if conflict.kind == "name" {
                        replacement.id = working[index].id.clone();
                    }
                    working[index] = replacement;
                    replaced += 1;
                } else {
                    let mut copy = incoming.clone();
                    if copy.id.is_empty() {
                        copy.id = fresh_id(&mut next_id, &working);
                    }
                    working.push(copy);
                    added += 1;
                }
            }
            ImportStrategy::Rename if conflict.is_some() => {
                let mut copy = incoming.clone();
                copy.id = fresh_id(&mut next_id, &working);
                copy.name = unique_name(&incoming.name, &working, "importada");
                working.push(copy);
                renamed += 1;
            }
            ImportStrategy::Skip | ImportStrategy::Rename => {
                let mut copy = incoming.clone();
                if copy.id.is_empty() {
                    copy.id = fresh_id(&mut next_id, &working);
                }
                working.push(copy);
                added += 1;
            }
        }
    }

    Ok(ImportResult {
        added,
        replaced,
        renamed,
        skipped,
        profiles: working,
    })
}

fn fresh_id<F>(next_id: &mut F, working: &[ConnectionProfile]) -> String
where
    F: FnMut() -> String,
{
    loop {
        let id = next_id();
        if !id.is_empty() && working.iter().all(|p| p.id != id) {
            return id;
        }
    }
}

fn storage(e: impl std::fmt::Display) -> AppError {
    AppError::Storage(e.to_string())
}

fn path(app: &AppHandle) -> Result<PathBuf> {
    let dir = app.path().app_config_dir().map_err(storage)?;
    fs::create_dir_all(&dir).map_err(storage)?;
    Ok(dir.join("connections.json"))
}

pub fn load(app: &AppHandle) -> Result<Vec<ConnectionProfile>> {
    load_path(&path(app)?)
}

/// Escribe en un temporal y renombra para no dejar el archivo a medias.
pub fn store(app: &AppHandle, profiles: &[ConnectionProfile]) -> Result<()> {
    store_path(&path(app)?, profiles)
}

fn load_path(file: &std::path::Path) -> Result<Vec<ConnectionProfile>> {
    match fs::read(file) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(storage),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(storage(e)),
    }
}

fn store_path(file: &std::path::Path, profiles: &[ConnectionProfile]) -> Result<()> {
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(storage)?;
    }
    let temp = file.with_extension("json.tmp");
    fs::write(&temp, serde_json::to_vec_pretty(profiles).map_err(storage)?).map_err(storage)?;
    fs::rename(temp, file).map_err(storage)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn profile(id: &str, name: &str) -> ConnectionProfile {
        ConnectionProfile {
            id: id.into(),
            name: name.into(),
            engine: Engine::Postgresql,
            host: "localhost".into(),
            port: 5432,
            database: "postgres".into(),
            user: "postgres".into(),
            ssl_mode: SslMode::Prefer,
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
    fn timeout_por_defecto_de_perfiles_antiguos_y_rango_permitido() {
        let legacy = r#"{
            "id": "old", "name": "Antiguo", "engine": "postgresql",
            "host": "localhost", "port": 5432, "database": "postgres",
            "user": "postgres", "sslMode": "prefer"
        }"#;
        let parsed: ConnectionProfile = serde_json::from_str(legacy).unwrap();
        assert_eq!(parsed.timeout_secs, default_timeout_secs());
        assert_eq!(parsed.timeout_secs, 60);

        let mut valid = profile("1", "Tienda");
        valid.timeout_secs = 1;
        assert!(validate_fields(&valid).is_ok());
        valid.timeout_secs = 600;
        assert!(validate_fields(&valid).is_ok());
        valid.timeout_secs = 0;
        assert!(validate_fields(&valid)
            .unwrap_err()
            .detail()
            .contains("Tiempo de espera no válido"));
        valid.timeout_secs = 601;
        assert!(validate_fields(&valid)
            .unwrap_err()
            .detail()
            .contains("Tiempo de espera no válido"));
    }

    #[test]
    fn valida_grupo_color_orden_y_campos_obligatorios() {
        let mut valid = profile("1", "Tienda");
        valid.group = "Producción".into();
        valid.color = "blue".into();
        valid.order = 3;
        assert!(validate_fields(&valid).is_ok());

        let mut long_group = valid.clone();
        long_group.group = "x".repeat(MAX_GROUP_LEN + 1);
        assert!(validate_fields(&long_group)
            .unwrap_err()
            .detail()
            .contains("grupo"));

        let mut bad_color = valid.clone();
        bad_color.color = "magenta".into();
        assert!(validate_fields(&bad_color)
            .unwrap_err()
            .detail()
            .contains("Color"));

        let mut negative_order = valid.clone();
        negative_order.order = -1;
        assert!(validate_fields(&negative_order)
            .unwrap_err()
            .detail()
            .contains("orden"));

        let mut blank_name = valid.clone();
        blank_name.name = "  ".into();
        assert!(validate_fields(&blank_name).is_err());

        let mut mongo_prefer = valid;
        mongo_prefer.engine = Engine::Mongodb;
        mongo_prefer.ssl_mode = SslMode::Prefer;
        assert!(validate_fields(&mongo_prefer).is_err());
    }

    #[test]
    fn exporta_json_versionado_sin_secretos_y_conserva_todos_los_perfiles() {
        let mut first = profile("pg", "Tienda");
        first.group = "Ventas".into();
        first.color = "green".into();
        first.order = 2;
        first.read_only = true;
        first.timeout_secs = 15;
        let second = profile("redis", "Caché");
        let json = export_json(
            &[first.clone(), second.clone()],
            "2026-12-31T10:00:00Z".into(),
        )
        .unwrap();
        let value: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(value["format"], "nautilusdb-profiles");
        assert_eq!(value["version"], 1);
        assert_eq!(value["exportedAt"], "2026-12-31T10:00:00Z");
        assert_eq!(value["profiles"].as_array().unwrap().len(), 2);
        let lowered = json.to_lowercase();
        assert!(!lowered.contains("password"));
        assert!(!lowered.contains("passphrase"));
        assert!(!lowered.contains("sshsecret"));
        assert!(!lowered.contains("tlssecret"));

        let parsed = parse_export(&json).unwrap();
        assert_eq!(parsed.profiles, vec![first, second]);
    }

    #[test]
    fn rechaza_exportaciones_con_formato_o_version_invalidos() {
        let wrong_format = r#"{"format":"otra","version":1,"profiles":[]}"#;
        assert!(parse_export(wrong_format)
            .unwrap_err()
            .detail()
            .contains("exportación de perfiles"));
        let wrong_version = r#"{"format":"nautilusdb-profiles","version":99,"profiles":[]}"#;
        assert!(parse_export(wrong_version)
            .unwrap_err()
            .detail()
            .contains("Versión"));
        let bad_json = "{";
        assert!(parse_export(bad_json).is_err());
    }

    #[test]
    fn previsualiza_conflictos_por_id_y_nombre() {
        let existing = vec![profile("a", "Tienda"), profile("b", "Caché")];
        let export = ProfileExport {
            format: EXPORT_FORMAT.into(),
            version: EXPORT_VERSION,
            exported_at: String::new(),
            profiles: vec![
                profile("a", "Tienda nueva"),
                profile("z", "Caché"),
                profile("c", "Nueva"),
            ],
        };
        let preview = preview_import(&existing, &export);
        assert_eq!(preview.conflicts, 2);
        assert_eq!(preview.profiles[0].conflict.as_ref().unwrap().kind, "id");
        assert_eq!(preview.profiles[1].conflict.as_ref().unwrap().kind, "name");
        assert!(preview.profiles[2].conflict.is_none());
    }

    #[test]
    fn importa_con_estrategias_skip_replace_y_rename() {
        let existing = vec![profile("a", "Tienda"), profile("b", "Caché")];
        let mut changed = profile("a", "Tienda");
        changed.host = "db.example".into();
        let export = ProfileExport {
            format: EXPORT_FORMAT.into(),
            version: EXPORT_VERSION,
            exported_at: String::new(),
            profiles: vec![changed.clone(), profile("c", "Nueva")],
        };

        let skipped =
            apply_import(&existing, &export, ImportStrategy::Skip, || "n".into()).unwrap();
        assert_eq!((skipped.added, skipped.skipped), (1, 1));
        assert_eq!(skipped.profiles.len(), 3);
        assert_eq!(skipped.profiles[0].host, "localhost");

        let replaced =
            apply_import(&existing, &export, ImportStrategy::Replace, || "n".into()).unwrap();
        assert_eq!((replaced.added, replaced.replaced), (1, 1));
        assert_eq!(replaced.profiles[0].host, "db.example");
        assert_eq!(replaced.profiles.len(), 3);

        let mut renamed_ids = ["r1", "r2"].into_iter();
        let renamed = apply_import(&existing, &export, ImportStrategy::Rename, || {
            renamed_ids.next().unwrap_or("r3").into()
        })
        .unwrap();
        assert_eq!((renamed.added, renamed.renamed), (1, 1));
        assert_eq!(renamed.profiles.len(), 4);
        assert_eq!(renamed.profiles[2].id, "r1");
        assert_eq!(renamed.profiles[2].name, "Tienda (importada)");
        assert_eq!(renamed.profiles[3].id, "c");
        assert_eq!(renamed.profiles[0].name, "Tienda");
    }

    #[test]
    fn reemplazar_por_nombre_conserva_el_id_local_y_limpia_conflictos() {
        let existing = vec![profile("local", "Tienda")];
        let mut incoming = profile("remoto", "tienda");
        incoming.host = "nuevo.example".into();
        let export = ProfileExport {
            format: EXPORT_FORMAT.into(),
            version: EXPORT_VERSION,
            exported_at: String::new(),
            profiles: vec![incoming],
        };
        let result =
            apply_import(&existing, &export, ImportStrategy::Replace, || "x".into()).unwrap();
        assert_eq!(result.replaced, 1);
        assert_eq!(result.profiles.len(), 1);
        assert_eq!(result.profiles[0].id, "local");
        assert_eq!(result.profiles[0].host, "nuevo.example");
    }

    #[test]
    fn duplicar_genera_id_propio_nombre_unico_y_siguiente_orden() {
        let mut first = profile("a", "Tienda");
        first.order = 4;
        first.read_only = true;
        first.timeout_secs = 12;
        let existing = vec![first, profile("b", "Tienda (copia)")];
        let copy = duplicate(&existing, "a").unwrap();
        assert_ne!(copy.id, "a");
        assert!(!copy.id.is_empty());
        assert_eq!(copy.name, "Tienda (copia 2)");
        assert_eq!(copy.order, 5);
        assert!(copy.read_only);
        assert_eq!(copy.timeout_secs, 12);
        assert_ne!(copy.id, existing[0].id);
        assert!(duplicate(&existing, "missing").is_err());
    }

    #[test]
    fn normaliza_grupo_y_color() {
        let mut p = profile("1", "Tienda");
        p.group = "  Ventas  ".into();
        p.color = " BLUE ".into();
        normalize(&mut p);
        assert_eq!(p.group, "Ventas");
        assert_eq!(p.color, "blue");
        assert!(validate_fields(&p).is_ok());
    }

    #[test]
    fn carga_archivo_inexistente_como_lista_vacia() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("connections.json");
        assert!(load_path(&file).unwrap().is_empty());
        assert!(!file.exists());
    }

    #[test]
    fn guarda_atomicamente_y_recupera_los_perfiles() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("config").join("connections.json");
        let first = profile("a", "Tienda");
        let second = profile("b", "Caché");

        store_path(&file, &[first.clone(), second.clone()]).unwrap();
        assert_eq!(
            load_path(&file).unwrap(),
            vec![first.clone(), second.clone()]
        );
        assert!(!file.with_extension("json.tmp").exists());

        let mut updated = first.clone();
        updated.host = "db.example".into();
        store_path(&file, std::slice::from_ref(&updated)).unwrap();
        assert_eq!(load_path(&file).unwrap(), vec![updated]);
        assert!(!file.with_extension("json.tmp").exists());

        store_path(&file, &[]).unwrap();
        assert!(load_path(&file).unwrap().is_empty());
    }

    #[test]
    fn rechaza_json_corrupto_en_el_archivo_de_perfiles() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("connections.json");
        fs::write(&file, b"{ no es json valido").unwrap();

        let error = load_path(&file).unwrap_err();
        assert!(matches!(error, AppError::Storage(_)));
        assert!(!error.detail().is_empty());

        let valid = profile("a", "Tienda");
        store_path(&file, std::slice::from_ref(&valid)).unwrap();
        assert_eq!(load_path(&file).unwrap(), vec![valid]);
    }
}
