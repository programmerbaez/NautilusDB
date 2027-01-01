# Contribuir a NautilusDB

Gracias por querer mejorar NautilusDB. Esta guía explica cómo preparar el entorno, las convenciones del proyecto, las comprobaciones antes de abrir un cambio y el proceso de publicación.

## Antes de empezar

- Describe el problema o la propuesta en un issue antes de cambios grandes; usa las plantillas de `.github/ISSUE_TEMPLATE/` (error o mejora) y de pull request.
- Trabaja en una rama desde `main` y mantén los cambios enfocados.
- Los mensajes de commit siguen [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/) en español, por ejemplo `feat: traducir mensajes de error`, `fix: corregir tiempo de espera SSH` o `docs: ampliar modelo de seguridad`.
- Todo lo aportado se publica bajo la licencia MIT del proyecto.

## Entorno de desarrollo

Requisitos:

- **Node.js 22** y npm (versión usada en CI).
- **Rust stable** con Cargo, Clippy y rustfmt instalados con `rustup` (CI usa `dtolnay/rust-toolchain@stable` con `clippy` y `rustfmt`). Para auditar dependencias localmente instala `cargo-audit` con `cargo install cargo-audit --locked`.
- **Requisitos de Tauri v2** según el sistema operativo:
  - **macOS:** Xcode Command Line Tools (`xcode-select --install`).
  - **Windows:** Visual Studio Build Tools con el componente MSVC y WebView2.
  - **Linux (Debian/Ubuntu):**

        sudo apt-get install -y libwebkit2gtk-4.1-dev libayatana-appindicator3-dev \
          librsvg2-dev libxdo-dev libssl-dev libdbus-1-dev patchelf rpm xvfb

    `libdbus-1-dev` es necesario para el llavero del sistema. `xvfb` se usa en CI para ejecutar el smoke test sin pantalla; `patchelf` y `rpm` se usan en el empaquetado de releases.
- Para probar el llavero y las conexiones necesitas una base de datos real y un llavero desbloqueado (Llavero de acceso, Credential Manager, GNOME Keyring o KWallet).

Puesta en marcha:

    npm ci
    npm run tauri dev

`npm run dev` inicia solo la vista previa web en `http://localhost:1420`; sin el backend de Tauri no hay conexiones, llavero, actualizaciones ni exportación de diagnóstico.

## Estructura del proyecto

