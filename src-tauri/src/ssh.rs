use std::{
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex as StdMutex},
    time::Duration,
};

use russh::{
    client,
    keys::{
        agent::{client::AgentClient, AgentIdentity},
        check_known_hosts_path,
        known_hosts::learn_known_hosts_path,
        load_secret_key, HashAlg, PrivateKeyWithHashAlg, PublicKey, PublicKeyOrCertificate,
    },
    Channel,
};
use tokio::{
    net::TcpListener,
    sync::{watch, Mutex, RwLock},
    task::JoinHandle,
};

use crate::{
    error::{AppError, Result, SshHostKey},
    profiles::{SshAuth, SshConfig},
};

const TUNNEL_LOST: &str = "El túnel SSH se perdió y no se pudo restablecer.";
const TUNNEL_RECOVERING: &str = "El túnel SSH se está restableciendo; vuelve a intentarlo.";
const INITIAL_TIMEOUT: Duration = Duration::from_secs(10);
const RECONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const RECONNECT_ATTEMPTS: u32 = 5;
const RECONNECT_BASE_DELAY_MS: u64 = 250;
const RECONNECT_MAX_DELAY_MS: u64 = 2_000;
const SESSION_CHECK_INTERVAL: Duration = Duration::from_millis(250);

fn failed(e: impl std::fmt::Display) -> AppError {
    AppError::Ssh(e.to_string())
}

#[derive(Clone, Debug)]
struct HostKeyInfo {
    host: String,
    port: u16,
    key: PublicKey,
    fingerprint: String,
    algorithm: String,
}

impl HostKeyInfo {
    fn public_info(&self) -> SshHostKey {
        SshHostKey {
            host: self.host.clone(),
            port: self.port,
            fingerprint: self.fingerprint.clone(),
            algorithm: self.algorithm.clone(),
        }
    }

    fn matches(&self, trusted_fingerprint: &str) -> bool {
        self.fingerprint
            .eq_ignore_ascii_case(trusted_fingerprint.trim())
    }
}

#[derive(Clone, Debug)]
enum HostCheckOutcome {
    Checking,
    Known,
    Trusted(HostKeyInfo),
    Unknown(HostKeyInfo),
    Changed(HostKeyInfo),
    Mismatch,
    Unsupported,
    Failed(String),
}

/// Verifica la clave del servidor contra known_hosts o una huella confirmada.
struct HostCheck {
    host: String,
    port: u16,
    known_hosts: PathBuf,
    trusted_fingerprint: Option<String>,
    outcome: Arc<StdMutex<HostCheckOutcome>>,
}

impl HostCheck {
    fn set_outcome(&self, outcome: HostCheckOutcome) {
        if let Ok(mut guard) = self.outcome.lock() {
            *guard = outcome;
        }
    }
}

impl client::Handler for HostCheck {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server: &PublicKeyOrCertificate,
    ) -> std::result::Result<bool, Self::Error> {
        let key = match server {
            PublicKeyOrCertificate::PublicKey { key, .. } => key.clone(),
            PublicKeyOrCertificate::Certificate(_) => {
                self.set_outcome(HostCheckOutcome::Unsupported);
                return Ok(false);
            }
        };
        let info = HostKeyInfo {
            host: self.host.clone(),
            port: self.port,
            fingerprint: key.fingerprint(HashAlg::Sha256).to_string(),
            algorithm: key.algorithm().as_str().to_string(),
            key,
        };
        match check_known_hosts_path(&self.host, self.port, &info.key, &self.known_hosts) {
            Ok(true) => {
                self.set_outcome(HostCheckOutcome::Known);
                Ok(true)
            }
            Ok(false) => match self.trusted_fingerprint.as_deref() {
                Some(trusted) if info.matches(trusted) => {
                    self.set_outcome(HostCheckOutcome::Trusted(info));
                    Ok(true)
                }
                Some(_) => {
                    self.set_outcome(HostCheckOutcome::Mismatch);
                    Ok(false)
                }
                None => {
                    self.set_outcome(HostCheckOutcome::Unknown(info));
                    Ok(false)
                }
            },
            Err(russh::keys::Error::KeyChanged { .. }) => {
                self.set_outcome(HostCheckOutcome::Changed(info));
                Ok(false)
            }
            Err(error) => {
                self.set_outcome(HostCheckOutcome::Failed(format!(
                    "No se pudo comprobar known_hosts: {error}"
                )));
                Ok(false)
            }
        }
    }
}

