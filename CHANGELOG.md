# Changelog

Todos los cambios relevantes de NautilusDB se documentan aquí. El formato sigue
[Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el versionado [SemVer](https://semver.org/lang/es/).

## [Unreleased]

## [1.0.0] - 2027-01-01

### Añadido

- Pruebas unitarias e integración del backend Rust: perfiles, consultas, división de sentencias, SSH, historial, SQLite sobre archivo real y contenedores efímeros para PostgreSQL, MySQL/MariaDB, MongoDB, Redis y TLS/mTLS; script `scripts/ci/coverage.mjs` y job `coverage` en CI que exige una cobertura mínima del 80 % en `query.rs`, `profiles.rs` y `sqlite.rs`.
- Integración continua reforzada: `cargo fmt --check` en el job `check` y formato Rust corregido en todo el backend; job `audit` con `npm audit --audit-level=low` y `cargo audit` para fallar ante vulnerabilidades conocidas; caché de Cargo con `Swatinem/rust-cache` en todos los jobs Rust, caché npm en los jobs de Node y caché del binario `cargo-audit`; plantillas en español para pull requests e issues de error y mejora en `.github/`; eliminado el archivo local `fase4-release.patch` de la raíz.
- Explorador de objetos en árbol con metadatos por motor: jerarquía conexión > esquema/base > categoría (Tablas, Vistas, Colecciones, Claves) > objeto > columnas en PostgreSQL, MariaDB/MySQL, SQLite, MongoDB y Redis, con carga diferida por esquema/base, contadores, filtro que conserva la jerarquía y busca en esquemas, categorías, objetos, columnas e índices cacheados, y expansión de objetos con columnas y tipos (en Redis, tipo, TTL y tamaño). Incluye modal **Ver estructura** con pestañas Columnas / Índices / DDL y claves foráneas; acciones contextuales accesibles por clic derecho, indicador o `Menú`/`Mayús+F10` para abrir consulta, copiar nombre calificado, refrescar objeto y ver estructura; métodos `list_schemas`, `list_objects_in_schema` y `describe_object` en `DatabaseDriver` (más `Tunneled`) y comandos Tauri `list_schemas`, `list_objects` y `describe_object`; pruebas Rust por motor y pruebas Playwright del árbol en los cinco motores, carga diferida, detalle, filtro y acciones contextuales.
- Gestión avanzada de conexiones: duplicar un perfil desde el menú contextual con id propio, nombre único y sin conexión activa; exportar e importar perfiles en JSON versionado (`nautilusdb-profiles` v1) sin contraseñas ni secretos, con previsualización de conflictos por identificador o nombre y estrategias para omitir, reemplazar o renombrar (conservando el id local al reemplazar por nombre y limpiando secretos/conexiones si cambian los datos de conexión); campos de grupo/carpeta, color y orden en `ConnectionProfile` con agrupación en el Sidebar; modo **Solo lectura** por perfil indicado en la UI y aplicado en backend (`execute_query`, `run_script`, `import_sql`, `import_rows` y edición) con error `readonly` accionable; estado de conexión visible y reconexión automática acotada ante caídas de red; pruebas unitarias Rust de validación, exportación/importación y bloqueo de escritura, y pruebas Playwright de duplicado, agrupación, importación con estrategias, solo lectura y reconexión.
- Autenticación SSH con contraseña, clave privada (passphrase opcional) y `ssh-agent` (`SSH_AUTH_SOCK` en Unix y agente OpenSSH en Windows), con selector en **Nueva conexión / Editar conexión** y el secreto correspondiente guardado en el llavero.
- Hosts SSH desconocidos gestionables: el backend devuelve la huella SHA256 y el algoritmo (`ssh-host-unknown`) sin escribir `known_hosts`, la UI pide confirmación explícita con un aviso inline y un diálogo modal, y solo entonces se registra la entrada en `~/.ssh/known_hosts`; una clave distinta de la registrada se rechaza con `ssh-host-changed` sin modificar `known_hosts`.
- Reconexión del túnel SSH ante cortes del canal o del listener local con backoff acotado (250 ms–2 s, hasta 5 intentos), supervisor de sesión y errores claros (`El túnel SSH se perdió y no se pudo restablecer.` / `El túnel SSH se está restableciendo; vuelve a intentarlo.`) sin bloquear la UI.
- Pruebas de integración SSH con servidor OpenSSH efímero en contenedor (`src-tauri/tests/ssh_integration.rs`, `scripts/ci/ssh-keys.sh` y job `ssh-integration` en CI) para host conocido con contraseña/clave/agente, host desconocido con huella y confirmación, clave cambiada y recuperación/fallo del túnel tras cortes.
- Pruebas Playwright del flujo SSH (autenticación por contraseña, clave y agente, huella y confirmación en diálogo y prueba, rechazo de clave cambiada y traducciones), y documentación del modelo de seguridad SSH en README, CONTRIBUTING, CHANGELOG y la ayuda integrada de la UI.
- Navegación entre bases y esquemas en una misma conexión: selector **Base de datos** en PostgreSQL y MariaDB/MySQL que reconstruye el pool contra la base activa sin crear perfiles, conserva la conexión anterior si falla y recarga objetos, catálogo y pestañas; `list_databases` y `select_database` en backend con soporte de TLS, SSH y secretos del llavero.
- Árbol jerárquico de objetos en PostgreSQL agrupado por esquema, con expandir/colapsar, selección del esquema activo y navegación por teclado; el resto de motores conserva el listado plano.
- `default_query` y exportación/importación SQL califican esquema/base en PostgreSQL (`"esquema"."tabla"`) y MariaDB/MySQL (`` `base`.`tabla` ``), e indicadores de base y esquema activos en la barra de estado del editor y en las pestañas.
- Pruebas de integración Rust con dos bases en el mismo servidor para PostgreSQL y MariaDB (`src-tauri/tests/multi_database_integration.rs`, scripts `scripts/ci/init-multidb-*.sql` y job `multidb-integration` en CI), y pruebas Playwright de cambio de base, SQL calificado, indicadores, árbol jerárquico y teclado.
- TLS avanzado en perfiles y conexiones: CA personalizada (`tlsCaPath`), certificado y clave privada de cliente para mTLS (`tlsClientCertPath`, `tlsClientKeyPath`) y control de verificación del nombre del host (`tlsVerifyHostname`) en PostgreSQL, MariaDB/MySQL, MongoDB y Redis; la passphrase de la clave PKCS#8 cifrada se guarda en el llavero y nunca en `connections.json`.
- UI de TLS en **Nueva conexión / Editar conexión** con selectores de archivo para CA, certificado y clave, validación de pares incompletos, rutas inexistentes y passphrase requerida o incorrecta, mensajes traducidos en español e inglés y bloqueo de la combinación no soportada en MongoDB.
- Pruebas de integración TLS con certificados autofirmados generados con OpenSSL y contenedores PostgreSQL, MariaDB, MongoDB y Redis (`src-tauri/tests/tls_integration.rs`, `scripts/ci/tls-certs.sh` y job `tls-integration` en CI), y pruebas Playwright del flujo mTLS, validaciones, errores traducidos y accesibilidad.
- Editor SQL asistido: autocompletado en CodeMirror alimentado por los metadatos reales de la conexión activa (esquemas, tablas, vistas, columnas, alias, funciones y palabras clave específicas de PostgreSQL, MariaDB/MySQL y SQLite), con catálogo por perfil precargado de forma concurrente y refrescado al conectar, reconectar o importar.
- Ejecución de la sentencia bajo el cursor cuando no hay selección (o de la selección exacta si existe), con subrayado en el editor de la sentencia que se ejecutará y barra de estado con su número, total y vista previa; el botón **Ejecutar** respeta la misma resolución.
- Formato SQL con `sql-formatter` en PostgreSQL, MariaDB/MySQL y SQLite mediante el botón **Formatear** y `Ctrl/Cmd+Mayús+F`, y comentado/descomentado de líneas con **Comentar** y `Ctrl/Cmd+/`.
- Resaltado de errores léxicos propios (cadenas, identificadores, comentarios y cadenas con etiqueta sin cerrar, paréntesis desbalanceados) y de errores del parser incremental de CodeMirror, con línea y columna en la barra de estado y diagnósticos subrayados.
- Diálogo **Atajos de teclado** accesible desde el encabezado y desde **Ayuda**, con trampa y restauración de foco, contenido en español e inglés y atajos actualizados para ejecutar la sentencia actual, autocompletar, comentar y formatear.
- Pruebas unitarias de extracción y resolución de sentencias, problemas léxicos, formato en los tres dialectos, catálogo/autocompletado y alias, y pruebas Playwright de autocompletado real, ejecución por cursor y selección, formato/atajos, lint con posición y accesibilidad del diálogo de atajos.
- Modelo de resultados tipado con `Cell` (`null`, `text`, `number`, `bool`, `json`, `date`, `binary`) y `ColumnMeta` (nombre, tipo del motor y categoría) en `src-tauri/src/query.rs`, serializado al frontend.
- Decodificación tipada por motor en PostgreSQL (`bytea` desde hexadecimal), MariaDB/MySQL (bytes crudos sin `from_utf8_lossy`, booleanos, fechas ISO, JSON y BLOB) y SQLite (clases de almacenamiento, BLOB no UTF-8, enteros grandes y detección de JSON), conservando precisión numérica y fechas ISO.
- Renderizado diferenciado en la cuadrícula y el árbol JSON: `NULL`, booleanos, números exactos, fechas legibles, JSON plegable con panel de detalle, binarios en hexadecimal/base64 y copia exacta de la celda activa con `Ctrl/Cmd+C`.
- Exportación JSON de la página actual con columnas, tipos y celdas exactas (base64 para binarios), mediante el comando `save_export_file` y el botón **Exportar JSON**; descarga directa en la vista previa del navegador.
- Pruebas Rust de mapeo de tipos por motor (incluidos `bytea`/BLOB no UTF-8 y una consulta de integración SQLite con enteros de 64 bits y JSON) y pruebas Playwright de renderizado tipado, copia exacta, panel JSON accesible y exportación sin pérdida.
- Accesibilidad WCAG 2.1 AA: navegación completa por teclado del explorador (árbol ARIA), pestañas, cuadrícula virtualizada, separador redimensionable, selectores (listbox), diálogos modales nativos con trampa y restauración de foco, e historial.
- Enlace **Saltar al contenido principal**, foco visible global, etiquetas accesibles en el editor y regiones con `role="status"`/`role="alert"` y `aria-busy`.
- Estados consistentes de carga (esqueletos e indicadores), vacío, error y notificaciones toast cerrables.
- Pruebas automatizadas con Playwright y `@axe-core/playwright` (`npm run test:a11y`): análisis axe en pantallas y estados principales en temas claro y oscuro, interacción por teclado, contraste AA de tokens, objetivos táctiles mínimos, ventana 800×520 y zoom del 200 %; se ejecutan en el job `a11y` de CI.
- Ayuda integrada con los nuevos atajos de teclado.
- Catálogo de internacionalización en español e inglés con detección del idioma del sistema, persistencia de la preferencia y selector de idioma en «Ajustes» (`Ctrl/Cmd+,`).
- Traducción de los mensajes de error del backend mediante códigos estables, títulos y acciones localizados y traducción del detalle técnico.
- Ayuda integrada (`F1`) con atajos de teclado, sintaxis por motor y solución de problemas de llavero, SSH/`known_hosts`, TLS y diagnóstico.
- Guía de contribución (`CONTRIBUTING.md`) con entorno de desarrollo, convenciones de i18n, pruebas y proceso de publicación.
- Tamaño de página configurable (100, 500, 1000 o 5000; 500 por defecto) en **Ajustes → Resultados**, persistido en almacenamiento local.
- Paginación SQL en servidor con `LIMIT/OFFSET` para consultas `SELECT` de una sentencia, aviso de límite cuando hay más resultados y soporte del tamaño configurado en MongoDB y Redis.
- Benchmark reproducible con 1M de filas para SQLite, PostgreSQL y MySQL/MariaDB (`src-tauri/examples/bench_pagination.rs`) y resultados documentados en `docs/pagination-benchmark.md`.
- Pruebas Rust de consistencia entre páginas (sin duplicados ni saltos) y pruebas Playwright de configuración persistente, aviso de límite y navegación.
- Diálogo **Ajustes** centralizado (`Ctrl/Cmd+,`) con tema, idioma, editor (fuente, números de línea, ajuste de líneas y tabulación), tiempo de espera de consultas (5–600 s), historial (activación y límite 50–500), tamaño de página, confirmación de sentencias destructivas, canal de actualizaciones, exportación a JSON y restablecimiento de valores predeterminados, con persistencia inmediata y valores saneados.
- Confirmación configurable antes de ejecutar `DROP`, `TRUNCATE`, `DELETE` y `UPDATE` sin `WHERE` desde el editor, con lexer propio que ignora comentarios y literales, soporta varias sentencias y CTE, y nuevo diálogo accesible.
- Notificaciones toast descartables para errores y avisos con botón para copiar el mensaje, y limpieza automática de errores al iniciar una nueva ejecución.
- **Acerca de** muestra la versión real, licencia, enlace al repositorio y ruta de la carpeta de configuración copiable.
- Tiempo de espera por consulta configurable en el backend (`timeout_secs`, 1–600 s; 60 s por defecto) con mensaje dinámico traducido.
- Pruebas de stores puros de ajustes y detección destructiva, pruebas Playwright de persistencia, confirmación, toasts, Acerca de, exportación/restablecimiento y análisis axe del diálogo de confirmación en ambos temas.
- Caducidad del historial configurable en **Ajustes → Historial** (1, 7, 30 o 90 días, o sin caducidad; 30 días por defecto) con poda automática al cargar, guardar y cambiar la preferencia.
- Redacción robusta de secretos en consultas (`CREATE/ALTER USER`, `PASSWORD`, `IDENTIFIED BY`, `SET PASSWORD`, `PASSWORD()`, cadenas de conexión, `Bearer`/`Basic`, JWT, tokens de GitHub/GitLab/AWS/Slack/OpenAI/Stripe/Google, claves API en clave/valor o JSON y comandos Redis `AUTH`/`HELLO`/`CONFIG SET`/`ACL SETUSER`), con más de 20 patrones probados.
- Exportación del historial a JSON (`nautilusdb-history`) con redacción defensiva y botón para borrar todo el historial; el panel **Historial** y **Ajustes → Historial** muestran un aviso de privacidad.
- Pruebas puras de redacción, saneamiento y exportación del historial, y pruebas Playwright de opt-out, secretos, caducidad, exportación, borrado total y accesibilidad del panel.
- Exportación de datos de resultados y tablas/vistas a CSV, JSON y SQL (`INSERT`) desde el menú **Exportar datos** y desde el explorador, con volcado SQL completo (estructura y datos) para tablas de SQLite, PostgreSQL y MySQL; los formatos conservan celdas nulas, texto vacío, números exactos, JSON embebido y binarios, con citado de identificadores por motor.
- Importación de CSV y JSON a tablas existentes con detección de delimitador y cabecera (corregible), vista previa de las primeras filas, mapeo de columnas origen → destino, validación de tipos y nulabilidad en frontend y backend, y resumen de errores por fila descargable en CSV.
- Inserción de filas importadas en una única transacción (todo o nada): con errores de validación no se ejecuta ninguna sentencia y ante un fallo del motor se revierte todo; se muestran las filas afectadas al completar.
- Comandos `describe_table`, `export_table`, `import_rows` y `read_import_file` con pruebas Rust de formatos, validación, transacciones y de ida y vuelta (SQL, `INSERT` y volcado) en SQLite.
- Pruebas puras y Playwright de formatos de exportación, detección/mapeo/validación de importación, diálogos de exportación/importación accesibles, errores por fila y descarga de resúmenes, y de ida y vuelta sin pérdida para CSV, JSON y SQL.
- Edición de datos en la cuadrícula: celdas editables inline con guardar/cancelar por fila, inserción de filas omitiendo identidad y valores por defecto, y eliminación con confirmación que indica la clave primaria.
- Detección de claves primarias, columnas de identidad, vistas y tablas sin clave primaria en SQLite, PostgreSQL y MySQL/MariaDB, y metadatos `TableEdit`/`DocumentEdit` en los resultados.
- Generación de `UPDATE`/`INSERT`/`DELETE` parametrizados (marcadores y tipos enlazados, nunca concatenación de valores) ejecutados en transacciones SQL; edición de documentos MongoDB con `updateOne`/`deleteOne` y de claves Redis con `SET`/`HSET`/`HDEL`/`DEL` según tipo (`string`/`hash`).
- Bloqueo de edición en vistas, tablas sin clave primaria, resultados con expresiones y perfiles de solo lectura (casilla «Solo lectura» en el diálogo de conexión y validación en el backend).
- Indicador de filas afectadas con toast, refresco de la página actual tras guardar y retroceso de página si queda vacía.
- Pruebas puras y Playwright de edición inline (comillas, caracteres especiales, `NULL` y binarios), inserción, eliminación confirmada, errores del backend, bloqueos por vista/sin PK/expresión/perfil de solo lectura, MongoDB y Redis; pruebas Rust de detección de claves y CRUD transaccional por motor.
- Ayuda integrada y `README.md` actualizados con la edición de datos, atajos y límites.
- Cuadrícula de resultados con barra de herramientas siempre visible: filtro rápido de las filas de la página actual (sin distinguir acentos ni mayúsculas), contador de coincidencias, selector de formato de copia TSV/CSV y acciones para copiar celda, fila activa y tabla completa con cabeceras y escape correcto de comillas, delimitadores y saltos de línea.
- Diálogo **Detalle de celda** que muestra el valor completo sin truncar aunque supere 300 caracteres, con JSON formateado sin pérdida y valor original plegables, representación hexadecimal y Base64 de binarios y botón para copiar el valor exacto; se abre desde la barra, con `Alt+Enter`, `Enter` o doble clic en resultados no editables.
- Ordenación por columna con ciclo ascendente, descendente y sin orden: en cliente de forma estable (NULL siempre al final, números decimales exactos, texto con orden natural y fechas por instante) y en SQL, cuando la sentencia es un `SELECT`/`WITH ... SELECT` de lectura seguro, reejecuta con `ORDER BY` citado según el dialecto insertado antes de `LIMIT`/`OFFSET`/`FETCH`; se rechaza en consultas con `ORDER BY`, `UNION`/`INTERSECT`/`EXCEPT`, `INTO`, DML, `SHOW` o varias sentencias, y la consulta ejecutada conserva el texto original de la pestaña y el historial.
- Redimensionado de columnas con el ratón (48–800 px), doble clic para restablecer y manejador accesible por teclado (flechas ±8 px, `Shift` ±32 px, `Inicio`/`Supr`/`Retroceso` restablecen); los anchos se recuerdan por pestaña en el snapshot de sesión (`columnWidths`, saneado y limitado a 200 entradas).
- Diálogo **Opciones de exportación** antes de guardar resultados y documentos: CSV con delimitador coma, punto y coma o tabulador, cabeceras opcionales y `NULL` como campo vacío o literal; JSON con sangría opcional; SQL `INSERT` con tabla destino editable, esquema opcional y dialecto PostgreSQL, MariaDB/MySQL o SQLite, validando que la tabla no quede vacía.
- Pruebas unitarias de serialización CSV/TSV/JSON/SQL con opciones y escape, comparación numérica exacta, orden estable con NULL al final, filtro normalizado, inyección segura de `ORDER BY` y saneado/persistencia de anchos; pruebas Playwright de copia, detalle, orden SQL y cliente, filtro, redimensionado persistente y exportación configurada accesible.


- Redis: catálogo del explorador paginado con `SCAN` y búsqueda incremental por patrón literal, sin corte fijo en 500 claves ni aviso de límite, mediante el comando `redis_scan` y el botón **Cargar más claves**.
- Redis: visualización específica por tipo de clave (string, hash, list, set, zset y stream) en el área de resultados, con tablas de campos, índices, miembros, puntuaciones y entradas de stream, y consulta inicial adecuada al abrir una clave (`GET`, `HGETALL`, `LRANGE`, `SMEMBERS`, `ZRANGE ... WITHSCORES` o `XRANGE ... COUNT`).
- Redis: selector **Base de datos** en la barra del editor que invoca `redis_select_database` y usa una conexión Redis separada y cacheada por base, sin ejecutar `SELECT` sobre la conexión compartida ni bloquearla.
- Redis: detección de comandos bloqueantes (`SUBSCRIBE`, `MONITOR`, `BLPOP`, `XREAD`/`XREADGROUP` con `BLOCK`, `SELECT`, etc.) y de comandos de escritura con confirmación opcional reutilizando **Ajustes → Seguridad**, con nuevo diálogo accesible y rechazo de escrituras no confirmadas cuando la opción está activa.
- Redis: panel de ayuda de comandos en el editor con ejemplos insertables de `GET`, `SET`, `HGETALL`, `HSET`, `LRANGE`, `LPUSH`, `SMEMBERS`, `SADD`, `ZRANGE`, `ZADD`, `XRANGE`, `XADD`, `DEL`, `INCR`, `EXPIRE`, `TYPE` y `SCAN`.
- Redis: ampliación de comandos paginables (`XRANGE`, `XREVRANGE`, `ZREVRANGE`, `HSCAN`, `SSCAN`, `ZSCAN`) y de la detección de tipo de clave para abrir resultados en `XRANGE`, `XREVRANGE` y `ZREVRANGE`.
- Pruebas Playwright de catálogo Redis de más de 500 claves, búsqueda incremental, visualización por tipo, selector de base, confirmación y rechazo de escrituras, ayuda del editor, y pruebas puras de parsers y comandos Redis.
- Pruebas de integración Rust contra Redis real (`src-tauri/tests/redis_integration.rs`) para `SCAN` paginado y búsqueda con más de 500 claves, tipos de clave, escritura y edición, rechazo de comandos bloqueantes y `SELECT`, cambio de base con `SELECT` seguro y limpieza de claves; se ejecutan en el nuevo job `redis-integration` de CI con un servicio Redis 7.

- MongoDB: formato de consulta ampliado con `operation` opcional (`find`, `aggregate`, `countDocuments`, `distinct`, `insertOne`, `updateMany` y `deleteMany`), `database` por consulta con respaldo en la base del perfil, validación clara de colección, base, campos y operadores, y rechazo de escrituras en perfiles de solo lectura.
- MongoDB: resultados adecuados por operación (documentos paginados para `find` y `aggregate`, tablas para `countDocuments` y `distinct`, filas afectadas para `insertOne`/`updateMany`/`deleteMany`) y panel de ayuda en el editor con plantillas insertables al abrir una colección.
- Pruebas unitarias Rust de validación MongoDB, pruebas Playwright de ayuda, plantillas, operaciones y resultados, y pruebas de integración Rust (`src-tauri/tests/mongo_integration.rs`) con un servicio MongoDB 7 en el nuevo job `mongodb-integration` de CI.

- Sesiones persistentes en `localStorage` (`nautilus.session`, formato versionado `nautilusdb-session`): al reabrir la app se restauran las pestañas con perfil, título, texto, página, consulta ejecutada y resultado activo, filtrando perfiles inexistentes y limitando la restauración a 50 pestañas; al abrir un objeto cuya pestaña restaurada tenga una consulta SQL de solo lectura se reejecuta sin registrar historial y conserva su página, mientras que las escrituras y el texto modificado no se ejecutan automáticamente.
- Título de pestaña editable y renombrable con el botón de lápiz, `F2` o doble clic (`Enter` guarda, `Escape` cancela, máximo 120 caracteres y se rechazan títulos vacíos).
- Confirmación al cerrar una pestaña con SQL modificado o sin guardar mediante un diálogo modal accesible con **Cancelar** y **Cerrar sin guardar**; las pestañas vacías o sin cambios se cierran directamente y el atajo `Ctrl/Cmd+Shift+W` usa la misma confirmación.
- Historial por conexión con búsqueda de texto sin distinguir mayúsculas, filtro por rango de fechas (24 horas, 7 días, 30 días o todo), filtro **Solo favoritos**, alternancia de favoritos persistente y botón **Reejecutar** que ejecuta la consulta en la pestaña activa y conserva el favorito al registrar el duplicado; la exportación JSON incluye `favorite` solo cuando la entrada es favorita.
- Ejecución de scripts SQL con varias sentencias en SQLite, PostgreSQL y MySQL/MariaDB en la página 0, con `QueryResult::Multi` y `split_statements` respetando literales y comentarios; el frontend muestra subpestañas **Resultado 1**, **Resultado 2**, etc. con navegación por teclado y exportación de la estructura `multi`.
- Pruebas puras de la sesión (saneamiento, límites, carga/guardado, cambios sin guardar y selección tras cerrar), del historial (búsqueda, rangos, favoritos y exportación) y de los resultados multi, además de pruebas Playwright de restauración tras recargar, renombrado, confirmación de cierre, búsqueda/filtros/favoritos/reejecución del historial y subpestañas de resultados.
- Prueba Rust de SQLite para scripts con varias sentencias (actualización y consulta en el mismo script) y conservación del rechazo de paginación en página mayor que 0.

### Cambiado

- Dependencias Rust actualizadas para eliminar vulnerabilidades conocidas: `sqlx` 0.9.1 (SQLite, PostgreSQL y MySQL con `mysql-rsa`), `keyring` 4.2.0 y sus transitivas `zbus`/`zvariant`; las consultas SQL dinámicas pasan por `sqlx::AssertSqlSafe` tras revisar su construcción y citado de identificadores.
- Paleta de ambos temas ajustada para cumplir contraste AA (texto ≥ 4.5:1, controles ≥ 3:1) y controles ampliados (32 px de alto y 24 px de objetivo táctil mínimo, separador de 24 px).
- Diálogos migrados a `<dialog>` nativo con título enfocable, cierre con `Escape` y foco devuelto al control de origen.
- La ventana mínima de 800×520 y el zoom del 200 % mantienen la interfaz usable: cabecera adaptable, área de trabajo desplazable y diálogos con desplazamiento vertical.
- Se respeta `prefers-reduced-motion` en animaciones de carga.
- Todos los textos visibles de la interfaz, incluidos `aria-label`, `title`, `placeholder` y `alt`, usan el catálogo i18n.
- Los errores y el estado de las actualizaciones se guardan sin traducir para que un cambio de idioma actualice la interfaz sin recargar.
- Los errores serializados del backend incluyen `detail` sin prefijo ni acción para permitir su localización en el frontend.
- La paginación SQL deja de reenviar y descartar filas en cliente para consultas `SELECT` de una sentencia; mantiene el modo de solo lectura en páginas mayores que 0 y conserva el recorrido clásico para consultas no envolventes o rechazadas por el motor.
- La ayuda integrada y los límites documentados describen la paginación configurable y el aviso de límite.
- Redis representa los valores binarios como `$binary` con base64 en lugar de convertirlos a texto perdiendo bytes no UTF-8.
- Los diálogos y mensajes de ayuda describen los resultados tipados, la copia exacta y la exportación JSON.
- Los errores de consulta y de importación/exploración dejaron de mostrarse inline y se muestran como toasts descartables; los diálogos modales conservan estados inline para no quedar detrás del top-layer.
- El editor aplica de inmediato el ajuste de líneas, la tabulación y los números de línea (ocultando los gutters de CodeMirror) sin recargar.
- Desactivar el historial borra las entradas guardadas y deja de persistir consultas; al cargar o guardar se descartan entradas caducadas o con secretos detectados. Se evaluó migrar el historial a un archivo de configuración o cifrarlo con el llavero y se decidió mantener el almacenamiento local con opt-out, caducidad, filtrado y borrado total.
- El selector de archivo de **Importar archivo** acepta `.csv` y `.json` además de `.sql` y SQLite; en conexiones SQL abre el diálogo de importación a una tabla y en MongoDB/Redis conserva el aviso de abrir primero una conexión SQL.
- La barra de resultados incluye la barra de edición de filas; el área de resultados mantiene una altura mínima para que la cuadrícula siga siendo desplazable en ventanas pequeñas y con zoom del 200 %.
- El diálogo de conexión permite configurar el perfil como solo lectura.
- `CHANGELOG.md` actualizado con la edición de datos y sus pruebas.
- `CHANGELOG.md` actualizado con el catálogo Redis paginado, la visualización por tipo, el selector de base, la confirmación de escritura, la ayuda del editor y sus pruebas e integración con Redis real.
- `README.md` actualizado para retirar el antiguo corte de 500 claves y documentar `SCAN` paginado, la búsqueda incremental, el selector de base, la visualización por tipo, la confirmación de comandos de escritura, los comandos bloqueantes y la ayuda del editor Redis.
- `README.md` actualizado con la sintaxis MongoDB ampliada, la base por consulta, la paginación de agregaciones y las operaciones de escritura desde el editor.
- El editor de MongoDB muestra la ayuda expandida al abrir una colección y las plantillas reemplazan la consulta; el scroller de CodeMirror es enfocable por teclado cuando el contenido se desborda.
- **Exportar datos** en resultados abre ahora un diálogo de opciones específico del formato elegido y la barra de resultados se reorganiza en una sola fila desplazable para seguir siendo usable con zoom del 200 %.
- El snapshot de sesión persiste los anchos de columna por pestaña y la pestaña conserva por separado la consulta ejecutada original y la consulta aplicada con `ORDER BY` o paginación, de modo que refrescar o paginar no pierde el texto ni el historial del usuario.

### Corregido

- Los tipos de columna de PostgreSQL se normalizan sin distinguir mayúsculas (`INT4`, `NUMERIC`, `JSONB`, `TIMESTAMPTZ`, `BYTEA`, etc.) para clasificar correctamente los valores; las sentencias `SELECT` ya no suman sus filas a las filas afectadas de un script.
- Las pruebas de integración con contenedores solo se ejecutan cuando Docker está en modo de contenedores Linux, de modo que en Windows con contenedores Windows se omiten en lugar de fallar.

### Documentación

- `CONTRIBUTING.md` actualizado con las plantillas de contribución, `cargo fmt --check`, las auditorías npm/Rust, la caché de CI y el job `audit`.
- `CONTRIBUTING.md` y `README.md` documentan las pruebas del backend Rust, los contenedores efímeros, el comando de cobertura y el job `coverage` de CI.
- `README.md` y la ayuda integrada documentan el explorador en árbol de los cinco motores, la carga diferida, el filtro jerárquico, las columnas, índices y DDL, las acciones contextuales y la navegación por teclado.
- `README.md` reescrito con todas las funciones, límites conocidos, modelo de seguridad, accesibilidad y teclado, actualizaciones y guía de desarrollo.
- `CONTRIBUTING.md` ampliado con convenciones de accesibilidad, pruebas Playwright/axe, el job `a11y` de CI y el benchmark de paginación.
- `docs/pagination-benchmark.md` con metodología, resultados medidos y reproducción del benchmark de paginación.
- `CHANGELOG.md` actualizado con los cambios de accesibilidad, interfaz, internacionalización, paginación, rendimiento, ayuda y documentación.
- `README.md` y la ayuda integrada documentan los resultados tipados, la presentación de binarios/fechas/JSON y la exportación.
- `README.md` documenta el diálogo de Ajustes, la confirmación de sentencias destructivas, los toasts con copia, **Acerca de**, el tiempo de espera y el historial configurables y las nuevas claves de datos locales.
- `README.md` documenta el historial privado (opt-out, límite, caducidad, redacción, exportación y borrado), el aviso de privacidad y la evaluación de almacenamiento alternativo.
- `README.md` y la ayuda integrada documentan la exportación e importación de datos (CSV, JSON, SQL y volcado SQL), formatos, mapeo, validación, transacción todo o nada, límites de 50 MB y 500 000 filas y seguridad de la importación.
- `CHANGELOG.md` actualizado con la exportación e importación de datos y sus pruebas.
- `README.md` actualizado con la copia de celdas/filas/tablas, el detalle de celda, la ordenación cliente y SQL segura, el filtro rápido, el redimensionado persistente y las opciones de exportación.
- `CHANGELOG.md` actualizado con la cuadrícula de resultados, el detalle de celda, el orden y filtro, el redimensionado de columnas, las opciones de exportación y sus pruebas.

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
