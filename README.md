# NautilusDB

Cliente de escritorio open source para PostgreSQL, MariaDB/MySQL, SQLite, MongoDB y Redis.

## Funciones
- **Motores:** PostgreSQL, MariaDB/MySQL, SQLite, MongoDB y Redis, con perfiles de conexión, SSL/TLS y túnel SSH.
- **Llavero del sistema:** las contraseñas y los secretos SSH se guardan en el llavero del SO; nunca en el archivo de perfiles.
- **Explorador de objetos:** tablas, vistas, colecciones y claves, con filtro, recarga, desconexión y apertura en pestañas.
- **Editor de consultas:** resaltado por motor, números de línea, ajuste de líneas y tabulación configurables, ejecución de la selección o de todo el texto (`Ctrl/Cmd+Enter`) e historial por conexión.
- **Ajustes centralizados:** tema, idioma, editor (fuente, números de línea, ajuste de líneas y tabulación), tiempo de espera de consultas, historial, tamaño de página, confirmación de sentencias destructivas, canal de actualización, exportación de ajustes y restablecimiento de valores predeterminados.
- **Historial privado:** desactivable (al desactivarlo se borran las entradas guardadas) o con límite de 50–500 entradas y caducidad de 1, 7, 30 o 90 días o sin caducidad; las consultas con contraseñas, tokens o cadenas de conexión no se guardan; se puede exportar a JSON o borrar por conexión o por completo.
- **Protección contra sentencias destructivas:** `DROP`, `TRUNCATE`, `DELETE` y `UPDATE` sin `WHERE` piden confirmación antes de ejecutarse desde el editor (configurable en **Ajustes → Seguridad**).
- **Notificaciones consistentes:** errores y avisos se muestran como toasts descartables con opción de copiar el mensaje.
- **Resultados tipados:** cuadrícula virtualizada o árbol JSON que distingue `NULL`, texto, números, booleanos, JSON, fechas y binarios; conserva enteros grandes y decimales exactos, muestra binarios en hexadecimal/base64 y permite copiar celdas y exportar la página a JSON con tipos y valores exactos. Incluye paginación configurable (100, 500, 1000 o 5000 filas o documentos; 500 por defecto) y `LIMIT/OFFSET` en servidor para consultas SQL `SELECT`.
- **Edición de datos:** edita celdas e inserta o elimina filas desde resultados de tablas con clave primaria en SQLite, PostgreSQL y MySQL/MariaDB, con `UPDATE`/`INSERT`/`DELETE` parametrizados y transaccionales; en MongoDB usa `updateOne`/`deleteOne` sobre el documento JSON y en Redis `SET`/`HSET`/`HDEL`/`DEL` según el tipo de clave. Se bloquea en vistas, tablas sin clave primaria, resultados con expresiones y perfiles de solo lectura.
- **Importación:** ejecuta scripts `.sql` (hasta 50 MB) en conexiones SQL y abre archivos SQLite existentes como conexión.
- **Intercambio de datos:** exporta resultados o tablas/vistas a CSV, JSON o SQL (`INSERT`) y volcados SQL completos (estructura y datos) para SQLite, PostgreSQL y MySQL; importa CSV o JSON en una tabla existente con detección de cabeceras y delimitador, mapeo de columnas, vista previa, validación de tipos y ejecución en una sola transacción (todo o nada).
- **Idioma:** español e inglés, con detección del idioma del sistema y selector en **Ajustes** (`Ctrl/Cmd+,`).
- **Ayuda integrada:** atajos de teclado, sintaxis por motor y solución de problemas de llavero, SSH/`known_hosts` y TLS (`F1`).
- **Actualizaciones firmadas:** canales estable y beta con verificación de firma antes de instalar.
- **Observabilidad:** registro local JSON rotado y redactado, y exportación de diagnóstico desde **Acerca de**.
- **Acerca de:** versión real, licencia, repositorio, carpeta de configuración copiable y actualizaciones.
- **Accesibilidad AA:** navegación completa por teclado, foco visible, contraste WCAG AA en temas claro y oscuro, objetivos táctiles de 24 px mínimo y pruebas automatizadas con axe en CI.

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

