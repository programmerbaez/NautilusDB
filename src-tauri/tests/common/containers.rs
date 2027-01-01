use std::{
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicU64, Ordering},
        OnceLock,
    },
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

static NEXT: AtomicU64 = AtomicU64::new(0);

/// Detecta Docker una sola vez; si no está disponible las pruebas se omiten.
pub fn docker_available() -> bool {
    static AVAILABLE: OnceLock<bool> = OnceLock::new();
    *AVAILABLE.get_or_init(|| {
        Command::new("docker")
            .args(["info", "--format", "{{.OSType}}"])
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .output()
            .map(|output| {
                output.status.success() && String::from_utf8_lossy(&output.stdout).trim() == "linux"
            })
            .unwrap_or(false)
    })
}

/// Contenedor efímero con puerto local aleatorio y limpieza al soltarlo.
pub struct EphemeralContainer {
    name: String,
    port: u16,
}

impl EphemeralContainer {
    pub fn start(
        tag: &str,
        image: &str,
        container_port: u16,
        envs: &[(&str, &str)],
        args: &[&str],
    ) -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let serial = NEXT.fetch_add(1, Ordering::Relaxed);
        let name = format!(
            "nautilusdb-it-{tag}-{}-{nanos}-{serial}",
            std::process::id()
        );
        let mut command = Command::new("docker");
        command
            .args(["run", "-d", "--rm", "--name", &name])
            .args(["-p", &format!("127.0.0.1::{container_port}")]);
        for (key, value) in envs {
            command.arg("-e").arg(format!("{key}={value}"));
        }
        command.arg(image).args(args);

        let output = command
            .output()
            .unwrap_or_else(|error| panic!("No se pudo ejecutar Docker: {error}"));
        if !output.status.success() {
            panic!(
                "No se pudo iniciar el contenedor {image}: {}",
                String::from_utf8_lossy(&output.stderr).trim()
            );
        }

        let mut container = Self { name, port: 0 };
        container.port = wait_mapped_port(&container.name, container_port);
        container
    }

    pub fn port(&self) -> u16 {
        self.port
    }
}

impl Drop for EphemeralContainer {
    fn drop(&mut self) {
        let _ = Command::new("docker")
            .args(["rm", "-f", &self.name])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
}

fn wait_mapped_port(name: &str, container_port: u16) -> u16 {
    let target = format!("{container_port}/tcp");
    for _ in 0..50 {
        let output = Command::new("docker")
            .args(["port", name, &target])
            .output();
        if let Ok(output) = output {
            if output.status.success() {
                let stdout = String::from_utf8_lossy(&output.stdout);
                if let Some(port) = parse_port(&stdout) {
                    return port;
                }
            }
        }
        thread::sleep(Duration::from_millis(100));
    }
    panic!("No se pudo resolver el puerto {target} del contenedor {name}");
}

fn parse_port(output: &str) -> Option<u16> {
    output
        .lines()
        .find_map(|line| line.trim().rsplit(':').next()?.parse::<u16>().ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extrae_el_puerto_del_mapeo_de_docker() {
        assert_eq!(parse_port("127.0.0.1:49153\n"), Some(49153));
        assert_eq!(parse_port("[::]:5432\n127.0.0.1:5433\n"), Some(5432));
        assert_eq!(parse_port(""), None);
        assert_eq!(parse_port("sin puerto"), None);
    }
}
