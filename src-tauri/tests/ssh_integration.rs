use std::{
    env,
    ffi::OsString,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use nautilusdb_lib::{
    error::AppError,
    profiles::{SshAuth, SshConfig},
    ssh::Tunnel,
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::watch,
    task::JoinHandle,
};

fn enabled() -> bool {
    env::var("NAUTILUSDB_SSH_TEST").ok().as_deref() == Some("1")
}

fn ssh_host() -> String {
    env::var("NAUTILUSDB_SSH_HOST").unwrap_or_else(|_| "127.0.0.1".into())
}

fn ssh_port() -> u16 {
    env::var("NAUTILUSDB_SSH_PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(2222)
}

fn ssh_user() -> String {
    env::var("NAUTILUSDB_SSH_USER").unwrap_or_else(|_| "nautilus".into())
}

fn ssh_password() -> String {
    env::var("NAUTILUSDB_SSH_PASSWORD").unwrap_or_else(|_| "nautilus-pass".into())
}

fn key_path() -> PathBuf {
    env::var("NAUTILUSDB_SSH_KEY")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("ssh-it/client_ed25519"))
}

fn known_hosts_env() -> PathBuf {
    env::var("NAUTILUSDB_SSH_KNOWN_HOSTS")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("ssh-it/known_hosts"))
}

fn target_host() -> String {
    env::var("NAUTILUSDB_SSH_TARGET_HOST").unwrap_or_else(|_| "127.0.0.1".into())
}

fn ssh_config(host: &str, port: u16, auth: SshAuth, key: &str) -> SshConfig {
    SshConfig {
        host: host.into(),
        port,
        user: ssh_user(),
        key_path: key.into(),
        auth: Some(auth),
    }
}

fn temp_dir(tag: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = env::temp_dir().join(format!("nautilusdb-{tag}-{}-{nanos}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

async fn spawn_echo() -> (u16, JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let task = tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            tokio::spawn(async move {
                let mut buffer = [0u8; 1024];
                loop {
                    match socket.read(&mut buffer).await {
                        Ok(0) | Err(_) => break,
                        Ok(size) => {
                            if socket.write_all(&buffer[..size]).await.is_err() {
                                break;
                            }
                        }
                    }
                }
            });
        }
    });
    (port, task)
}

async fn echo_through(local_port: u16, message: &[u8]) -> std::io::Result<Vec<u8>> {
    let mut stream = TcpStream::connect(("127.0.0.1", local_port)).await?;
    stream.write_all(message).await?;
    let mut reply = vec![0u8; message.len()];
    stream.read_exact(&mut reply).await?;
    Ok(reply)
}

async fn assert_echo(local_port: u16, message: &[u8]) {
    let reply = tokio::time::timeout(Duration::from_secs(5), echo_through(local_port, message))
        .await
        .expect("la ida y vuelta por el túnel agotó el tiempo")
        .expect("la ida y vuelta por el túnel falló");
    assert_eq!(reply, message);
}

struct TcpProxy {
    port: u16,
    paused: Arc<AtomicBool>,
    generation: watch::Sender<u64>,
    task: JoinHandle<()>,
}

impl TcpProxy {
    async fn start(target_host: String, target_port: u16) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let paused = Arc::new(AtomicBool::new(false));
        let (generation, _) = watch::channel(0u64);
        let task = {
            let paused = paused.clone();
            let generation = generation.clone();
            tokio::spawn(async move {
                while let Ok((mut inbound, _)) = listener.accept().await {
                    if paused.load(Ordering::SeqCst) {
                        drop(inbound);
                        continue;
                    }
                    let target_host = target_host.clone();
                    let mut cut = generation.subscribe();
                    tokio::spawn(async move {
                        let Ok(mut outbound) =
                            TcpStream::connect((target_host.as_str(), target_port)).await
                        else {
                            return;
                        };
                        tokio::select! {
                            _ = tokio::io::copy_bidirectional(&mut inbound, &mut outbound) => {}
                            _ = cut.changed() => {}
                        }
                    });
                }
            })
        };
        Self {
            port,
            paused,
            generation,
            task,
        }
    }

    fn pause(&self) {
        self.paused.store(true, Ordering::SeqCst);
        let next = *self.generation.borrow() + 1;
        self.generation.send_replace(next);
    }

    fn resume(&self) {
        self.paused.store(false, Ordering::SeqCst);
    }
}

