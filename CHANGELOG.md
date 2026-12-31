# Changelog

Todos los cambios relevantes de NautilusDB se documentan aquí. El formato sigue
[Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el versionado [SemVer](https://semver.org/lang/es/).

## [0.1.0] - 2026-12-30

### Añadido

- Cliente de escritorio para PostgreSQL, MariaDB/MySQL, SQLite, MongoDB y Redis.
- Perfiles de conexión con SSL y túnel SSH; las contraseñas se guardan en el llavero del sistema.
- Explorador de objetos, pestañas, editor SQL, historial e importación de scripts `.sql`.
- Resultados paginados en cuadrícula o árbol JSON.
- Registro local estructurado y rotado en la carpeta de configuración, con redacción de contraseñas, tokens, claves privadas y credenciales.
- Códigos de error estables (`auth`, `network`, `ssl`, `ssh`, `timeout`, `driver`, `update` y otros) con acciones sugeridas en la interfaz.
- Exportación de diagnóstico desde «Acerca de» con versión, sistema, motores, conexiones recientes y errores redactados.
- Actualizaciones automáticas firmadas con `tauri-plugin-updater`, canales estable y beta, y borradores de release revisados por una persona.