## Uso
1. Crea una conexión con **+** en el panel **Conexiones**, elige el motor y pulsa **Probar** antes de guardar.
2. Conecta desde el panel lateral; las tablas, vistas, colecciones o claves aparecen bajo la conexión.
3. Abre un objeto o escribe una consulta en el editor y pulsa **Ejecutar** (`Ctrl/Cmd+Enter` ejecuta la selección si existe). Si la sentencia es destructiva y la confirmación está activada, se pide confirmación antes de ejecutarla.
4. Usa **Historial** para recuperar consultas de la conexión, exportar el historial a JSON o borrarlo (por conexión o por completo), **Anterior/Siguiente** para paginar, **Exportar datos** para guardar la página de resultados en CSV, JSON o SQL, **Importar archivo** para cargar scripts `.sql`, bases SQLite o CSV/JSON, y el separador para redimensionar el editor.
   En resultados de una tabla editable aparece la barra **Editar fila / Insertar fila / Eliminar fila** (consulta la sección de edición de datos).
5. En el explorador, selecciona una tabla o vista para ver sus acciones **Importar datos** y **Exportar datos**; sobre una tabla puedes exportar también un volcado SQL con estructura y datos.

La interfaz está disponible en español e inglés. **Ajustes** (`Ctrl/Cmd+,`) permite cambiar el tema, el idioma (o seguir el del sistema), las opciones del editor, el tiempo de espera de consultas, el historial, el tamaño de página de los resultados, la confirmación de sentencias destructivas, el canal de actualizaciones, exportar los ajustes a un archivo JSON y restablecer los valores predeterminados; los cambios se aplican de inmediato y persisten entre sesiones. Cuando hay más resultados se muestra un aviso de límite con la indicación de usar **Siguiente** o cambiar el tamaño. **Ayuda** (`F1`) incluye los atajos, la sintaxis de cada motor y una guía de solución de problemas; **Acerca de** muestra la versión, la licencia, el repositorio y la carpeta de configuración.

### Resultados tipados
- **Categorías:** cada celda viaja con su tipo (`null`, `text`, `number`, `bool`, `json`, `date`, `binary`) y cada columna con su nombre, tipo del motor y categoría. Los números se transmiten como texto exacto para no perder precisión más allá de 2^53; las fechas se normalizan a ISO 8601.
- **Binarios:** `bytea`/BLOB y bytes no UTF-8 se conservan sin pérdida en base64; la cuadrícula los muestra en hexadecimal (`0x…`) y el detalle incluye base64 y tamaño. `Ctrl/Cmd+C` copia la celda activa con su valor exacto (hexadecimal completo para binarios).
- **JSON:** las celdas JSON se despliegan con clic o `Enter`/`Espacio` en un panel plegable que conserva los números grandes y reconoce objetos `$binary`/`$date` de MongoDB y Redis.
- **Exportación:** el menú **Exportar datos** de la barra de resultados guarda la página actual (o los documentos, en MongoDB/Redis) en CSV, JSON o SQL (`INSERT` con un `INSERT` por fila); el explorador exporta además la tabla o vista completa, incluido un volcado SQL con estructura y datos. Las celdas nulas se escriben como campo vacío sin comillas en CSV (texto vacío como `""`), los binarios como `0x…` en CSV y como literal hexadecimal (`X'…'` o `'\x…'::bytea`) en SQL, y el JSON conserva los números exactos, los objetos JSON embebidos y los binarios como `{"$binary": {"base64": "…", "length": N}}`. En la vista previa sin backend los archivos se descargan desde el navegador.

