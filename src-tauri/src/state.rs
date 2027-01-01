use std::{collections::HashMap, sync::Arc};

use tokio::sync::Mutex;

use crate::drivers::{CancelToken, DatabaseDriver};

#[derive(Default)]
pub struct AppState {
    pub active: Mutex<HashMap<String, Arc<dyn DatabaseDriver>>>,
    /// Consultas en curso indexadas por identificador para poder cancelarlas.
    pub queries: Mutex<HashMap<String, CancelToken>>,
    /// Serializa las escrituras del archivo de perfiles.
    pub profiles: Mutex<()>,
}