- `src/App.svelte`: estructura principal, cabecera, atajo de salto, atajos globales y montaje de diálogos.
- `src/lib/components/layout/`: `Sidebar`, `ConnectionDialog`, `Workspace`, `TabBar`, `AboutDialog`, `SettingsDialog` y `HelpDialog`.
- `src/lib/components/editor/`: `QueryEditor` (CodeMirror con resaltado por motor y etiqueta accesible).
- `src/lib/components/viewers/`: `DataGrid` (cuadrícula ARIA virtualizada) y `JsonTree`.
- `src/lib/components/ui/`: `Select` (listbox con teclado), `ToastRegion`, `Spinner`, `Skeleton`, `EmptyState` y `AlertMessage`.
- `src/lib/attachments/modal.ts`: acción `{@attach modal}` para diálogos nativos con trampa y restauración de foco.
- `src/lib/i18n/catalog.ts`: catálogo de textos de interfaz, ayuda estructurada, títulos/acciones de error por código y traducción de mensajes del backend.
- `src/lib/i18n/errors.ts`: interpretación de errores de Tauri y localización por código estable.
- `src/lib/stores/`: estado con runes de Svelte 5 (`locale`, `theme`, `session`, `workbench`, `updates`, `toast`).
- `tests/`: pruebas Playwright de accesibilidad (axe), teclado, maquetación y flujos críticos, con backend Tauri simulado en `tests/mock-tauri.ts`.
- `src/**/*.test.ts` y `src/test/setup.ts`: pruebas unitarias con Vitest y `@testing-library/svelte` sobre jsdom para stores, puente Tauri, errores y componentes.
- `src/lib/services/tauri-bridge.ts`: envoltorios tipados de los comandos Tauri.
- `src-tauri/src/commands/`: comandos de conexiones, consultas, información de la app, diagnóstico y actualizaciones.
- `src-tauri/src/drivers/`: implementaciones PostgreSQL, MariaDB/MySQL, SQLite, MongoDB y Redis.
- `src-tauri/src/error.rs`: `AppError`, códigos estables y acciones sugeridas.
- `src-tauri/src/logging.rs` y `diagnostics.rs`: registro JSON rotado con redacción y exportación de diagnóstico.
- `src-tauri/src/updater.rs`: canales estable/beta y comprobación/instalación firmada.
- `src-tauri/src/ssh.rs`, `security/`, `profiles.rs`, `query.rs`, `state.rs`: túnel SSH, TLS, perfiles, paginación (`LIMIT/OFFSET` en servidor y detección de sentencias) y estado compartido.
- `src-tauri/tests/`: pruebas de integración Rust; `sqlite_integration.rs` usa un archivo temporal real y `engines_integration.rs` levanta contenedores efímeros de PostgreSQL, MariaDB, MongoDB y Redis mediante `tests/common/containers.rs` (se omiten si Docker no está disponible).
- `scripts/ci/coverage.mjs`: valida sobre el informe LCOV que `query.rs`, `profiles.rs` y `drivers/sqlite.rs` alcancen la cobertura mínima del 80 %.
- `src-tauri/examples/bench_pagination.rs`: benchmark reproducible de paginación con 1M de filas en SQLite, PostgreSQL y MySQL/MariaDB.
- `docs/pagination-benchmark.md`: metodología, resultados medidos y comandos para reproducir el benchmark.
- `scripts/`: utilidades de versión, notas de release y verificación de artefactos.
- `.github/workflows/`: `ci.yml`, `release.yml` y `beta-channel.yml`.
- `.github/pull_request_template.md` y `.github/ISSUE_TEMPLATE/`: plantillas en español para pull requests e issues de error y mejora.

## Convenciones de código

### Frontend (Svelte 5 + TypeScript)

- TypeScript es estricto (`strict`, `noEmit`, `isolatedModules`, `verbatimModuleSyntax`). Usa `import type` para tipos y evita `any`.
- Usa runes de Svelte 5 (`$state`, `$derived`, `$props`) y `$state.raw` para resultados y objetos grandes.
- No guardes texto ya traducido en el estado ni en los stores: guarda el error original (`unknown`) o una clave de estado y traduce al renderizar. Así un cambio de idioma en **Ajustes** actualiza también los mensajes visibles sin recargar.
- Para errores en componentes usa `errorMessage(error)` de `$lib/i18n`; para estados derivados usa `t('clave', { parametro })`.

### Internacionalización (obligatorio para todo texto visible)

Todo texto visible para el usuario debe salir del catálogo; no debe quedar texto fijo en componentes Svelte, títulos, `aria-label`, `title`, `placeholder`, `alt`, ni en stores.

1. Añade la clave en `esMessages` y `enMessages` dentro de `src/lib/i18n/catalog.ts` (el tipo `Record<MessageKey, string>` obliga a que ambas estén).
2. En los componentes usa `t('clave')` o `t('clave', { nombre: valor })`; los parámetros se escriben `{nombre}` en el catálogo.
3. La ayuda integrada vive en `esHelp` y `enHelp` con la misma estructura (`shortcuts`, `engines`, `topics`). Al añadir un atajo en `App.svelte`, actualiza también la lista de atajos de ambos idiomas.
4. Los títulos y acciones por código de error viven en `esErrors` y `enErrors`; añade el código a `ErrorCodeKey` si es nuevo.
5. Los mensajes que llegan del backend en español se traducen en `enBackend` (`exact` o `patterns`). Si añades un mensaje de backend nuevo, agrega su traducción exacta o un patrón con grupos de captura.
6. La detección del idioma del sistema está en `src/lib/stores/locale.svelte.ts`: si algún idioma preferido empieza por `es`, se usa español; en cualquier otro caso, inglés. La preferencia se guarda en `localStorage` bajo `nautilus.locale`.

### Backend (Rust)