### Edición de datos
- **Cuándo está disponible:** solo en resultados de una tabla con clave primaria en SQLite, PostgreSQL y MySQL/MariaDB (normalmente tras abrir la tabla o ejecutar `SELECT * FROM tabla`), en MongoDB sobre colecciones y en Redis sobre claves de tipo `string` o `hash`. La edición se bloquea en vistas, tablas sin clave primaria, resultados que no son un `SELECT *` simple (expresiones, agregados o proyecciones) y perfiles marcados como **Solo lectura** en la conexión; el backend rechaza además cualquier escritura sobre un perfil de solo lectura.
- **Seguridad:** cada operación identifica la fila por su clave primaria (simple o compuesta) y envía al backend los valores de las celdas tipados; el backend genera sentencias parametrizadas (`UPDATE`/`INSERT`/`DELETE`, `updateOne`/`deleteOne` en MongoDB y `SET`/`HSET`/`HDEL`/`DEL` en Redis) sin concatenar valores y las ejecuta en una transacción en SQL. Los valores con comillas, caracteres especiales, `NULL` explícito, booleanos, números y binarios en hexadecimal `0x…` se conservan sin corrupción.
- **En la cuadrícula:** **Editar fila** (o `F2`, doble clic o `Enter` sobre una celda no JSON) abre la edición inline con casilla **NULL** por columna; `Enter` guarda la fila y `Escape` cancela. **Insertar fila** añade un borrador al final omitiendo columnas de identidad o con valor por defecto; **Eliminar fila** pide confirmación indicando la clave primaria. Al completar se muestran las filas afectadas y se refresca la página actual.
- **MongoDB y Redis:** en MongoDB se edita, inserta o elimina un documento como JSON (conservando `_id` al actualizar); en Redis se edita el valor de una clave `string` o los campos de un `hash`, y se elimina la clave o un campo tras confirmación. Otros tipos de clave de Redis (listas, conjuntos, conjuntos ordenados) solo se pueden eliminar.

### Intercambio de datos
- **Exportar desde resultados:** **Exportar datos** abre un menú con CSV, JSON y SQL (`INSERT`) y guarda la página visible con sus columnas y celdas tipadas.
- **Exportar desde el explorador:** al seleccionar una tabla o vista aparecen **Exportar datos** (CSV, JSON y, en tablas, SQL `INSERT` y volcado SQL) e **Importar datos** (en tablas). El volcado SQL incluye `BEGIN`, la estructura (`CREATE TABLE` tal como la devuelve el motor) y los `INSERT`, con identificadores citados según el motor (PostgreSQL cualifica con el esquema; MySQL y SQLite usan el nombre de tabla).
- **Importar CSV/JSON:** **Importar datos** (desde la tabla seleccionada) o **Importar archivo** con un `.csv`/`.json` abre el diálogo de importación: elige la tabla destino, revisa el archivo y sus columnas detectadas, ajusta el mapeo columna origen → columna destino y confirma. En CSV se detectan el delimitador (`,`, `;` o tabulador), la presencia de cabecera (con casilla para cambiarla), BOM, comillas escapadas y saltos de línea dentro de comillas; en JSON se acepta un arreglo de objetos, un objeto con `rows` o un objeto único. La previsualización muestra las primeras filas ya convertidas al tipo de cada columna, con los errores resaltados.
- **Validación y transacción:** los valores se validan contra el tipo, nulabilidad y longitud de cada columna antes de enviar y se vuelven a validar en el backend; si hay cualquier error de validación no se envía nada y se listan los errores por fila con un resumen CSV descargable. Si la base rechaza una fila (restricción, clave duplicada, etc.) se revierte toda la transacción y se muestra el error de esa fila; solo se informa de las filas insertadas cuando la transacción completa tiene éxito.