impl Drop for TcpProxy {
    fn drop(&mut self) {
        self.task.abort();
    }
}

struct AgentGuard {
    child: Child,
    dir: PathBuf,
    socket: PathBuf,
}

impl AgentGuard {
    async fn start(key: &Path) -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        // /tmp mantiene el socket dentro del límite de longitud que exige ssh-agent.
        let dir = PathBuf::from("/tmp").join(format!("n-ssh-{}-{nanos}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let socket = dir.join("s");
        let child = Command::new("ssh-agent")
            .args(["-D", "-a"])
            .arg(&socket)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("ssh-agent debe estar instalado");
        let deadline = Instant::now() + Duration::from_secs(5);
        while !socket.exists() {
            assert!(Instant::now() < deadline, "ssh-agent no creó el socket");
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
        let status = Command::new("ssh-add")
            .arg(key)
            .env("SSH_AUTH_SOCK", &socket)
            .status()
            .expect("ssh-add debe estar instalado");
        assert!(status.success(), "ssh-add debe cargar la clave");
        Self { child, dir, socket }
    }
}

impl Drop for AgentGuard {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

struct EnvGuard {
    key: &'static str,
    previous: Option<OsString>,
}

impl EnvGuard {
    fn set(key: &'static str, value: impl AsRef<std::ffi::OsStr>) -> Self {
        let previous = env::var_os(key);
        env::set_var(key, value);
        Self { key, previous }
    }
}

impl Drop for EnvGuard {
    fn drop(&mut self) {
        match &self.previous {
            Some(value) => env::set_var(self.key, value),
            None => env::remove_var(self.key),
        }
    }
}

fn unexpected<T>(result: Result<T, AppError>) -> AppError {
    match result {
        Ok(_) => panic!("se esperaba un error SSH y la operación tuvo éxito"),
        Err(error) => error,
    }
}

#[tokio::test]
async fn ssh_host_conocido_admite_password_clave_y_agente() {
    if !enabled() {
        eprintln!("Prueba de integración SSH omitida: define NAUTILUSDB_SSH_TEST=1.");
        return;
    }
    let known_hosts = known_hosts_env();
    let host = ssh_host();
    let port = ssh_port();
    let (target_port, echo) = spawn_echo().await;
    let target = target_host();

    let password = Tunnel::open_with(
        &ssh_config(&host, port, SshAuth::Password, ""),
        Some(&ssh_password()),
        &target,
        target_port,
        None,
        Some(&known_hosts),
    )
    .await
    .unwrap();
    assert_echo(password.local_port, b"password").await;
    drop(password);

    let key = key_path();
    let key_text = key.display().to_string();
    let public_key = Tunnel::open_with(
        &ssh_config(&host, port, SshAuth::Key, &key_text),
        None,
        &target,
        target_port,
        None,
        Some(&known_hosts),
    )
    .await
    .unwrap();
    assert_echo(public_key.local_port, b"clave").await;
    drop(public_key);

    {
        let agent = AgentGuard::start(&key).await;
        let _env = EnvGuard::set("SSH_AUTH_SOCK", &agent.socket);
        let tunnel = Tunnel::open_with(
            &ssh_config(&host, port, SshAuth::Agent, ""),
            None,
            &target,
            target_port,
            None,
            Some(&known_hosts),
        )
        .await
        .unwrap();
        assert_echo(tunnel.local_port, b"agente").await;
    }

    echo.abort();
}

#[tokio::test]
async fn ssh_host_desconocido_pide_huella_y_registra_al_confirmar() {
    if !enabled() {
        eprintln!("Prueba de integración SSH omitida: define NAUTILUSDB_SSH_TEST=1.");
        return;
    }
    let dir = temp_dir("ssh-unknown");
    let known_hosts = dir.join("known_hosts");
    let host = ssh_host();
    let port = ssh_port();
    let (target_port, echo) = spawn_echo().await;
    let target = target_host();
    let ssh = ssh_config(&host, port, SshAuth::Password, "");
    let password = ssh_password();

    let info = match Tunnel::open_with(
        &ssh,
        Some(&password),
        &target,
        target_port,
        None,
        Some(&known_hosts),
    )
    .await
    {
        Ok(_) => panic!("un host desconocido no debe conectarse sin confirmación"),
        Err(AppError::SshHostUnknown(info)) => info,
        Err(other) => panic!("se esperaba SshHostUnknown y llegó {other:?}"),
    };
    assert_eq!(info.host, host);
    assert_eq!(info.port, port);
    assert!(
        info.fingerprint.starts_with("SHA256:"),
        "huella inesperada: {}",
        info.fingerprint
    );
    assert!(
        info.algorithm.starts_with("ssh-"),
        "algoritmo inesperado: {}",
        info.algorithm
    );
    assert!(
        !known_hosts.exists(),
        "no debe escribirse known_hosts sin confirmación"
    );

    let mismatch = unexpected(
        Tunnel::open_with(
            &ssh,
            Some(&password),
            &target,
            target_port,
            Some("SHA256:huella-incorrecta"),
            Some(&known_hosts),
        )
        .await,
    );
    assert!(matches!(mismatch, AppError::Ssh(_)), "{mismatch:?}");
    assert!(
        mismatch.detail().contains("huella confirmada no coincide"),
        "{}",
        mismatch.detail()
    );
    assert!(
        !known_hosts.exists(),
        "una huella que no coincide no debe crear known_hosts"
    );

    let accepted = Tunnel::open_with(
        &ssh,
        Some(&password),
        &target,
        target_port,
        Some(&info.fingerprint),
        Some(&known_hosts),
    )
    .await
    .unwrap();
    assert_echo(accepted.local_port, b"confiado").await;
    drop(accepted);

    let contents = std::fs::read_to_string(&known_hosts).unwrap();
    let expected = format!("[{}]:{} ", info.host, info.port);
    assert!(
        contents.lines().any(|line| line.starts_with(&expected)),
        "known_hosts sin la entrada esperada: {contents}"
    );

    let known = Tunnel::open_with(
        &ssh,
        Some(&password),
        &target,
        target_port,
        None,
        Some(&known_hosts),
    )
    .await
    .unwrap();
    assert_echo(known.local_port, b"conocido").await;
    drop(known);

    let kind = if info.algorithm.contains("ed25519") {
        "ed25519"
    } else if info.algorithm.contains("ecdsa") {
        "ecdsa"
    } else {
        "rsa"
    };
    let other_key = dir.join("other_host_key");
    let generated = Command::new("ssh-keygen")
        .args(["-q", "-t", kind, "-N", "", "-f"])
        .arg(&other_key)
        .status()
        .expect("ssh-keygen debe estar instalado");
    assert!(generated.success(), "no se pudo generar una clave distinta");
    let pub_key = std::fs::read_to_string(dir.join("other_host_key.pub")).unwrap();
    let parts: Vec<&str> = pub_key.split_whitespace().collect();
    let changed_file = dir.join("known_hosts_changed");
    let changed_line = format!("[{}]:{} {} {}\n", info.host, info.port, parts[0], parts[1]);
    std::fs::write(&changed_file, &changed_line).unwrap();
    let changed = unexpected(
        Tunnel::open_with(
            &ssh,
            Some(&password),
            &target,
            target_port,
            None,
            Some(&changed_file),
        )
        .await,
    );
    match changed {
        AppError::SshHostChanged(changed_info) => {
            assert_eq!(changed_info.host, host);
            assert_eq!(changed_info.port, port);
            assert_eq!(changed_info.fingerprint, info.fingerprint);
        }
        other => panic!("se esperaba SshHostChanged y llegó {other:?}"),
    }
    assert_eq!(
        std::fs::read_to_string(&changed_file).unwrap(),
        changed_line,
        "known_hosts no debe modificarse cuando la clave cambió"
    );

    echo.abort();
    let _ = std::fs::remove_dir_all(dir);
}

async fn wait_failed(tunnel: &Tunnel) -> AppError {
    let deadline = tokio::time::Instant::now() + Duration::from_secs(20);
    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            panic!("el túnel no informó del fallo a tiempo");
        }
        match tokio::time::timeout(remaining, tunnel.ready()).await {
            Ok(Err(error)) => return error,
            Ok(Ok(())) => tokio::time::sleep(Duration::from_millis(150)).await,
            Err(_) => panic!("tiempo agotado esperando el fallo del túnel"),
        }
    }
}

#[tokio::test]
async fn ssh_tunel_se_recupera_tras_un_corte_y_falla_con_error_claro() {
    if !enabled() {
        eprintln!("Prueba de integración SSH omitida: define NAUTILUSDB_SSH_TEST=1.");
        return;
    }
    let dir = temp_dir("ssh-reconnect");
    let known_hosts = dir.join("known_hosts");
    let (target_port, echo) = spawn_echo().await;
    let target = target_host();
    let proxy = TcpProxy::start(ssh_host(), ssh_port()).await;
    let host = "127.0.0.1";
    let key = key_path().display().to_string();
    let ssh = ssh_config(host, proxy.port, SshAuth::Key, &key);

    let info =
        match Tunnel::open_with(&ssh, None, &target, target_port, None, Some(&known_hosts)).await {
            Ok(_) => panic!("el proxy con un host desconocido no debe conectar sin confirmación"),
            Err(AppError::SshHostUnknown(info)) => info,
            Err(other) => panic!("se esperaba SshHostUnknown y llegó {other:?}"),
        };
    let tunnel = Tunnel::open_with(
        &ssh,
        None,
        &target,
        target_port,
        Some(&info.fingerprint),
        Some(&known_hosts),
    )
    .await
    .unwrap();
    assert_echo(tunnel.local_port, b"antes").await;

    proxy.pause();
    tokio::time::sleep(Duration::from_millis(500)).await;
    proxy.resume();
    let deadline = tokio::time::Instant::now() + Duration::from_secs(12);
    let mut recovered = false;
    while tokio::time::Instant::now() < deadline {
        if let Ok(Ok(reply)) = tokio::time::timeout(
            Duration::from_secs(3),
            echo_through(tunnel.local_port, b"despues"),
        )
        .await
        {
            if reply == b"despues" {
                recovered = true;
                break;
            }
        }
        tokio::time::sleep(Duration::from_millis(150)).await;
    }
    assert!(recovered, "el túnel debe recuperarse tras el corte");
    tunnel.ready().await.unwrap();
    assert_echo(tunnel.local_port, b"recuperado").await;

    proxy.pause();
    let error = wait_failed(&tunnel).await;
    assert!(matches!(error, AppError::Ssh(_)), "{error:?}");
    assert_eq!(
        error.detail(),
        "El túnel SSH se perdió y no se pudo restablecer."
    );
    let failed_echo = tokio::time::timeout(
        Duration::from_secs(5),
        echo_through(tunnel.local_port, b"caido"),
    )
    .await
    .expect("la petición al túnel caído no debe bloquear");
    assert!(
        failed_echo.is_err(),
        "un túnel caído no debe devolver datos"
    );

    drop(tunnel);
    drop(proxy);
    echo.abort();
    let _ = std::fs::remove_dir_all(dir);
}
