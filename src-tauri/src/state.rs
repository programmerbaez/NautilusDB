use std::{collections::HashMap, sync::Arc};

use tokio::sync::Mutex;

use crate::drivers::DatabaseDriver;

#[derive(Default)]
pub struct AppState {
    pub active: Mutex<HashMap<String, Arc<dyn DatabaseDriver>>>,
    /// Serializa las escrituras del archivo de perfiles.
    pub profiles: Mutex<()>,
}