### Accesibilidad y teclado
- **Foco:** todos los controles muestran un contorno visible al enfocarse con teclado y el primer `Tab` activa el enlace **Saltar al contenido principal**.
- **Explorador:** `↑`/`↓`, `Inicio`/`Fin` recorren los objetos y `Enter` los abre; las confirmaciones de borrado e importación devuelven el foco al control de origen.
- **Pestañas:** `←`/`→`, `Inicio`/`Fin` cambian de pestaña y `Supr`/`Retroceso` la cierran; el foco pasa a la pestaña vecina o al contenido principal.
- **Cuadrícula:** `↑`/`↓`/`←`/`→`, `Av Pág`/`Re Pág`, `Inicio`/`Fin` y `Ctrl+Inicio`/`Ctrl+Fin` recorren filas y columnas virtualizadas; `Ctrl/Cmd+C` copia la celda activa y `Enter`/`Espacio` despliega las celdas JSON. En resultados editables, `F2`, doble clic o `Enter` inician la edición inline; `Enter` guarda y `Escape` cancela.
- **Separador:** `↑`/`↓` ajustan la división un 2 %, `Shift+↑`/`Shift+↓` un 10 % e `Inicio`/`Fin` la llevan a los extremos.
- **Diálogos y listas:** `Escape` cierra el diálogo o la lista desplegable, el foco queda atrapado dentro del diálogo modal y vuelve al control que lo abrió; los selectores funcionan con flechas, `Inicio`/`Fin`, `Enter`/`Espacio` y `Tab`.
- **Estados:** la carga usa esqueletos e indicadores con `role="status"`, los errores usan `role="alert"` y las acciones confirman con notificaciones cerrables.
- **Contraste y tamaño:** los temas claro y oscuro cumplen WCAG 2.1 AA (texto ≥ 4.5:1, controles ≥ 3:1); los botones miden al menos 32 px y las acciones al menos 24 px. Se respeta `prefers-reduced-motion`.
- **Ventana y zoom:** la interfaz funciona desde 800×520 y con zoom del 200 % (ventana efectiva 400×260) sin desbordamiento horizontal; el área de trabajo y los diálogos se desplazan cuando no caben.

### Sintaxis rápida
- **PostgreSQL / MariaDB / MySQL / SQLite:** SQL. Las comillas de identificadores son dobles en PostgreSQL y SQLite, e invertidas en MariaDB/MySQL. Solo se pagina una sentencia.
- **MongoDB:** documento JSON con `collection` obligatoria y `database`, `filter`, `sort` y `projection` opcionales.
- **Redis:** un comando por línea (`GET "clave"`, `LRANGE "lista" 0 -1`, `HGETALL "hash"`). No se permiten suscripciones, `MONITOR`, comandos bloqueantes ni `SELECT`; la base se elige en el perfil.

