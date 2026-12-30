use serde::{ser::SerializeStruct, Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Invalid(String),
    #[error("Base de datos: {0}")]
    Database(#[from] sqlx::Error),
    #[error("Llavero del sistema: {0}")]
    Keyring(#[from] keyring::Error),
    #[error("{0}")]
    Driver(String),
    #[error("Túnel SSH: {0}")]
    Ssh(String),
    #[error("Archivo de perfiles: {0}")]
    Storage(String),
}

pub type Result<T> = std::result::Result<T, AppError>;

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        let kind = match self {
            Self::Invalid(_) => "invalid",
            Self::Database(_) => "database",
            Self::Keyring(_) => "keyring",
            Self::Driver(_) => "driver",
            Self::Ssh(_) => "ssh",
            Self::Storage(_) => "storage",
        };
        let mut s = serializer.serialize_struct("AppError", 2)?;
        s.serialize_field("kind", kind)?;
        s.serialize_field("message", &self.to_string())?;
        s.end()
    }
}
