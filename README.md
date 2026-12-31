# NautilusDB

Cliente de escritorio open source para PostgreSQL, MariaDB/MySQL, SQLite, MongoDB y Redis.

## Funciones
- Perfiles de conexión con SSL y túnel SSH; contraseñas en el llavero del sistema.
- Explorador de objetos, pestañas, editor de consultas e historial.
- Resultados en cuadrícula o árbol JSON, paginados.
- Importación de scripts `.sql` y apertura de archivos SQLite.
- Actualizaciones automáticas firmadas con canales estable y beta.
- Registro local redactado y exportación de diagnóstico desde «Acerca de».

## Instalación
Descarga el instalador desde [Releases](https://github.com/programmerbaez/NautilusDB/releases).

Los releases publicados con los secretos de firma configurados están firmados y notarizados.
Si un release se publica sin credenciales de sistema operativo (variable `ALLOW_UNSIGNED_RELEASE=true`),
el sistema puede avisar:
- **macOS 12+:** Ajustes del Sistema, Privacidad y seguridad, «Abrir igualmente».
- **Windows 10/11:** en SmartScreen, «Más información» y «Ejecutar de todas formas».

Artefactos por plataforma:
- **macOS universal (Apple Silicon e Intel):** `.dmg`; actualizador `.app.tar.gz` + `.sig`; `SHA256SUMS-macos.txt`.
- **Windows x64:** instalador NSIS `-setup.exe` y MSI; actualizador `.exe.sig` / `.msi.sig`; `SHA256SUMS-windows.txt`.
- **Linux x64:** AppImage (con `.sig` para el actualizador), `.deb` y `.rpm`; `SHA256SUMS-linux.txt`. El AppImage necesita FUSE 2 (`libfuse2` en Debian/Ubuntu) o ejecutarse con `--appimage-extract-and-run`; la app usa GNOME Keyring o KWallet para las contraseñas.

Los checksums `SHA256SUMS-*.txt` se adjuntan a cada borrador para verificar las descargas.

## Actualizaciones
La app comprueba actualizaciones al arrancar y desde «Acerca de» → **Actualizaciones**, donde también se elige el canal:

- **Estable:** `https://github.com/programmerbaez/NautilusDB/releases/latest/download/latest.json`
- **Beta:** `https://github.com/programmerbaez/NautilusDB/releases/download/beta/latest.json` (release rodante que se actualiza al publicar un prerelease).

Cada artefacto se verifica con la clave pública de `plugins.updater.pubkey` antes de instalarlo; si la firma no coincide, la actualización se rechaza. Para configurar la clave en un fork:

    npm run tauri signer generate -- -w ~/.tauri/nautilusdb.key
    # Copia el contenido de ~/.tauri/nautilusdb.key.pub en plugins.updater.pubkey
    # de src-tauri/tauri.conf.json y guarda la clave privada como secreto de CI.

## Uso
- El túnel SSH solo acepta servidores presentes en `~/.ssh/known_hosts`.
- El editor ejecuta las sentencias sin pedir confirmación.
- El historial se guarda sin cifrar en el equipo.

## Desarrollo
Requisitos: Node 22, Rust estable y los [prerrequisitos de Tauri](https://tauri.app/start/prerequisites/).
En Linux hace falta además `libdbus-1-dev`.

    npm install
    npm run tauri dev
    npm run check
    cargo test --manifest-path src-tauri/Cargo.toml
    cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings

Para compilar un paquete local con artefactos de actualizador hace falta la clave privada de firma:

    TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/nautilusdb.key)" npm run tauri build

El binario admite `--version` y la variable `NAUTILUSDB_SMOKE_TEST=1` (arranca y sale con código 0) para el smoke test de CI.

## Publicar una versión
El pipeline `.github/workflows/release.yml` se dispara al empujar una etiqueta `v*`, valida que la etiqueta coincida con la versión en `package.json`, `src-tauri/Cargo.toml` y `src-tauri/tauri.conf.json`, compila en macOS/Windows/Linux, firma, verifica los artefactos y crea un **borrador** de release con notas automáticas y checklist. Nunca publica solo.

1. Actualiza la versión en `package.json`, `src-tauri/Cargo.toml` y `src-tauri/tauri.conf.json`, y añade la sección en `CHANGELOG.md`.
2. Actualiza lockfiles: `npm install` y `cargo check --manifest-path src-tauri/Cargo.toml`.
3. Comprueba la coherencia y la configuración del actualizador: `npm run check:release`.
4. Haz commit y crea la etiqueta: `git tag v0.1.0 && git push origin main v0.1.0`.
5. Revisa el borrador en Releases (notas, `latest.json`, checksums y firmas) y publícalo.
6. Al publicar, los releases estables quedan en `/releases/latest/download/latest.json`; los prereleases (`v1.2.3-beta.1`) actualizan automáticamente el canal beta mediante `.github/workflows/beta-channel.yml`.

Las notas se generan con `node scripts/release.mjs notes`: toman la sección del `CHANGELOG.md` para la versión y, si no existe, usan los commits desde la etiqueta anterior.

### Secretos y variables de firma
Configúralos en Settings → Secrets and variables → Actions.

| Secreto | Uso |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | **Obligatorio.** Clave privada de firma de actualizaciones (contenido o ruta). |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Contraseña de la clave anterior, si existe. |
| `APPLE_CERTIFICATE` | `.p12` de Developer ID Application en base64. |
| `APPLE_CERTIFICATE_PASSWORD` | Contraseña del `.p12`. |
| `APPLE_ID` | Cuenta de Apple para notarizar. |
| `APPLE_PASSWORD` | Contraseña de aplicación de Apple. |
| `APPLE_TEAM_ID` | Team ID de Apple. |
| `APPLE_SIGNING_IDENTITY` | Opcional; si falta se detecta del certificado importado. |
| `KEYCHAIN_PASSWORD` | Opcional; si falta se genera uno temporal. |
| `WINDOWS_CERTIFICATE` | `.pfx` de firma de código en base64. |
| `WINDOWS_CERTIFICATE_PASSWORD` | Contraseña del `.pfx`. |

- Si faltan secretos de macOS (`APPLE_*`) o Windows (`WINDOWS_*`), el job falla con un mensaje que indica exactamente qué falta.
- La clave de actualizador (`TAURI_SIGNING_PRIVATE_KEY`) es siempre obligatoria; las actualizaciones firmadas no se pueden desactivar.
- Para publicar deliberadamente sin firma de macOS/Windows, define la variable de repositorio `ALLOW_UNSIGNED_RELEASE=true`; el pipeline avisa y genera builds ad-hoc/sin firmar, manteniendo igualmente la firma de actualizaciones.

## Licencia
[MIT](LICENSE)