## Límites conocidos
- **Tiempos de espera:** consulta configurable en **Ajustes → Consultas** entre 5 y 600 s (60 s por defecto; el backend acepta 1–600 s) por página; conexión 15 s; SSH 10 s (keepalive cada 30 s); selección de servidor MongoDB 10 s; conexión y respuesta Redis 10 s; adquisición de conexión SQL 10 s.
- **Conexiones:** PostgreSQL/MariaDB usan un pool de hasta 4 conexiones; SQLite usa una sola conexión. No hay botón para cancelar una consulta en curso ni reconexión automática.
- **Paginación:** tamaño configurable en **Ajustes → Resultados** (100, 500, 1000 o 5000; 500 por defecto, persistido localmente). Las consultas SQL de una sola sentencia `SELECT` se envuelven con `LIMIT/OFFSET` en el servidor; MariaDB/MySQL puede recurrir al recorrido clásico si la tabla derivada no es válida. Las consultas `WITH`, las de varias sentencias y las que no son `SELECT` no se envuelven: solo devuelven la primera página o fallan al intentar paginar. Las páginas mayores que 0 se ejecutan en modo de solo lectura (`READ ONLY` en PostgreSQL/MariaDB y `PRAGMA query_only` en SQLite). MongoDB usa `skip/limit` y Redis recorta en cliente respetando el tamaño configurado. Para recorrer páginas sin duplicados ni saltos usa un `ORDER BY` determinista. Resultados y metodología del benchmark de 1M de filas en [docs/pagination-benchmark.md](docs/pagination-benchmark.md).
- **Importación `.sql`:** máximo 50 MB y solo en conexiones PostgreSQL, MariaDB/MySQL o SQLite. El script se ejecuta tal cual, sin vista previa ni confirmación por sentencia; si una sentencia falla, las anteriores pueden haber quedado aplicadas según el motor y las transacciones del propio script. Al terminar se intenta revertir una transacción que el script haya dejado abierta. No se importan `.sql` en MongoDB ni Redis.
- **Importación CSV/JSON:** solo para tablas de conexiones PostgreSQL, MariaDB/MySQL y SQLite; máximo 50 MB y 500 000 filas. La cabecera CSV se detecta automáticamente y puede corregirse; las columnas sin mapear se omiten y las columnas obligatorias sin origen bloquean la importación. La conversión de tipos es estricta (números, booleanos, fechas ISO, JSON y binarios como `0x…` o `$binary`) y cualquier error de validación o de la base cancela toda la importación sin dejar cambios parciales. La importación escribe en una única transacción con `INSERT` por fila; no ejecuta actualizaciones ni crea tablas. En SQLite se usa la conexión única existente.
- **Exportación de datos:** desde resultados se exporta solo la página visible, no todo el conjunto paginado; desde el explorador se lee la tabla o vista completa (según el motor, sin paginación). El volcado SQL solo está disponible para tablas en SQLite, PostgreSQL y MySQL/MariaDB y reproduce la estructura y las filas de esa tabla tal como las devuelve el motor; no es un volcado de la base completa (no incluye otras tablas, vistas, índices ni triggers). En resultados, la opción SQL solo está disponible en conexiones SQL; MongoDB y Redis exportan CSV y JSON. Los archivos se escriben completos en memoria antes de guardarlos.
- **SQLite:** solo abre archivos existentes (nunca crea una base nueva). Las sentencias de un script se ejecutan con la conexión SQLite única.
- **MongoDB:** consulta JSON con `collection` obligatoria; usa conexión directa al host indicado y autentica contra `admin` si hay usuario. Devuelve hasta el tamaño de página configurado (100, 500, 1000 o 5000; 500 por defecto) documentos por página y no admite replica sets/SRV ni transacciones.
- **Redis:** `SCAN` se detiene tras 1000 iteraciones o al reunir 500 claves; si hay más, se muestra el aviso «… hay más claves». Los valores binarios se representan como `{"$binary": {"base64": "…", "length": N}}` sin perder bytes; los nombres de clave no UTF-8 se sustituyen al listar objetos. La paginación solo aplica a `LRANGE`, `SMEMBERS`, `ZRANGE`, `HGETALL`, `HKEYS`, `HVALS` y `KEYS`.
- **Historial:** guardado sin cifrar en el almacenamiento local de la vista web; se puede desactivar en **Ajustes → Historial** (al hacerlo se borran las entradas guardadas) y limitar a 50, 100, 200 o 500 entradas (200 por defecto) y una caducidad de 1, 7, 30, 90 días o sin caducidad (30 días por defecto). Las entradas caducadas o con secretos detectados se purgan al cargar y al guardar. No se guardan consultas con contraseñas (`PASSWORD`, `IDENTIFIED BY`, `SET PASSWORD`, `PASSWORD()`), tokens (`Bearer`, `Basic`, JWT, GitHub, GitLab, AWS, Slack, OpenAI/Stripe, Google), claves API en formato clave/valor o JSON, cadenas de conexión con credenciales (`postgres://`, `mongodb+srv://`, `redis://`, etc.), claves privadas PEM ni comandos `AUTH`, `HELLO`, `CONFIG SET` o `ACL SETUSER` de Redis; es un filtro heurístico y no sustituye revisar lo que escribes en el editor. La exportación vuelve a redactar los secretos como defensa adicional.
- **SSH:** solo acepta servidores presentes en `~/.ssh/known_hosts`; no admite teclado interactivo, agente SSH, 2FA ni añadir huellas desde la app. El modo «Verificar certificado» (`verify-full`) no se puede usar con túnel SSH.
- **TLS/SSL:** el modo **Preferir SSL** solo existe para PostgreSQL y MariaDB/MySQL. **Exigir SSL** cifra sin validar el certificado del servidor (en MongoDB y Redis permite certificados no válidos). **Verificar certificado** valida el certificado y el nombre del host, falla con autofirmados y no se puede combinar con túnel SSH. No hay interfaz para CA personalizadas, certificados de cliente ni huellas TLS.
- **Actualizaciones:** requieren conexión a Internet y una clave pública válida en `plugins.updater.pubkey`. Comprueban el manifiesto del canal al arrancar (2,5 s después) y desde **Acerca de**. En Linux instalan según el formato en uso (AppImage, deb o rpm); deb/rpm pueden pedir permisos de administrador. La app se reinicia al terminar.
- **Edición de datos:** no hay transacciones interactivas ni edición multi-fila: cada guardado o eliminación es una operación independiente (en SQL, una transacción de una sola sentencia) y la edición solo se ofrece en resultados de tablas con clave primaria o en documentos de MongoDB/claves `string`/`hash` de Redis; no se editan vistas, tablas sin clave primaria ni resultados con expresiones. En SQL no se editan columnas generadas ni se recalculan valores por defecto al actualizar; los binarios se introducen en hexadecimal `0x…` y los objetos complejos de tipos compuestos se muestran como texto. La eliminación de un documento de MongoDB requiere que tenga `_id`.
- **Resultados:** la exportación desde resultados guarda la página visible, no todo el conjunto paginado. Los objetos de tipos compuestos o personalizados que el motor no reconoce se muestran como texto.
- **Vista previa en navegador:** sin backend Tauri no hay conexiones, llavero, actualizaciones ni exportación de diagnóstico; la interfaz, los ajustes persistentes, la confirmación destructiva, el historial privado y las exportaciones de resultados, ajustes e historial (como descarga) sí funcionan.