fn host_error(outcome: &HostCheckOutcome, error: russh::Error) -> AppError {
    match outcome {
        HostCheckOutcome::Unknown(info) => AppError::SshHostUnknown(info.public_info()),
        HostCheckOutcome::Changed(info) => AppError::SshHostChanged(info.public_info()),
        HostCheckOutcome::Mismatch => {
            failed("La huella confirmada no coincide con la clave que presentó el servidor SSH.")
        }
        HostCheckOutcome::Unsupported => {
            failed("El servidor SSH presentó un certificado de host no compatible.")
        }
        HostCheckOutcome::Failed(message) => AppError::Ssh(message.clone()),
        _ => failed(error),
    }
}

fn default_known_hosts_path() -> Result<PathBuf> {
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));
    let Some(home) = home else {
        return Err(failed(
            "No se encontró la carpeta personal para leer ~/.ssh/known_hosts.",
        ));
    };
    Ok(PathBuf::from(home).join(".ssh").join("known_hosts"))
}

fn expand_home(path: &str) -> PathBuf {
    let mut path = PathBuf::from(path);
    if let Ok(rest) = path.strip_prefix("~") {
        if let Some(home) = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")) {
            path = Path::new(&home).join(rest);
        }
    }
    path
}

fn auth_rejected() -> AppError {
    failed("el servidor rechazó la autenticación: revisa el usuario y la clave o contraseña SSH")
}

async fn authenticate(
    session: &mut client::Handle<HostCheck>,
    ssh: &SshConfig,
    secret: Option<&str>,
) -> Result<()> {
    match ssh.auth_mode() {
        SshAuth::Password => {
            let auth = session
                .authenticate_password(&ssh.user, secret.unwrap_or_default())
                .await
                .map_err(failed)?;
            if !auth.success() {
                return Err(auth_rejected());
            }
            Ok(())
        }
        SshAuth::Key => {
            let key = load_secret_key(expand_home(&ssh.key_path), secret).map_err(failed)?;
            let hash = session
                .best_supported_rsa_hash()
                .await
                .map_err(failed)?
                .flatten();
            let auth = session
                .authenticate_publickey(&ssh.user, PrivateKeyWithHashAlg::new(Arc::new(key), hash))
                .await
                .map_err(failed)?;
            if !auth.success() {
                return Err(auth_rejected());
            }
            Ok(())
        }
        SshAuth::Agent => authenticate_agent(session, &ssh.user).await,
    }
}

#[cfg(unix)]
async fn authenticate_agent(session: &mut client::Handle<HostCheck>, user: &str) -> Result<()> {
    let mut agent = AgentClient::connect_env().await.map_err(|error| match error {
        russh::keys::Error::EnvVar(_) => failed(
            "SSH_AUTH_SOCK no está definido: inicia ssh-agent y carga una clave con ssh-add.",
        ),
        russh::keys::Error::BadAuthSock => failed(
            "No se pudo conectar al agente SSH (SSH_AUTH_SOCK): inicia ssh-agent y vuelve a intentarlo.",
        ),
        other => failed(format!("No se pudo conectar al agente SSH: {other}")),
    })?;
    authenticate_with_agent(session, &mut agent, user).await
}

#[cfg(windows)]
async fn authenticate_agent(session: &mut client::Handle<HostCheck>, user: &str) -> Result<()> {
    let mut agent = AgentClient::connect_named_pipe(r"\\.\pipe\openssh-ssh-agent")
        .await
        .map_err(|error| {
            failed(format!(
                "No se pudo conectar al agente SSH de OpenSSH en Windows: {error}"
            ))
        })?;
    authenticate_with_agent(session, &mut agent, user).await
}

