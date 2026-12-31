# Changelog

Todos los cambios relevantes de NautilusDB se documentan aquí. El formato sigue
[Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el versionado [SemVer](https://semver.org/lang/es/).

## [Unreleased]

### Añadido

- Catálogo de internacionalización en español e inglés con detección del idioma del sistema, persistencia de la preferencia y selector de idioma en «Ajustes» (`Ctrl/Cmd+,`).
- Traducción de los mensajes de error del backend mediante códigos estables, títulos y acciones localizados y traducción del detalle técnico.
- Ayuda integrada (`F1`) con atajos de teclado, sintaxis por motor y solución de problemas de llavero, SSH/`known_hosts`, TLS y diagnóstico.
- Guía de contribución (`CONTRIBUTING.md`) con entorno de desarrollo, convenciones de i18n, pruebas y proceso de publicación.

### Cambiado

- Todos los textos visibles de la interfaz, incluidos `aria-label`, `title`, `placeholder` y `alt`, usan el catálogo i18n.
- Los errores y el estado de las actualizaciones se guardan sin traducir para que un cambio de idioma actualice la interfaz sin recargar.
- Los errores serializados del backend incluyen `detail` sin prefijo ni acción para permitir su localización en el frontend.

### Documentación

- `README.md` reescrito con todas las funciones, límites conocidos, modelo de seguridad, actualizaciones y guía de desarrollo.
- `CHANGELOG.md` actualizado con los cambios de internacionalización, ayuda y documentación.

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