- Los comandos y drivers devuelven `Result<T>` de `src-tauri/src/error.rs`; no conviertas errores en cadenas ad hoc en la UI.
- Clasifica los errores en `ErrorCode` (`auth`, `network`, `ssl`, `ssh`, `ssh-host-unknown`, `ssh-host-changed`, `timeout`, `driver`, `invalid`, `keyring`, `storage`, `update`) y añade la acción sugerida en `ErrorCode::action`.
- `AppError::detail()` devuelve el detalle técnico sin prefijo ni acción; el catálogo del frontend traduce ese detalle cuando existe equivalencia. Si añades un mensaje de validación en español, su traducción al inglés debe ir en `enBackend`.
- Registra eventos con `logging::emit` o mediante los ayudantes de conexión/consulta, sin incluir contraseñas, tokens, cadenas de conexión ni contenido de consultas. Los registros de errores recientes se guardan con `diagnostics::record_error`.
- Respeta los límites existentes (tiempos de espera, tamaño de página configurable 100/500/1000/5000 con 500 por defecto, pools, confirmación explícita de hosts SSH desconocidos antes de escribir en `known_hosts`, importación `.sql` de hasta 50 MB) o actualiza la documentación si cambian.
- Añade pruebas unitarias para la lógica nueva (clasificación de errores, redacción, canales, consultas y consistencia entre páginas) y ejecuta Clippy sin advertencias.

### Accesibilidad (WCAG 2.1 AA)

- Usa elementos nativos con semántica correcta (`button`, `dialog`, `label`, `table`) antes que ARIA; añade ARIA solo para patrones compuestos (árbol, pestañas, listbox, cuadrícula).
- Todo control debe ser alcanzable con `Tab` y mostrar foco visible; no elimines el contorno global de `:focus-visible`. Los objetivos táctiles miden al menos 24 px (32 px en botones e iconos).
- Los diálogos usan `<dialog>` con `showModal()`, título enfocable (`data-dialog-title`) y `{@attach modal}`; no los sustituyas por capas `div` sin trampa y restauración de foco.
- Los cambios de estado se anuncian: `role="status"` para carga y éxito, `role="alert"` para errores, toasts cerrables con el botón **Cerrar notificación**.
- Usa los tokens de `src/app.css` (`--bg`, `--panel`, `--fg`, `--muted`, `--line`, `--control`, `--accent`); `tests/layout.spec.ts` comprueba el contraste AA en ambos temas, así que cualquier token nuevo debe mantenerlo.
- Respeta `prefers-reduced-motion` y evita animaciones imprescindibles para comprender el estado.
- Al añadir una pantalla o estado nuevo, añade una prueba axe en `tests/a11y.spec.ts` y, si tiene interacción por teclado, en `tests/interaction.spec.ts`.

## Pruebas y comprobaciones

Ejecuta antes de enviar un cambio:

| Comprobación | Comando |
| --- | --- |
| Tipos y Svelte | `npm run check` |
| Compilación del frontend | `npm run build` |
| Pruebas unitarias (Vitest/Testing Library) | `npm test` |
| Pruebas de accesibilidad, teclado, maquetación y flujos críticos | `npm run test:e2e` |
| Formato Rust (como CI) | `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check` |
| Clippy (como CI) | `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings` |
| Pruebas Rust | `cargo test --manifest-path src-tauri/Cargo.toml` |
| Cobertura Rust (≥ 80 % en `query.rs`, `profiles.rs` y `drivers/sqlite.rs`) | `cargo llvm-cov --manifest-path src-tauri/Cargo.toml --lcov --output-path lcov.info && node scripts/ci/coverage.mjs lcov.info 80` |
| Auditoría npm | `npm audit --audit-level=low` |
| Auditoría Rust | `cargo audit --file src-tauri/Cargo.lock` |
| Compilar binario | `cargo build --manifest-path src-tauri/Cargo.toml` |
| Benchmark de paginación (1M filas, SQLite) | `cargo run --manifest-path src-tauri/Cargo.toml --release --example bench_pagination -- sqlite` |
| Versión del binario | `./src-tauri/target/debug/nautilusdb --version` → `NautilusDB <versión>` |
| Smoke test | `NAUTILUSDB_SMOKE_TEST=1 ./src-tauri/target/debug/nautilusdb` (sale con código 0) |

