# NautilusDB

Cliente de escritorio open source para PostgreSQL, MariaDB/MySQL, SQLite, MongoDB y Redis.

## Funciones
- Perfiles de conexión con SSL y túnel SSH; contraseñas en el llavero del sistema.
- Explorador de objetos, pestañas, editor de consultas e historial.
- Resultados en cuadrícula o árbol JSON, paginados.
- Importación de scripts `.sql` y apertura de archivos SQLite.

## Instalación
Descarga el instalador desde [Releases](https://github.com/programmerbaez/NautilusDB/releases).
Las versiones actuales **no están firmadas** con un certificado de desarrollador:

- **macOS 12+:** si el sistema bloquea la app, ve a Ajustes del Sistema, Privacidad y seguridad, y elige «Abrir igualmente».
- **Windows 10/11:** en SmartScreen, «Más información» y «Ejecutar de todas formas».
- **Linux x64:** AppImage (`chmod +x`), deb o rpm. Se necesita un servicio de llavero (GNOME Keyring o KWallet).

## Uso
- El túnel SSH solo acepta servidores presentes en `~/.ssh/known_hosts`.
- El editor ejecuta las sentencias sin pedir confirmación.
- El historial se guarda sin cifrar en el equipo.

## Desarrollo
Requisitos: Node 22, Rust estable y los [prerrequisitos de Tauri](https://tauri.app/start/prerequisites/).
En Linux hace falta además `libdbus-1-dev`.

    npm install
    npm run tauri dev
    npm run tauri build

## Publicar una versión
1. Actualiza la versión en `package.json`, `src-tauri/Cargo.toml` y `src-tauri/tauri.conf.json`.
2. Ejecuta `npm install` y `cargo check --manifest-path src-tauri/Cargo.toml` para actualizar los lockfiles.
3. Haz commit y crea la etiqueta: `git tag v0.1.0 && git push origin main v0.1.0`.
4. Revisa el borrador en Releases y publícalo.

## Licencia
[MIT](LICENSE)