#[cfg(not(any(unix, windows)))]
async fn authenticate_agent(_session: &mut client::Handle<HostCheck>, _user: &str) -> Result<()> {
    Err(failed(
        "El agente SSH no está disponible en esta plataforma.",
    ))
}

async fn authenticate_with_agent<S>(
    session: &mut client::Handle<HostCheck>,
    agent: &mut AgentClient<S>,
    user: &str,
) -> Result<()>
where
    S: russh::keys::agent::client::AgentStream + Send + Unpin,
{
    if let Some(binding) = session.agent_session_binding().cloned() {
        // Los agentes antiguos rechazan la extensión; las claves sin restricciones siguen funcionando.
        let _ = agent.bind_session(&binding, false).await;
    }
    let identities = agent
        .request_identities()
        .await
        .map_err(|error| failed(format!("No se pudo consultar el agente SSH: {error}")))?;
    if identities.is_empty() {
        return Err(failed(
            "El agente SSH no tiene claves cargadas: añade una con ssh-add.",
        ));
    }
    let hash = session
        .best_supported_rsa_hash()
        .await
        .map_err(failed)?
        .flatten();
    let mut last_error = None;
    for identity in &identities {
        let result = match identity {
            AgentIdentity::PublicKey { .. } => {
                session
                    .authenticate_publickey_with(
                        user,
                        identity.public_key().into_owned(),
                        hash,
                        agent,
                    )
                    .await
            }
            AgentIdentity::Certificate { certificate, .. } => {
                session
                    .authenticate_certificate_with(user, certificate.clone(), hash, agent)
                    .await
            }
        };
        match result {
            Ok(auth) if auth.success() => return Ok(()),
            Ok(_) => {}
            Err(error) => last_error = Some(error.to_string()),
        }
    }
    if let Some(error) = last_error {
        return Err(failed(format!(
            "Error al autenticar con ssh-agent: {error}"
        )));
    }
    Err(failed(
        "el agente SSH no pudo autenticar: revisa las claves cargadas y el usuario SSH",
    ))
}