En Windows el binario es `src-tauri/target/debug/nautilusdb.exe`. En Linux, el smoke test sin pantalla se ejecuta como en CI:

    NAUTILUSDB_SMOKE_TEST=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 WEBKIT_DISABLE_DMABUF_RENDERER=1 \
      xvfb-run -a ./src-tauri/target/debug/nautilusdb

### Pruebas unitarias

`npm test` ejecuta Vitest en modo no interactivo con jsdom, `@testing-library/svelte` y `@testing-library/jest-dom` (configuración en `vitest.config.ts` y polyfills de jsdom en `src/test/setup.ts`). Cubre `session.svelte.ts` (pestañas, `openObject`, `forget`, ejecución y paginación), `workbench.svelte.ts` (historial, límite 200, redacción de secretos, retención y preferencias de tamaño/divisor), `theme.svelte.ts`, `tauri-bridge.ts` (mapeo de comandos y fallback fuera de Tauri), `errors.ts` (`parseError`, `errorMessage`) y los componentes `DataGrid`, `JsonTree` y `Select`. `npm run test:unit:watch` inicia Vitest en modo vigilancia.

### Pruebas de interfaz

`npm run test:e2e` compila la app, la sirve con `vite preview` en `http://127.0.0.1:4173` y ejecuta Playwright con `--workers=2`:

- `tests/critical-flows.spec.ts`: flujos críticos de extremo a extremo (crear conexión, conectar, ejecutar consulta, paginar, importar SQL y cerrar pestaña) con IPC simulado y bloqueo de peticiones externas.

