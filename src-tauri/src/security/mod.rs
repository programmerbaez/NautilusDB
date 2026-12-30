use keyring::{Entry, Error};

use crate::error::Result;

const SERVICE: &str = "io.github.nautilusdb";

pub fn get(id: &str) -> Result<Option<String>> {
    match Entry::new(SERVICE, id)?.get_password() {
        Ok(password) => Ok(Some(password)),
        Err(Error::NoEntry) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

/// Una contraseña vacía elimina la entrada.
pub fn set(id: &str, password: &str) -> Result<()> {
    let entry = Entry::new(SERVICE, id)?;
    if !password.is_empty() {
        return Ok(entry.set_password(password)?);
    }
    match entry.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(e) => Err(e.into()),
    }
}