async fn connect_and_auth(
    ssh: &SshConfig,
    secret: Option<&str>,
    trusted_fingerprint: Option<&str>,
    known_hosts: &Path,
    timeout: Duration,
) -> Result<Arc<client::Handle<HostCheck>>> {
    let outcome = Arc::new(StdMutex::new(HostCheckOutcome::Checking));
    let check = HostCheck {
        host: ssh.host.clone(),
        port: ssh.port,
        known_hosts: known_hosts.to_path_buf(),
        trusted_fingerprint: trusted_fingerprint.map(str::to_string),
        outcome: outcome.clone(),
    };
    let mut config = client::Config::default();
    config.keepalive_interval = Some(Duration::from_secs(30));

    let connected = tokio::time::timeout(
        timeout,
        client::connect(Arc::new(config), (ssh.host.as_str(), ssh.port), check),
    )
    .await;
    let outcome_now = outcome
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_else(|_| {
            HostCheckOutcome::Failed("No se pudo leer el estado de la verificación SSH.".into())
        });
    let mut session = match connected {
        Ok(Ok(session)) => session,
        Ok(Err(error)) => return Err(host_error(&outcome_now, error)),
        Err(_) => {
            return Err(AppError::Timeout(format!(
                "La conexión SSH superó los {} segundos de espera.",
                timeout.as_secs()
            )));
        }
    };
    if let HostCheckOutcome::Trusted(info) = &outcome_now {
        learn_known_hosts_path(&ssh.host, ssh.port, &info.key, known_hosts).map_err(|error| {
            failed(format!(
                "No se pudo añadir el servidor SSH a known_hosts: {error}"
            ))
        })?;
    }
    authenticate(&mut session, ssh, secret).await?;
    Ok(Arc::new(session))
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum TunnelState {
    Active,
    Reconnecting,
    Failed,
}

#[derive(Clone)]
struct ReconnectParams {
    ssh: SshConfig,
    secret: Option<String>,
    trusted_fingerprint: Option<String>,
    known_hosts: PathBuf,
}

impl ReconnectParams {
    async fn connect(&self, timeout: Duration) -> Result<Arc<client::Handle<HostCheck>>> {
        connect_and_auth(
            &self.ssh,
            self.secret.as_deref(),
            self.trusted_fingerprint.as_deref(),
            &self.known_hosts,
            timeout,
        )
        .await
    }
}

struct Shared {
    session: RwLock<Option<Arc<client::Handle<HostCheck>>>>,
    reconnect_lock: Mutex<()>,
    state: watch::Sender<TunnelState>,
    params: ReconnectParams,
    target_host: String,
    target_port: u16,
}

impl Shared {
    fn state(&self) -> TunnelState {
        *self.state.borrow()
    }

    fn set_state(&self, state: TunnelState) {
        self.state.send_replace(state);
    }

    async fn current(&self) -> Option<Arc<client::Handle<HostCheck>>> {
        self.session.read().await.clone()
    }

    async fn invalidate(&self, session: &Arc<client::Handle<HostCheck>>) {
        let mut guard = self.session.write().await;
        if guard
            .as_ref()
            .is_some_and(|current| Arc::ptr_eq(current, session))
        {
            *guard = None;
        }
    }

    async fn session(&self) -> Result<Arc<client::Handle<HostCheck>>> {
        loop {
            if let Some(session) = self.current().await {
                if !session.is_closed() {
                    return Ok(session);
                }
            }
            self.reconnect().await?;
        }
    }

    async fn reconnect(&self) -> Result<()> {
        if self.state() == TunnelState::Failed {
            return Err(AppError::Ssh(TUNNEL_LOST.into()));
        }
        let _guard = self.reconnect_lock.lock().await;
        if let Some(session) = self.current().await {
            if !session.is_closed() {
                self.set_state(TunnelState::Active);
                return Ok(());
            }
        }
        if self.state() == TunnelState::Failed {
            return Err(AppError::Ssh(TUNNEL_LOST.into()));
        }
        self.set_state(TunnelState::Reconnecting);
        let mut last_error = String::new();
        for attempt in 0..RECONNECT_ATTEMPTS {
            if attempt > 0 {
                let shift = (attempt - 1).min(3);
                let delay = (RECONNECT_BASE_DELAY_MS << shift).min(RECONNECT_MAX_DELAY_MS);
                tokio::time::sleep(Duration::from_millis(delay)).await;
                if self.state() == TunnelState::Failed {
                    return Err(AppError::Ssh(TUNNEL_LOST.into()));
                }
            }
            match self.params.connect(RECONNECT_TIMEOUT).await {
                Ok(session) => {
                    *self.session.write().await = Some(session);
                    self.set_state(TunnelState::Active);
                    log::info!("túnel SSH restablecido (intento {})", attempt + 1);
                    return Ok(());
                }
                Err(error) => {
                    last_error = error.detail();
                    log::warn!(
                        "reconexión del túnel SSH fallida (intento {}): {last_error}",
                        attempt + 1
                    );
                }
            }
        }
        *self.session.write().await = None;
        self.set_state(TunnelState::Failed);
        log::error!("El túnel SSH se perdió y no se pudo restablecer: {last_error}");
        Err(AppError::Ssh(TUNNEL_LOST.into()))
    }

    async fn open_channel(&self, origin: SocketAddr) -> Result<Channel<client::Msg>> {
        let mut retried = false;
        loop {
            let session = self.session().await?;
            match session
                .channel_open_direct_tcpip(
                    self.target_host.clone(),
                    u32::from(self.target_port),
                    origin.ip().to_string(),
                    u32::from(origin.port()),
                )
                .await
            {
                Ok(channel) => return Ok(channel),
                Err(error) => {
                    if session.is_closed() {
                        self.invalidate(&session).await;
                        if !retried {
                            retried = true;
                            continue;
                        }
                    }
                    log::warn!(
                        "No se pudo abrir el canal del túnel SSH hacia {}:{}: {error}",
                        self.target_host,
                        self.target_port
                    );
                    return Err(failed(format!(
                        "no se pudo abrir el canal del túnel SSH: {error}"
                    )));
                }
            }
        }
    }

    fn mark_failed(&self, detail: &str) {
        log::error!("{detail}");
        self.set_state(TunnelState::Failed);
    }

    fn error_for(&self, error: AppError) -> AppError {
        match self.state() {
            TunnelState::Active => error,
            TunnelState::Reconnecting => AppError::Ssh(TUNNEL_RECOVERING.into()),
            TunnelState::Failed => AppError::Ssh(TUNNEL_LOST.into()),
        }
    }
}

pub struct Tunnel {
    pub local_port: u16,
    shared: Arc<Shared>,
    state_rx: watch::Receiver<TunnelState>,
    tasks: Vec<JoinHandle<()>>,
}

impl Drop for Tunnel {
    fn drop(&mut self) {
        for task in &self.tasks {
            task.abort();
        }
    }
}

impl Tunnel {
    pub async fn open(
        ssh: &SshConfig,
        secret: Option<&str>,
        host: &str,
        port: u16,
    ) -> Result<Self> {
        Self::open_with(ssh, secret, host, port, None, None).await
    }

    pub async fn open_with(
        ssh: &SshConfig,
        secret: Option<&str>,
        host: &str,
        port: u16,
        trusted_fingerprint: Option<&str>,
        known_hosts_path: Option<&Path>,
    ) -> Result<Self> {
        let known_hosts = match known_hosts_path {
            Some(path) => path.to_path_buf(),
            None => default_known_hosts_path()?,
        };
        let params = ReconnectParams {
            ssh: ssh.clone(),
            secret: secret.map(str::to_string),
            trusted_fingerprint: trusted_fingerprint.map(str::to_string),
            known_hosts: known_hosts.clone(),
        };
        let initial = connect_and_auth(
            ssh,
            secret,
            trusted_fingerprint,
            &known_hosts,
            INITIAL_TIMEOUT,
        )
        .await?;

        let listener = TcpListener::bind("127.0.0.1:0").await.map_err(failed)?;
        let local_port = listener.local_addr().map_err(failed)?.port();
        let (state_tx, state_rx) = watch::channel(TunnelState::Active);
        let shared = Arc::new(Shared {
            session: RwLock::new(Some(initial)),
            reconnect_lock: Mutex::new(()),
            state: state_tx,
            params,
            target_host: host.to_string(),
            target_port: port,
        });

        let listener_task = {
            let shared = shared.clone();
            tokio::spawn(async move {
                loop {
                    match listener.accept().await {
                        Ok((mut socket, origin)) => {
                            let shared = shared.clone();
                            tokio::spawn(async move {
                                match shared.open_channel(origin).await {
                                    Ok(channel) => {
                                        let mut stream = channel.into_stream();
                                        let _ =
                                            tokio::io::copy_bidirectional(&mut socket, &mut stream)
                                                .await;
                                    }
                                    Err(error) => {
                                        log::warn!("{error}");
                                    }
                                }
                            });
                        }
                        Err(error) => {
                            shared.mark_failed(&format!(
                                "El listener local del túnel SSH falló: {error}"
                            ));
                            break;
                        }
                    }
                }
            })
        };
        let supervisor_task = {
            let shared = shared.clone();
            tokio::spawn(async move {
                loop {
                    tokio::time::sleep(SESSION_CHECK_INTERVAL).await;
                    if shared.state() == TunnelState::Failed {
                        break;
                    }
                    let current = shared.current().await;
                    let closed = match &current {
                        Some(session) => session.is_closed(),
                        None => true,
                    };
                    if !closed {
                        continue;
                    }
                    if let Some(session) = current {
                        shared.invalidate(&session).await;
                    }
                    if shared.reconnect().await.is_err() {
                        break;
                    }
                }
            })
        };

        Ok(Self {
            local_port,
            shared,
            state_rx,
            tasks: vec![listener_task, supervisor_task],
        })
    }

    /// Espera a que el túnel esté activo o devuelve un error SSH claro si falló.
    pub async fn ready(&self) -> Result<()> {
        let mut rx = self.state_rx.clone();
        loop {
            let state = *rx.borrow_and_update();
            match state {
                TunnelState::Active => return Ok(()),
                TunnelState::Failed => return Err(AppError::Ssh(TUNNEL_LOST.into())),
                TunnelState::Reconnecting => {
                    rx.changed()
                        .await
                        .map_err(|_| AppError::Ssh(TUNNEL_LOST.into()))?;
                }
            }
        }
    }

    pub fn map_error(&self, error: AppError) -> AppError {
        self.shared.error_for(error)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use russh::keys::parse_public_key_base64;

    const KEY_A: &str = "AAAAC3NzaC1lZDI1NTE5AAAAIJdD7y3aLq454yWBdwLWbieU1ebz9/cu7/QEXn9OIeZJ";
    const KEY_B: &str = "AAAAC3NzaC1lZDI1NTE5AAAAIA6rWI3G2sz07DnfFlrouTcysQlj2P+jpNSOEWD9OJ3X";

    fn public_key(encoded: &str) -> PublicKey {
        parse_public_key_base64(encoded).unwrap()
    }

    fn server_key(encoded: &str) -> PublicKeyOrCertificate {
        PublicKeyOrCertificate::PublicKey {
            key: public_key(encoded),
            hash_alg: Some(HashAlg::Sha256),
        }
    }

    fn host_info(encoded: &str) -> HostKeyInfo {
        let key = public_key(encoded);
        HostKeyInfo {
            host: "localhost".into(),
            port: 2222,
            fingerprint: key.fingerprint(HashAlg::Sha256).to_string(),
            algorithm: key.algorithm().as_str().to_string(),
            key,
        }
    }

    fn check_for(known_hosts: &Path, trusted: Option<&str>) -> HostCheck {
        HostCheck {
            host: "localhost".into(),
            port: 2222,
            known_hosts: known_hosts.to_path_buf(),
            trusted_fingerprint: trusted.map(str::to_string),
            outcome: Arc::new(StdMutex::new(HostCheckOutcome::Checking)),
        }
    }

    fn outcome(check: &HostCheck) -> HostCheckOutcome {
        check.outcome.lock().unwrap().clone()
    }

    #[tokio::test]
    async fn acepta_clave_registrada_y_detecta_cambio_en_known_hosts() {
        let dir = tempfile::tempdir().unwrap();
        let known_hosts = dir.path().join("known_hosts");
        std::fs::write(
            &known_hosts,
            format!("[localhost]:2222 ssh-ed25519 {KEY_A}\n"),
        )
        .unwrap();

        let mut known = check_for(&known_hosts, None);
        let accepted = client::Handler::check_server_key(&mut known, &server_key(KEY_A))
            .await
            .unwrap();
        assert!(accepted);
        assert!(matches!(outcome(&known), HostCheckOutcome::Known));

        let mut changed = check_for(&known_hosts, None);
        let accepted = client::Handler::check_server_key(&mut changed, &server_key(KEY_B))
            .await
            .unwrap();
        assert!(!accepted);
        match outcome(&changed) {
            HostCheckOutcome::Changed(info) => {
                assert_eq!(info.fingerprint, host_info(KEY_B).fingerprint);
                assert_eq!(info.algorithm, "ssh-ed25519");
            }
            other => panic!("se esperaba Changed, se obtuvo {other:?}"),
        }
    }

    #[tokio::test]
    async fn desconocido_acepta_solo_la_huella_confirmada() {
        let dir = tempfile::tempdir().unwrap();
        let known_hosts = dir.path().join("known_hosts");

        let mut unknown = check_for(&known_hosts, None);
        let accepted = client::Handler::check_server_key(&mut unknown, &server_key(KEY_A))
            .await
            .unwrap();
        assert!(!accepted);
        let HostCheckOutcome::Unknown(info) = outcome(&unknown) else {
            panic!("se esperaba Unknown");
        };
        assert_eq!(info.host, "localhost");
        assert_eq!(info.port, 2222);
        assert_eq!(info.public_info().fingerprint, host_info(KEY_A).fingerprint);

        let trusted_fingerprint = host_info(KEY_A).fingerprint;
        let mut trusted = check_for(&known_hosts, Some(&trusted_fingerprint));
        let accepted = client::Handler::check_server_key(&mut trusted, &server_key(KEY_A))
            .await
            .unwrap();
        assert!(accepted);
        assert!(matches!(outcome(&trusted), HostCheckOutcome::Trusted(_)));

        let other_fingerprint = host_info(KEY_B).fingerprint;
        let mut mismatch = check_for(&known_hosts, Some(&other_fingerprint));
        let accepted = client::Handler::check_server_key(&mut mismatch, &server_key(KEY_A))
            .await
            .unwrap();
        assert!(!accepted);
        assert!(matches!(outcome(&mismatch), HostCheckOutcome::Mismatch));
    }

    #[tokio::test]
    async fn known_hosts_invalido_devuelve_error_controlado() {
        let dir = tempfile::tempdir().unwrap();
        let known_hosts = dir.path().join("known_hosts");
        std::fs::write(&known_hosts, "[localhost]:2222 ssh-ed25519 no-es-base64\n").unwrap();

        let mut check = check_for(&known_hosts, None);
        let accepted = client::Handler::check_server_key(&mut check, &server_key(KEY_A))
            .await
            .unwrap();
        assert!(!accepted);
        match outcome(&check) {
            HostCheckOutcome::Failed(message) => assert!(message.contains("known_hosts")),
            other => panic!("se esperaba Failed, se obtuvo {other:?}"),
        }
    }

    #[test]
    fn traduce_estados_de_verificacion_a_errores_de_aplicacion() {
        let info = host_info(KEY_A);
        let unknown = host_error(
            &HostCheckOutcome::Unknown(info.clone()),
            russh::Error::Disconnect,
        );
        match unknown {
            AppError::SshHostUnknown(public) => {
                assert_eq!(public.host, "localhost");
                assert_eq!(public.port, 2222);
                assert_eq!(public.fingerprint, info.fingerprint);
                assert_eq!(public.algorithm, "ssh-ed25519");
            }
            other => panic!("se esperaba SshHostUnknown, se obtuvo {other:?}"),
        }

        let changed = host_error(
            &HostCheckOutcome::Changed(info.clone()),
            russh::Error::Disconnect,
        );
        assert!(matches!(changed, AppError::SshHostChanged(_)));

        let mismatch = host_error(&HostCheckOutcome::Mismatch, russh::Error::Disconnect);
        assert!(mismatch.detail().contains("huella confirmada"));

        let unsupported = host_error(&HostCheckOutcome::Unsupported, russh::Error::Disconnect);
        assert!(unsupported.detail().contains("certificado de host"));

        let failed = host_error(
            &HostCheckOutcome::Failed("fallo concreto".into()),
            russh::Error::Disconnect,
        );
        assert_eq!(failed.detail(), "fallo concreto");

        let fallback = host_error(&HostCheckOutcome::Known, russh::Error::Disconnect);
        assert!(fallback.detail().contains("Disconnected"));
    }

    #[test]
    fn compara_huellas_ignorando_mayusculas_y_espacios() {
        let info = host_info(KEY_A);
        assert!(info.matches(&info.fingerprint));
        assert!(info.matches(&format!("  {}  ", info.fingerprint.to_uppercase())));
        assert!(!info.matches(&host_info(KEY_B).fingerprint));
    }

    #[test]
    fn expande_home_en_rutas_conocidas() {
        assert_eq!(
            expand_home("/tmp/known_hosts"),
            PathBuf::from("/tmp/known_hosts")
        );
        assert_eq!(
            expand_home("relativa/known_hosts"),
            PathBuf::from("relativa/known_hosts")
        );
        let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));
        if let Some(home) = home {
            let home = PathBuf::from(home);
            assert_eq!(expand_home("~"), home);
            assert_eq!(
                expand_home("~/.ssh/known_hosts"),
                home.join(".ssh").join("known_hosts")
            );
            assert_eq!(
                default_known_hosts_path().unwrap(),
                home.join(".ssh").join("known_hosts")
            );
        }
    }
}