## Seguridad
- **Secretos:** las contraseñas de conexión y los secretos SSH se guardan en el llavero del sistema bajo el servicio `io.github.nautilusdb` (Llavero de acceso en macOS, Administrador de credenciales en Windows, GNOME Keyring o KWallet en Linux). El archivo `connections.json` de la carpeta de configuración solo contiene metadatos del perfil (motor, host, puerto, base, usuario, TLS, SSH y, en SQLite, la ruta del archivo). Al borrar una conexión o marcar **Borrar la contraseña guardada** se eliminan las entradas del llavero.
- **Túnel SSH:** la clave del servidor SSH se comprueba contra `~/.ssh/known_hosts` y las claves desconocidas se rechazan siempre. La clave privada se lee del sistema de archivos local y su passphrase se guarda en el llavero. El host de la base de datos se resuelve desde el servidor SSH.
- **TLS:** el tráfico usa los modos elegidos por el usuario; la verificación estricta de certificado y nombre solo se aplica con **Verificar certificado** (salvo la restricción con túnel SSH). Las raíces de confianza del sistema se usan cuando el modo valida certificados.
- **Ejecución de consultas:** con la confirmación activada (por defecto), las sentencias `DROP`, `TRUNCATE`, `DELETE` y `UPDATE` sin `WHERE` detectadas en conexiones PostgreSQL, MariaDB/MySQL y SQLite piden confirmación antes de ejecutarse desde el editor; la detección ignora comentarios y literales y analiza varias sentencias y CTE. La confirmación se puede desactivar en **Ajustes → Seguridad**. La paginación repite la consulta (con `LIMIT/OFFSET` cuando es un `SELECT` de una sentencia) en modo de solo lectura para evitar escrituras duplicadas, pero una consulta en la página 1 puede modificar datos. La importación `.sql` pide confirmación una vez y después ejecuta el script completo.
- **Importación de datos:** la importación CSV/JSON valida los tipos contra el esquema de la tabla y, si hay errores, no llega a ejecutar ninguna sentencia; si no los hay, todas las inserciones se ejecutan en una única transacción que se revierte ante cualquier fallo del motor, por lo que una fila con error no deja cambios parciales. Los archivos se leen de la ruta local elegida por el usuario y se procesan en memoria; el resumen de errores descargable solo contiene fila, columna, mensaje y valor del error.
- **Edición de datos:** las sentencias de edición se construyen en el backend con marcadores de posición y valores enlazados (nunca concatenando datos del usuario), validan que la tabla/vista y las columnas pertenezcan al objetivo real y rechazan perfiles de solo lectura; los identificadores se citan según el motor. No se puede editar una vista ni una tabla sin clave primaria, y cada operación se confirma antes de eliminar.
- **Registros:** el log local se escribe en `logs/nautilus.log` dentro de la carpeta de configuración, en JSON, con rotación de 1 MiB y 3 copias. Se redactan contraseñas, tokens, claves privadas, cadenas de conexión, cabeceras de autorización y campos sensibles antes de escribir; los eventos registran conexiones, duración de consultas y errores sin datos sensibles.
- **Diagnóstico:** la exportación JSON (`Acerca de` → **Exportar diagnóstico**) incluye versión, sistema, motores, últimas conexiones y errores recientes redactados, además de 100 líneas del log; se guarda donde el usuario elija y conviene revisarlo antes de compartirlo.
- **Red:** la app no tiene telemetría. Solo abre conexiones a las bases de datos/SSH configuradas y consulta los manifiestos de actualización de GitHub cuando comprueba actualizaciones.
- **Datos locales:** tema, idioma, tamaño de letra, tamaño de página, tiempo de espera de consultas, división del editor, canal de actualización, confirmación de sentencias destructivas, ajustes del editor y preferencias de historial (activación, límite, caducidad y entradas) se guardan en el almacenamiento local de la vista web sin cifrar. No se guardan contraseñas ahí.
- **Historial y privacidad:** las consultas con secretos detectados no se escriben y las entradas existentes que los contengan o hayan caducado se purgan al cargar; desactivar el historial borra lo guardado, y el panel **Historial** permite exportarlo (con redacción defensiva), borrarlo por conexión o por completo, y muestra un aviso de privacidad junto con **Ajustes → Historial**. Se evaluó migrarlo a un archivo en la carpeta de configuración o cifrarlo con el llavero: un archivo plano no mejora la confidencialidad y el llavero puede no estar disponible en Linux (GNOME Keyring/KWallet), así que se mantiene el almacenamiento local con opt-out, caducidad, filtrado y borrado total.
- **Distribución:** los artefactos de actualización se firman con la clave del proyecto y la app rechaza cualquiera cuya firma no coincida con `plugins.updater.pubkey`. Los instaladores se firman y notarizan en CI cuando existen las credenciales (`APPLE_*`, `WINDOWS_*`); si faltan, el pipeline falla salvo que se defina explícitamente `ALLOW_UNSIGNED_RELEASE=true`.