- `tests/a11y.spec.ts`: análisis axe (etiquetas `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) sobre inicio, área de trabajo, documentos JSON, error de consulta, diálogos, carga, toast y selector abierto, en tema claro y oscuro. Debe quedar sin violaciones.
- `tests/interaction.spec.ts`: navegación por teclado del enlace de salto, editor, árbol, pestañas, cuadrícula virtualizada, separador, historial, diálogos y selectores, con comprobaciones de foco.
- `tests/pagination.spec.ts`: tamaño de página configurable y persistente en **Ajustes**, aviso de límite y navegación entre páginas con los identificadores esperados.
- `tests/layout.spec.ts`: contraste AA de los tokens en ambos temas, objetivos táctiles mínimos, ventana 800×520 y zoom del 200 % (400×260).
- `tests/tls.spec.ts`: CA personalizada, mTLS y passphrase en **Nueva conexión**, validación de rutas inexistentes y pares incompletos, errores TLS traducidos, bloqueo de la verificación de host en MongoDB y accesibilidad del formulario.
- `tests/navigation.spec.ts`: selector de base en PostgreSQL y MariaDB, listado jerárquico de esquemas con expandir/colapsar y teclado, generación de SQL calificado por esquema/base, indicadores de base/esquema en editor y pestañas, recarga que conserva la base activa y consulta de objetos de la segunda base.

### Pruebas del backend Rust

Las pruebas unitarias viven en módulos `#[cfg(test)]` dentro de `src-tauri/src/`: `query.rs` (paginación, `single_statement`, división de sentencias y `safe_numbers`), `profiles.rs` (validación, importación/exportación, carga y guardado atómico con JSON corrupto o archivo inexistente), `drivers/redis_kv.rs` (división de argumentos con comillas y escapes), `commands/connections.rs` (normalización/validación de perfiles y resolución de secretos) y `ssh.rs` (`known_hosts`, huellas SHA256, `expand_home` y traducción de errores), además de los módulos de drivers, TLS, transferencia y registro.

Las pruebas de integración están en `src-tauri/tests/`. `sqlite_integration.rs` abre un archivo SQLite temporal real y ejercita `connect`, `ping`, `run_script`, `list_objects`, `default_query`, `execute_query` y la paginación, comprobando además la persistencia al reabrir el archivo. `engines_integration.rs` usa `tests/common/containers.rs` para arrancar contenedores efímeros con Docker (`postgres:16`, `mariadb:11`, `mongo:7` y `redis:7`), públicos aleatorios y limpieza con `docker rm -f`; valida conexión, `list_objects`, consulta, `default_query` y paginación, y se omite limpiamente cuando `docker info` falla. Las pruebas de integración con variables de entorno (`NAUTILUSDB_REDIS_TEST`, `NAUTILUSDB_MONGO_TEST`, `NAUTILUSDB_MULTIDB_TEST`, `NAUTILUSDB_SSH_TEST`, `NAUTILUSDB_TLS_TEST`) siguen omitiéndose si no se activan.

La cobertura se mide con `cargo-llvm-cov` y `llvm-tools-preview`; `scripts/ci/coverage.mjs` exige al menos 80 % en `src/query.rs`, `src/profiles.rs` y `src/drivers/sqlite.rs` y falla en caso contrario.

### Pruebas de integración TLS

`src-tauri/tests/tls_integration.rs` conecta con certificados autofirmados a PostgreSQL, MariaDB, MongoDB y Redis usando CA personalizada y mTLS. Requiere definir `NAUTILUSDB_TLS_TEST=1` y los certificados generados por `bash scripts/ci/tls-certs.sh tls-certs` (por defecto busca `tls-certs`, passphrase `nautilus-tls-test` y host `127.0.0.1`; los puertos y rutas se pueden ajustar con `NAUTILUSDB_TLS_*`). Sin `NAUTILUSDB_TLS_TEST=1` las pruebas se omiten para que `cargo test` funcione sin contenedores. El job `tls-integration` de CI levanta contenedores PostgreSQL, MariaDB, MongoDB y Redis con esos certificados y ejecuta la suite.

### Pruebas de integración con dos bases

`src-tauri/tests/multi_database_integration.rs` valida PostgreSQL y MariaDB con dos bases en el mismo servidor: `list_databases` incluye ambas bases, el cambio de base mediante un perfil clonado reconecta el pool y lista los objetos de la segunda base, PostgreSQL agrupa objetos de varios esquemas, `default_query` califica esquema/base y `execute_query` consulta la segunda base. Requiere `NAUTILUSDB_MULTIDB_TEST=1` y los dos motores levantados con `scripts/ci/init-multidb-postgres.sql` y `scripts/ci/init-multidb-mysql.sql`; los puertos, host y credenciales se ajustan con `NAUTILUSDB_MULTIDB_*` (por defecto `127.0.0.1`, PostgreSQL en `55433`, MariaDB en `53307`, usuario `nautilus` y contraseña `nautiluspass`). Sin `NAUTILUSDB_MULTIDB_TEST=1` las pruebas se omiten. El job `multidb-integration` de CI levanta PostgreSQL 16 y MariaDB 11 con esas bases y ejecuta la suite.

La primera vez ejecuta `npx playwright install chromium` (en CI se usa `--with-deps`). Playwright también arranca con el Chromium instalado si defines `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`; en macOS detecta automáticamente Brave si Playwright no tiene su navegador. Las pruebas no necesitan binario Rust: `tests/mock-tauri.ts` simula los comandos Tauri mediante `page.addInitScript`.

### Pruebas de integración SSH

`src-tauri/tests/ssh_integration.rs` valida el túnel contra un servidor SSH efímero: host conocido con contraseña, clave privada y `ssh-agent`; host desconocido que pide la huella SHA256 y solo escribe `known_hosts` tras confirmarla (y rechaza una huella que no coincide); clave de host cambiada rechazada sin modificar `known_hosts`; y recuperación del túnel tras un corte con proxy TCP más fallo claro cuando deja de poder reconectarse. Requiere `NAUTILUSDB_SSH_TEST=1`, `ssh-keygen`, `ssh-keyscan`, `ssh-agent`/`ssh-add` y un servidor SSH escuchando en `NAUTILUSDB_SSH_HOST:NAUTILUSDB_SSH_PORT` (por defecto `127.0.0.1:2222`), usuario `NAUTILUSDB_SSH_USER` (por defecto `nautilus`) con contraseña `NAUTILUSDB_SSH_PASSWORD` (por defecto `nautilus-pass`) y la clave pública de `NAUTILUSDB_SSH_KEY` (por defecto `ssh-it/client_ed25519`) autorizada; `NAUTILUSDB_SSH_KNOWN_HOSTS` apunta al `known_hosts` del servidor (por defecto `ssh-it/known_hosts`) y `NAUTILUSDB_SSH_TARGET_HOST` al host del eco TCP destino. El script `scripts/ci/ssh-keys.sh DIRECTORIO` genera la clave ed25519 efímera del cliente y el job `ssh-integration` de CI levanta `lscr.io/linuxserver/openssh-server`, crea `known_hosts` con `ssh-keyscan` y ejecuta `cargo test --test ssh_integration -- --nocapture --test-threads=1`. Sin `NAUTILUSDB_SSH_TEST=1` las pruebas se omiten.

CI (`.github/workflows/ci.yml`) ejecuta en Ubuntu los jobs `a11y` (`npm ci`, `npm test`, instalación de Chromium y `npm run test:e2e`, subiendo informes como artefacto), `coverage` (`cargo llvm-cov` y `scripts/ci/coverage.mjs` con umbral del 80 %, subiendo `lcov.info`), `ssh-integration` (servidor OpenSSH efímero en contenedor y `cargo test --test ssh_integration`), `tls-integration` (certificados OpenSSL, contenedores PostgreSQL, MariaDB, MongoDB y Redis y `cargo test --test tls_integration`), `multidb-integration` (contenedores PostgreSQL 16 y MariaDB 11 con dos bases cada uno y `cargo test --test multi_database_integration`), `redis-integration` y `mongodb-integration`, y, en Ubuntu, macOS y Windows, el job `check`: `npm ci`, `npm test`, `npm run check`, `npm run build`, `cargo fmt --check`, Clippy, `cargo test`, compilación y smoke test, además de comprobar que la versión de `package.json`, `src-tauri/Cargo.toml` y `src-tauri/tauri.conf.json` coincide y que `--version` devuelve `NautilusDB <versión>`. El job `audit` ejecuta `npm audit --audit-level=low` y `cargo audit` para fallar ante vulnerabilidades conocidas. Todos los jobs Rust usan `Swatinem/rust-cache` para cachear Cargo y los jobs de Node usan la caché de `actions/setup-node`; el job de auditoría también cachea el binario de `cargo-audit`.

### Comprobación manual recomendada

- **Teclado y foco:** recorre la app solo con `Tab`, flechas, `Enter`, `Espacio`, `Escape` y `Supr`; comprueba el enlace de salto, el árbol, las pestañas, la cuadrícula, el separador, los diálogos (foco atrapado y devuelto) y los selectores. El foco debe ser siempre visible y predecible.
- **Temas y contraste:** alterna Claro, Oscuro y Sistema en **Ajustes** y revisa que textos, estados deshabilitados, foco y errores mantengan contraste AA.
- **Ventana y zoom:** reduce la ventana a 800×520 y prueba zoom del 200 %; no debe haber desplazamiento horizontal de la página y los diálogos deben caber y desplazarse.
- **Idioma:** cambia entre Sistema, Español e Inglés en **Ajustes** (`Ctrl/Cmd+,`) y recorre cabecera, panel lateral, diálogo de conexión, editor, resultados, pestañas, ayuda, acerca de y estados de error; no debe quedar texto sin traducir. Con el sistema en español/inglés, «Sistema» debe seguir el idioma del navegador o WebView.
- **Errores:** prueba credenciales incorrectas (auth), host/puerto cerrado (red), TLS inválido (ssl), `known_hosts` ausente o host desconocido (ssh con confirmación de huella SHA256), clave de host cambiada (`ssh-host-changed`), consulta lenta (timeout) y un error de sintaxis (driver); cada uno debe mostrar código y acción localizados.
- **Ayuda:** `F1` abre la ayuda con atajos, sintaxis por motor y solución de problemas de llavero, SSH y TLS.
- **Diagnóstico:** exporta desde **Acerca de** y comprueba que el JSON incluye versión, sistema, motores, conexiones recientes y errores, sin contraseñas ni secretos.
- **Paginación:** cambia el tamaño de página en **Ajustes → Resultados**, recarga la app y ejecuta una consulta con más filas que el tamaño elegido; deben aparecer el aviso de límite, **Siguiente/Anterior** y páginas sin duplicados ni saltos con un `ORDER BY` estable. Para PostgreSQL y MySQL, sigue [docs/pagination-benchmark.md](docs/pagination-benchmark.md) si quieres reproducir el benchmark de 1M de filas.
- **Llavero y conexiones:** guarda una conexión, reconéctala, borra la contraseña guardada y verifica que el perfil no contiene secretos en `connections.json`.

## Publicar una versión

El proceso de release lo automatiza `.github/workflows/release.yml` al empujar una etiqueta `v*`. El resultado es siempre un **borrador** que una persona revisa y publica.

### 1. Configurar la firma de actualizaciones

La app verifica cada actualización con la clave pública de `plugins.updater.pubkey` en `src-tauri/tauri.conf.json`. El repositorio trae el marcador `REEMPLAZAR_CON_CLAVE_PUBLICA_DE_TAURI_SIGNER`; mientras siga ahí, `npm run check:release` y el pipeline de release fallan de forma clara.

Genera el par de claves una sola vez:

    npm run tauri signer generate -- -w ~/.tauri/nautilusdb.key

- Copia el contenido de `~/.tauri/nautilusdb.key.pub` en `plugins.updater.pubkey`.
- Guarda el contenido de `~/.tauri/nautilusdb.key` como secreto `TAURI_SIGNING_PRIVATE_KEY` en GitHub (Settings → Secrets and variables → Actions → Secrets).
- Si protegiste la clave con contraseña, guárdala como `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
- No subas la clave privada al repositorio ni la compartas. Perderla impide verificar actualizaciones de instalaciones existentes.

### 2. Preparar versión, changelog y etiqueta

1. Actualiza la misma versión SemVer en los tres archivos:
   - `package.json` (`version`)
   - `src-tauri/Cargo.toml` (`[package] version`)
   - `src-tauri/tauri.conf.json` (`version`)
2. Mueve las notas de `## [Unreleased]` a una sección `## [X.Y.Z] - AAAA-MM-DD` en `CHANGELOG.md`; `scripts/release.mjs notes` extrae esa sección como notas del release. Si no existe, recurre a los commits desde la etiqueta anterior.
3. Verifica versiones, etiqueta (si `GITHUB_REF_TYPE=tag`), clave pública, endpoints y `createUpdaterArtifacts`:

       npm run check:release

4. Previsualiza las notas y el checklist:

       npm run release:notes

5. Haz commit, crea la etiqueta y empújala:

       git tag vX.Y.Z
       git push origin main
       git push origin vX.Y.Z

Usa una etiqueta con guion (por ejemplo `v0.2.0-beta.1`) para un prerelease del canal beta; la versión de los tres archivos debe ser exactamente la misma que la de la etiqueta sin la `v`.

### 3. Qué hace el workflow de release

- Matriz: macOS universal (`macos-latest`, objetivos `aarch64-apple-darwin` y `x86_64-apple-darwin`), Linux x64 (`ubuntu-22.04`) y Windows x64 (`windows-latest`).
- Comprueba versión/etiqueta/configuración con `node scripts/release.mjs check`, instala dependencias y ejecuta `npm run check`.
- **Falla claramente** si falta `TAURI_SIGNING_PRIVATE_KEY`; para macOS y Windows falla si faltan secretos de firma, salvo que la variable `ALLOW_UNSIGNED_RELEASE` valga `true`.
- Prepara la firma macOS (certificado `.p12` temporal, identidad, variables para notarización) y Windows (PFX en el almacén, configuración `tauri.signing.windows.json`).
- Genera las notas con `node scripts/release.mjs notes` y compila/crea el borrador con `tauri-action`: `releaseDraft: true`, `prerelease` automático si la etiqueta contiene `-`, artefactos de actualización firmados (`latest.json` y `.sig`).
- Verifica los artefactos (`scripts/ci/verify-artifacts.mjs`):
  - **Linux:** AppImage + `.AppImage.sig`, `.deb`, `.rpm`; genera `SHA256SUMS-linux.txt`.
  - **macOS:** `.app.tar.gz` + `.sig`, `.dmg`; si hay configuración de firma, valida con `codesign --verify --deep --strict` y exige identidad `Developer ID Application`; genera `SHA256SUMS-macos.txt`.
  - **Windows:** instalador NSIS `-setup.exe` + `.sig`, `.msi` + `.sig`; si hay configuración de firma, exige firma Authenticode `Valid`; genera `SHA256SUMS-windows.txt`.
  - Sube el archivo de checksums al borrador.
- El job `audit` comprueba que el borrador contiene `latest.json`, `.AppImage`, `.AppImage.sig`, `.deb`, `.rpm`, `.dmg`, `.app.tar.gz`, `.app.tar.gz.sig`, `-setup.exe`, `-setup.exe.sig`, `.msi`, `.msi.sig` y los tres `SHA256SUMS-*.txt`.

### 4. Revisar y publicar

El borrador no se publica solo. Antes de publicarlo, revisa el checklist incluido en las notas:

- [ ] Las notas y la etiqueta coinciden con la versión.
- [ ] Cada artefacto tiene su `.sig` y las firmas de macOS/Windows son válidas.
- [ ] `latest.json` y `SHA256SUMS-*.txt` están adjuntos al borrador.
- [ ] Instala el artefacto en al menos un equipo por plataforma y prueba una conexión.
- [ ] Publica el release manualmente desde GitHub cuando todo esté correcto.

Al publicar:

- Un release **estable** (sin guion en la etiqueta) queda disponible en `https://github.com/programmerbaez/NautilusDB/releases/latest/download/latest.json`, el endpoint estable configurado en `plugins.updater.endpoints`.
- Un **prerelease** activa `.github/workflows/beta-channel.yml`, que descarga su `latest.json` y lo sube con `--clobber` al release rodante `beta` (`https://github.com/programmerbaez/NautilusDB/releases/download/beta/latest.json`), usado por el canal beta de la app.

### Secretos y variables de GitHub

Configúralos en Settings → Secrets and variables → Actions.

| Nombre | Tipo | Cuándo | Uso |
| --- | --- | --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | Secreto | Obligatorio siempre | Contenido de la clave privada del actualizador; firma `latest.json` y los paquetes de actualización. |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Secreto | Si la clave tiene contraseña | Desbloquea la clave de firma de actualizaciones. |
| `APPLE_CERTIFICATE` | Secreto | macOS firmado | Certificado `.p12` en base64 (Developer ID Application o Apple Distribution). |
| `APPLE_CERTIFICATE_PASSWORD` | Secreto | macOS firmado | Contraseña del `.p12`. |
| `APPLE_ID` | Secreto | macOS firmado | Apple ID para notarización. |
| `APPLE_PASSWORD` | Secreto | macOS firmado | Contraseña específica de app del Apple ID. |
| `APPLE_TEAM_ID` | Secreto | macOS firmado | ID del equipo de desarrollador. |
| `APPLE_SIGNING_IDENTITY` | Secreto | Opcional | Identidad de firma concreta; si se omite se elige `Developer ID Application`, `Apple Distribution` o la primera disponible. |
| `KEYCHAIN_PASSWORD` | Secreto | Opcional | Contraseña del llavero temporal de compilación; si se omite se genera una aleatoria. |
| `WINDOWS_CERTIFICATE` | Secreto | Windows firmado | Certificado PFX en base64. |
| `WINDOWS_CERTIFICATE_PASSWORD` | Secreto | Windows firmado | Contraseña del PFX. |
| `ALLOW_UNSIGNED_RELEASE` | Variable | Opcional | Con el valor `true` omite la firma de código de macOS/Windows con advertencia; la firma de actualizaciones sigue siendo obligatoria. |
| `GITHUB_TOKEN` | Automático | Siempre | Lo aporta GitHub Actions para crear el borrador y subir archivos. |

Si `ALLOW_UNSIGNED_RELEASE` no es `true`, el pipeline falla con un mensaje de error indicando exactamente qué secretos faltan. Los builds sin firma de sistema operativo siguen firmando igualmente las actualizaciones con `TAURI_SIGNING_PRIVATE_KEY`.
