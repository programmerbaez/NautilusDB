use std::{sync::Arc, time::Duration};

use russh::{
    client,
    keys::{check_known_hosts, load_secret_key, PrivateKeyWithHashAlg, PublicKeyOrCertificate},
};
use tokio::{net::TcpListener, task::JoinHandle};

use crate::{
    error::{AppError, Result},
    profiles::SshConfig,
};

fn failed(e: impl std::fmt::Display) -> AppError {
    AppError::Ssh(e.to_string())
}

/// Solo acepta servidores ya registrados en ~/.ssh/known_hosts.
struct HostCheck {
    host: String,
    port: u16,
}

impl client::Handler for HostCheck {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server: &PublicKeyOrCertificate,
    ) -> std::result::Result<bool, Self::Error> {
        Ok(match server {
            PublicKeyOrCertificate::PublicKey { key, .. } => {
                matches!(check_known_hosts(&self.host, self.port, key), Ok(true))
            }
            _ => false,
        })
    }
}

pub struct Tunnel {
    pub local_port: u16,
    task: JoinHandle<()>,
}

impl Drop for Tunnel {
    fn drop(&mut self) {
        self.task.abort();
    }
}

impl Tunnel {
    pub async fn open(
        ssh: &SshConfig,
        secret: Option<&str>,
        host: &str,
        port: u16,
    ) -> Result<Self> {
        let check = HostCheck {
            host: ssh.host.clone(),
            port: ssh.port,
        };
        let mut config = client::Config::default();
        config.keepalive_interval = Some(Duration::from_secs(30));
        let mut session = tokio::time::timeout(
            Duration::from_secs(10),
            client::connect(Arc::new(config), (ssh.host.as_str(), ssh.port), check),
        )
        .await
        .map_err(|_| AppError::Timeout("La conexión SSH superó los 10 segundos de espera.".into()))?
        .map_err(|e| {
            failed(format!(
                "{e}. Si el servidor es nuevo, conéctate antes una vez con: ssh -p {} {}@{}",
                ssh.port, ssh.user, ssh.host
            ))
        })?;

        let auth = if ssh.key_path.trim().is_empty() {
            session
                .authenticate_password(&ssh.user, secret.unwrap_or_default())
                .await
                .map_err(failed)?
        } else {
            let mut path = std::path::PathBuf::from(&ssh.key_path);
            if let Ok(rest) = path.strip_prefix("~") {
                let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));
                if let Some(home) = home {
                    path = std::path::Path::new(&home).join(rest);
                }
            }
            let key = load_secret_key(path, secret).map_err(failed)?;
            let hash = session.best_supported_rsa_hash().await.map_err(failed)?.flatten();
            session
                .authenticate_publickey(&ssh.user, PrivateKeyWithHashAlg::new(Arc::new(key), hash))
                .await
                .map_err(failed)?
        };
        if !auth.success() {
            return Err(failed(
                "el servidor rechazó la autenticación: revisa el usuario y la clave o contraseña SSH",
            ));
        }

        let listener = TcpListener::bind("127.0.0.1:0").await.map_err(failed)?;
        let local_port = listener.local_addr().map_err(failed)?.port();
        let host = host.to_string();
        let task = tokio::spawn(async move {
            while let Ok((mut socket, origin)) = listener.accept().await {
                let channel = session
                    .channel_open_direct_tcpip(
                        host.clone(),
                        port.into(),
                        origin.ip().to_string(),
                        origin.port().into(),
                    )
                    .await;
                // Si el canal falla, el socket se cierra y el driver informa el error.
                if let Ok(channel) = channel {
                    tokio::spawn(async move {
                        let mut stream = channel.into_stream();
                        let _ = tokio::io::copy_bidirectional(&mut socket, &mut stream).await;
                    });
                }
            }
        });
        Ok(Self { local_port, task })
    }
}