## Actualizaciones
La app comprueba actualizaciones al arrancar y desde **Acerca de** → **Actualizaciones**, donde también se elige el canal:

- **Estable:** `https://github.com/programmerbaez/NautilusDB/releases/latest/download/latest.json`
- **Beta:** `https://github.com/programmerbaez/NautilusDB/releases/download/beta/latest.json` (release rodante que se actualiza al publicar un prerelease).

Cada artefacto se verifica con la clave pública de `plugins.updater.pubkey` antes de instalarlo; si la firma no coincide, la actualización se rechaza. Para configurar la clave en un fork:

    npm run tauri signer generate -- -w ~/.tauri/nautilusdb.key
    # Copia el contenido de ~/.tauri/nautilusdb.key.pub en plugins.updater.pubkey
    # de src-tauri/tauri.conf.json y guarda la clave privada como secreto de CI.

## Desarrollo y publicación
Requisitos y comandos básicos: consulta [CONTRIBUTING.md](CONTRIBUTING.md).

    npm install
    npm run tauri dev
    npm run check
    npm run test:a11y
    cargo test --manifest-path src-tauri/Cargo.toml
    cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings
    cargo run --manifest-path src-tauri/Cargo.toml --release --example bench_pagination -- sqlite

El benchmark de paginación con 1M de filas admite `sqlite`, `postgres`, `mysql` o `all`; las variables de conexión y los resultados medidos están en [docs/pagination-benchmark.md](docs/pagination-benchmark.md).

Las pruebas de interfaz usan Playwright con Chromium y `@axe-core/playwright`; la primera vez instala el navegador con `npx playwright install chromium`. En macOS también se puede usar un navegador Chromium instalado indicando `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. CI las ejecuta en el job `a11y` y publica el informe como artefacto.

El binario admite `--version` y la variable `NAUTILUSDB_SMOKE_TEST=1` (arranca y sale con código 0) para el smoke test de CI.

Los cambios se documentan en [CHANGELOG.md](CHANGELOG.md). La publicación se dispara con una etiqueta `v*`, valida la versión en `package.json`, `src-tauri/Cargo.toml` y `src-tauri/tauri.conf.json`, compila, firma, verifica artefactos y crea un **borrador** que una persona debe revisar y publicar. El flujo completo, los secretos de firma y los canales están en [CONTRIBUTING.md](CONTRIBUTING.md#publicar-una-versión).

## Licencia
[MIT](LICENSE)
