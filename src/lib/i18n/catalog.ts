export type Locale = 'es' | 'en';

const esMessages = {
  'app.skipToContent': 'Saltar al contenido principal',
  'app.updateAvailableTitle': 'Hay una actualización disponible',
  'app.updateButton': 'Actualización v{version}',
  'app.fontSizeTitle': 'Cambiar tamaño de letra del editor',
  'app.fontSizeButton': 'Aa {size}',
  'app.themeLabel': 'Tema',
  'app.help': 'Ayuda',
  'app.settings': 'Ajustes',
  'app.about': 'Acerca de',
  'app.logoAlt': 'Logo de NautilusDB',
  'app.emptyHint': 'Crea una conexión o abre una existente.',
  'app.footerVersion': 'v{version} en {os}',
  'app.browserPreview': 'Vista previa en navegador',
  'app.backendError': 'No se pudo contactar con el backend. Reinicia la app.',

  'common.loading': 'Cargando…',

  'toast.region': 'Notificaciones',
  'toast.dismiss': 'Cerrar notificación',
  'toast.connectionSaved': 'Conexión guardada.',
  'toast.connectionDeleted': 'Conexión eliminada.',

  'theme.system': 'Sistema',
  'theme.light': 'Claro',
  'theme.dark': 'Oscuro',

  'language.label': 'Idioma',
  'language.system': 'Sistema',
  'language.es': 'Español',
  'language.en': 'English',
  'language.hint': '«Sistema» detecta el idioma del sistema operativo; si no es español, usa inglés.',

  'settings.title': 'Ajustes',
  'settings.appearance': 'Apariencia',
  'settings.language': 'Idioma',
  'settings.results': 'Resultados',
  'settings.pageSize': 'Tamaño de página',
  'settings.pageSizeOption': '{size}',
  'settings.pageSizeHint': 'Se aplica a las próximas consultas; las pestañas abiertas conservan su tamaño al paginar.',
  'settings.close': 'Cerrar',

  'help.title': 'Ayuda',
  'help.close': 'Cerrar',
  'help.shortcutsTitle': 'Atajos de teclado',
  'help.enginesTitle': 'Sintaxis por motor',
  'help.troubleshootingTitle': 'Solución de problemas',

  'about.title': 'Acerca de NautilusDB',
  'about.version': 'Versión',
  'about.os': 'Sistema',
  'about.engines': 'Motores',
  'about.browserPreview': 'Vista previa en navegador',
  'about.updates': 'Actualizaciones',
  'about.updateChannel': 'Canal de actualizaciones',
  'about.channelStable': 'Estable',
  'about.channelBeta': 'Beta',
  'about.newVersion': 'Nueva versión v{version} disponible (tienes v{current}).',
  'about.updateSignedNote': 'Las actualizaciones se verifican con la firma del canal seleccionado.',
  'about.desktopOnly': 'Disponible solo en la app de escritorio',
  'about.installing': 'Instalando…',
  'about.installRestart': 'Instalar y reiniciar',
  'about.checking': 'Buscando…',
  'about.checkUpdates': 'Buscar actualizaciones',
  'about.diagnosticsNote': 'El diagnóstico incluye la versión, el sistema, los motores, las conexiones recientes y los errores recientes redactados. Los registros locales se guardan en la carpeta de configuración.',
  'about.exporting': 'Exportando…',
  'about.close': 'Cerrar',
  'about.exportDiagnostics': 'Exportar diagnóstico',
  'about.exportDiagnosticsTitle': 'Guardar un archivo de diagnóstico',
  'about.exportDialogTitle': 'Exportar diagnóstico',
  'about.exportFileName': 'nautilus-diagnostico.json',
  'about.exportFilter': 'Diagnóstico JSON',
  'about.saved': 'Diagnóstico guardado en {path}',

  'updates.status.checking': 'Buscando actualizaciones…',
  'updates.status.available': 'Actualización v{version} disponible.',
  'updates.status.upToDate': 'Ya tienes la última versión de este canal.',
  'updates.status.downloading': 'Descargando e instalando la actualización…',
  'updates.status.installed': 'Actualización instalada. Reiniciando…',

  'sidebar.connections': 'Conexiones',
  'sidebar.importTitle': 'Importar .sql o SQLite',
  'sidebar.importAria': 'Importar archivo',
  'sidebar.newConnection': 'Nueva conexión',
  'sidebar.filterPlaceholder': 'Filtrar tablas y claves',
  'sidebar.filterAria': 'Filtrar objetos',
  'sidebar.importConfirm': '¿Ejecutar {file} en {name}? Puede modificar o borrar datos.',
  'sidebar.cancel': 'Cancelar',
  'sidebar.run': 'Ejecutar',
  'sidebar.importDone': 'Importación terminada. Filas afectadas: {count}.',
  'sidebar.importConfirmLabel': 'Confirmar importación',
  'sidebar.loading': 'Cargando conexiones…',
  'sidebar.connect': 'Conectar',
  'sidebar.connectTo': 'Conectar a {name}',
  'sidebar.connecting': 'Conectando a {name}…',
  'sidebar.refreshNamed': 'Actualizar objetos de {name}',
  'sidebar.disconnectNamed': 'Desconectar de {name}',
  'sidebar.editNamed': 'Editar {name}',
  'sidebar.deleteNamed': 'Eliminar {name}',
  'sidebar.deleteConfirmNamed': 'Confirmar eliminación de {name}',
  'sidebar.treeAria': 'Objetos de {name}',
  'sidebar.refresh': 'Actualizar',
  'sidebar.disconnect': 'Desconectar',
  'sidebar.edit': 'Editar',
  'sidebar.delete': 'Eliminar',
  'sidebar.deleteConfirm': '¿Eliminar?',
  'sidebar.viewSuffix': ' (vista)',
  'sidebar.noMatch': 'Nada coincide con el filtro.',
  'sidebar.noObjects': 'Sin tablas ni vistas.',
  'sidebar.moreKeys': '… hay más claves',
  'sidebar.empty': 'Aún no hay conexiones.',
  'sidebar.openSqlFirst': 'Abre primero una conexión SQL para importar el archivo.',
  'sidebar.importFilterName': 'SQL o SQLite',

  'connection.editTitle': 'Editar conexión',
  'connection.newTitle': 'Nueva conexión',
  'connection.engine': 'Motor',
  'connection.name': 'Nombre',
  'connection.file': 'Archivo',
  'connection.pickFile': 'Elegir archivo…',
  'connection.host': 'Host',
  'connection.port': 'Puerto',
  'connection.redisDb': 'Número de base',
  'connection.database': 'Base de datos',
  'connection.user': 'Usuario',
  'connection.password': 'Contraseña',
  'connection.unchanged': 'Sin cambios',
  'connection.forgetPassword': 'Borrar la contraseña guardada',
  'connection.encryption': 'Cifrado',
  'connection.useSsh': 'Usar túnel SSH',
  'connection.sshHost': 'Servidor SSH',
  'connection.sshUser': 'Usuario SSH',
  'connection.keyPath': 'Clave privada (vacío para usar contraseña)',
  'connection.keyPassphrase': 'Passphrase de la clave',
  'connection.sshPassword': 'Contraseña SSH',
  'connection.sshHint': 'El host de arriba se resuelve desde el servidor SSH.',
  'connection.testing': 'Conectando…',
  'connection.testOk': 'Conexión correcta.',
  'connection.test': 'Probar',
  'connection.cancel': 'Cancelar',
  'connection.save': 'Guardar',
  'connection.sqliteFilter': 'SQLite',

  'ssl.disable': 'Sin SSL',
  'ssl.prefer': 'Preferir SSL',
  'ssl.require': 'Exigir SSL',
  'ssl.verifyFull': 'Verificar certificado',

  'engine.postgresql': 'PostgreSQL',
  'engine.mariadb': 'MariaDB / MySQL',
  'engine.mongodb': 'MongoDB',
  'engine.sqlite': 'SQLite',
  'engine.redis': 'Redis',

  'workspace.run': 'Ejecutar',
  'workspace.history': 'Historial',
  'workspace.page': 'Página {page}',
  'workspace.previous': 'Anterior',
  'workspace.next': 'Siguiente',
  'workspace.noHistory': 'Aún no hay consultas en esta conexión.',
  'workspace.clearHistory': 'Borrar historial',
  'workspace.running': 'Ejecutando…',
  'workspace.noRows': 'Sin filas. Filas afectadas: {affected}.',
  'workspace.noResults': 'Sin resultados.',
  'workspace.editorAria': 'Editor de consultas de {title}',
  'workspace.splitterAria': 'Redimensionar editor y resultados',
  'workspace.resultsAria': 'Resultados',
  'workspace.limitNotice': 'Se muestran los primeros {limit} resultados. Usa Siguiente para ver más o cambia el tamaño de página en Ajustes.',
  'workspace.export': 'Exportar JSON',
  'workspace.exporting': 'Exportando…',
  'workspace.exportDialogTitle': 'Exportar resultados',
  'workspace.exportFileName': 'nautilus-resultados.json',
  'workspace.exportFilter': 'Resultados JSON',
  'workspace.exportTitle': 'Exporta columnas, tipos y valores exactos de la página actual',
  'workspace.exported': 'Resultados exportados en {path}',

  'tabs.aria': 'Pestañas',
  'tabs.title': '{title} en {profile}',
  'tabs.close': 'Cerrar {title}',
  'tabs.new': 'Nueva pestaña',

  'grid.aria': 'Resultados de la consulta',
  'grid.null': 'NULL',
  'grid.copied': 'Celda copiada al portapapeles.',
  'grid.copyFailed': 'No se pudo copiar la celda.',
  'grid.jsonPanel': 'Contenido JSON de {column}',
  'grid.jsonPanelTitle': 'JSON · {column}',
  'grid.closeJson': 'Cerrar JSON'
} as const;

export type MessageKey = keyof typeof esMessages;

const enMessages: Record<MessageKey, string> = {
  'app.skipToContent': 'Skip to main content',
  'app.updateAvailableTitle': 'An update is available',
  'app.updateButton': 'Update v{version}',
  'app.fontSizeTitle': 'Change editor font size',
  'app.fontSizeButton': 'Aa {size}',
  'app.themeLabel': 'Theme',
  'app.help': 'Help',
  'app.settings': 'Settings',
  'app.about': 'About',
  'app.logoAlt': 'NautilusDB logo',
  'app.emptyHint': 'Create a connection or open an existing one.',
  'app.footerVersion': 'v{version} on {os}',
  'app.browserPreview': 'Browser preview',
  'app.backendError': 'Could not reach the backend. Restart the app.',

  'common.loading': 'Loading…',

  'toast.region': 'Notifications',
  'toast.dismiss': 'Dismiss notification',
  'toast.connectionSaved': 'Connection saved.',
  'toast.connectionDeleted': 'Connection deleted.',

  'theme.system': 'System',
  'theme.light': 'Light',
  'theme.dark': 'Dark',

  'language.label': 'Language',
  'language.system': 'System',
  'language.es': 'Español',
  'language.en': 'English',
  'language.hint': '“System” detects the operating system language; non-Spanish languages fall back to English.',

  'settings.title': 'Settings',
  'settings.appearance': 'Appearance',
  'settings.language': 'Language',
  'settings.results': 'Results',
  'settings.pageSize': 'Page size',
  'settings.pageSizeOption': '{size}',
  'settings.pageSizeHint': 'Applies to subsequent queries; open tabs keep their size while paging.',
  'settings.close': 'Close',

  'help.title': 'Help',
  'help.close': 'Close',
  'help.shortcutsTitle': 'Keyboard shortcuts',
  'help.enginesTitle': 'Syntax by engine',
  'help.troubleshootingTitle': 'Troubleshooting',

  'about.title': 'About NautilusDB',
  'about.version': 'Version',
  'about.os': 'System',
  'about.engines': 'Engines',
  'about.browserPreview': 'Browser preview',
  'about.updates': 'Updates',
  'about.updateChannel': 'Update channel',
  'about.channelStable': 'Stable',
  'about.channelBeta': 'Beta',
  'about.newVersion': 'New version v{version} is available (you have v{current}).',
  'about.updateSignedNote': 'Updates are verified with the signature of the selected channel.',
  'about.desktopOnly': 'Available only in the desktop app',
  'about.installing': 'Installing…',
  'about.installRestart': 'Install and restart',
  'about.checking': 'Checking…',
  'about.checkUpdates': 'Check for updates',
  'about.diagnosticsNote': 'The diagnostic includes the version, system, engines, recent connections, and redacted recent errors. Local logs are stored in the configuration folder.',
  'about.exporting': 'Exporting…',
  'about.close': 'Close',
  'about.exportDiagnostics': 'Export diagnostics',
  'about.exportDiagnosticsTitle': 'Save a diagnostic file',
  'about.exportDialogTitle': 'Export diagnostics',
  'about.exportFileName': 'nautilus-diagnostic.json',
  'about.exportFilter': 'JSON diagnostics',
  'about.saved': 'Diagnostics saved to {path}',

  'updates.status.checking': 'Checking for updates…',
  'updates.status.available': 'Update v{version} is available.',
  'updates.status.upToDate': 'You already have the latest version on this channel.',
  'updates.status.downloading': 'Downloading and installing the update…',
  'updates.status.installed': 'Update installed. Restarting…',

  'sidebar.connections': 'Connections',
  'sidebar.importTitle': 'Import .sql or SQLite',
  'sidebar.importAria': 'Import file',
  'sidebar.newConnection': 'New connection',
  'sidebar.filterPlaceholder': 'Filter tables and keys',
  'sidebar.filterAria': 'Filter objects',
  'sidebar.importConfirm': 'Run {file} on {name}? This may modify or delete data.',
  'sidebar.cancel': 'Cancel',
  'sidebar.run': 'Run',
  'sidebar.importDone': 'Import finished. Rows affected: {count}.',
  'sidebar.importConfirmLabel': 'Confirm import',
  'sidebar.loading': 'Loading connections…',
  'sidebar.connect': 'Connect',
  'sidebar.connectTo': 'Connect to {name}',
  'sidebar.connecting': 'Connecting to {name}…',
  'sidebar.refreshNamed': 'Refresh objects for {name}',
  'sidebar.disconnectNamed': 'Disconnect from {name}',
  'sidebar.editNamed': 'Edit {name}',
  'sidebar.deleteNamed': 'Delete {name}',
  'sidebar.deleteConfirmNamed': 'Confirm delete for {name}',
  'sidebar.treeAria': 'Objects in {name}',
  'sidebar.refresh': 'Refresh',
  'sidebar.disconnect': 'Disconnect',
  'sidebar.edit': 'Edit',
  'sidebar.delete': 'Delete',
  'sidebar.deleteConfirm': 'Delete?',
  'sidebar.viewSuffix': ' (view)',
  'sidebar.noMatch': 'Nothing matches the filter.',
  'sidebar.noObjects': 'No tables or views.',
  'sidebar.moreKeys': '… more keys',
  'sidebar.empty': 'No connections yet.',
  'sidebar.openSqlFirst': 'Open a SQL connection first to import the file.',
  'sidebar.importFilterName': 'SQL or SQLite',

  'connection.editTitle': 'Edit connection',
  'connection.newTitle': 'New connection',
  'connection.engine': 'Engine',
  'connection.name': 'Name',
  'connection.file': 'File',
  'connection.pickFile': 'Choose file…',
  'connection.host': 'Host',
  'connection.port': 'Port',
  'connection.redisDb': 'Database number',
  'connection.database': 'Database',
  'connection.user': 'User',
  'connection.password': 'Password',
  'connection.unchanged': 'Unchanged',
  'connection.forgetPassword': 'Delete saved password',
  'connection.encryption': 'Encryption',
  'connection.useSsh': 'Use SSH tunnel',
  'connection.sshHost': 'SSH server',
  'connection.sshUser': 'SSH user',
  'connection.keyPath': 'Private key (empty to use password)',
  'connection.keyPassphrase': 'Key passphrase',
  'connection.sshPassword': 'SSH password',
  'connection.sshHint': 'The host above is resolved from the SSH server.',
  'connection.testing': 'Connecting…',
  'connection.testOk': 'Connection successful.',
  'connection.test': 'Test',
  'connection.cancel': 'Cancel',
  'connection.save': 'Save',
  'connection.sqliteFilter': 'SQLite',

  'ssl.disable': 'No SSL',
  'ssl.prefer': 'Prefer SSL',
  'ssl.require': 'Require SSL',
  'ssl.verifyFull': 'Verify certificate',

  'engine.postgresql': 'PostgreSQL',
  'engine.mariadb': 'MariaDB / MySQL',
  'engine.mongodb': 'MongoDB',
  'engine.sqlite': 'SQLite',
  'engine.redis': 'Redis',

  'workspace.run': 'Run',
  'workspace.history': 'History',
  'workspace.page': 'Page {page}',
  'workspace.previous': 'Previous',
  'workspace.next': 'Next',
  'workspace.noHistory': 'No queries in this connection yet.',
  'workspace.clearHistory': 'Clear history',
  'workspace.running': 'Running…',
  'workspace.noRows': 'No rows. Rows affected: {affected}.',
  'workspace.noResults': 'No results.',
  'workspace.editorAria': 'Query editor for {title}',
  'workspace.splitterAria': 'Resize editor and results',
  'workspace.resultsAria': 'Results',
  'workspace.limitNotice': 'Showing the first {limit} results. Use Next to see more or change the page size in Settings.',
  'workspace.export': 'Export JSON',
  'workspace.exporting': 'Exporting…',
  'workspace.exportDialogTitle': 'Export results',
  'workspace.exportFileName': 'nautilus-results.json',
  'workspace.exportFilter': 'JSON results',
  'workspace.exportTitle': 'Export columns, types, and exact values from the current page',
  'workspace.exported': 'Results exported to {path}',

  'tabs.aria': 'Tabs',
  'tabs.title': '{title} on {profile}',
  'tabs.close': 'Close {title}',
  'tabs.new': 'New tab',

  'grid.aria': 'Query results',
  'grid.null': 'NULL',
  'grid.copied': 'Cell copied to clipboard.',
  'grid.copyFailed': 'Could not copy the cell.',
  'grid.jsonPanel': 'JSON content of {column}',
  'grid.jsonPanelTitle': 'JSON · {column}',
  'grid.closeJson': 'Close JSON'
};

export interface HelpShortcut {
  keys: string;
  description: string;
}

export interface HelpEngine {
  name: string;
  summary: string;
  examples: string[];
}

export interface HelpTopic {
  title: string;
  paragraphs: string[];
}

export interface HelpContent {
  shortcuts: HelpShortcut[];
  engines: HelpEngine[];
  troubleshooting: HelpTopic[];
}

const esHelp: HelpContent = {
  shortcuts: [
    { keys: 'Ctrl/Cmd + T', description: 'Abre una pestaña nueva para la conexión activa.' },
    { keys: 'Ctrl/Cmd + Shift + W', description: 'Cierra la pestaña activa.' },
    { keys: 'Ctrl/Cmd + K', description: 'Enfoca el filtro de tablas y claves.' },
    { keys: 'Ctrl/Cmd + 1…9', description: 'Cambia a la pestaña indicada.' },
    { keys: '← / →', description: 'Cambia de pestaña en la barra de pestañas.' },
    { keys: 'Supr', description: 'Cierra la pestaña enfocada en la barra de pestañas.' },
    { keys: '↑ / ↓ / Inicio / Fin', description: 'Recorre los objetos del explorador y las celdas de resultados.' },
    { keys: 'Ctrl/Cmd + C', description: 'Copia la celda activa con su valor exacto; los binarios se copian en hexadecimal.' },
    { keys: 'Enter / Espacio', description: 'Pliega o despliega una celda JSON en la cuadrícula.' },
    { keys: 'Ctrl/Cmd + Enter', description: 'Ejecuta la selección o todo el editor.' },
    { keys: 'Ctrl/Cmd + ,', description: 'Abre Ajustes.' },
    { keys: 'F1', description: 'Abre esta ayuda.' }
  ],
  engines: [
    {
      name: 'PostgreSQL',
      summary: 'SQL estándar con comillas dobles para identificadores. Las consultas SELECT de una sola sentencia se paginan en el servidor con LIMIT/OFFSET; el resto se repite en una transacción de solo lectura.',
      examples: [
        '-- Tablas del esquema public',
        'SELECT * FROM public."tabla" LIMIT 100;',
        'SELECT version();'
      ]
    },
    {
      name: 'MariaDB / MySQL',
      summary: 'SQL con identificadores entre comillas invertidas. Las consultas SELECT de una sola sentencia se paginan en el servidor con LIMIT/OFFSET; el resto se repite en una transacción de solo lectura.',
      examples: [
        'SHOW TABLES;',
        'SELECT * FROM `base`.`tabla` LIMIT 100;'
      ]
    },
    {
      name: 'SQLite',
      summary: 'Abre archivos existentes; nunca crea una base nueva. Usa comillas dobles para identificadores. Las consultas SELECT se paginan con LIMIT/OFFSET y al paginar se bloquean las escrituras.',
      examples: [
        'SELECT * FROM "tabla" LIMIT 100;',
        "SELECT name FROM sqlite_master WHERE type = 'table';"
      ]
    },
    {
      name: 'MongoDB',
      summary: 'Consulta JSON con collection (obligatoria) y database, filter, sort y projection opcionales. Devuelve hasta el tamaño de página configurado en Ajustes (100, 500, 1000 o 5000) documentos por página.',
      examples: [
        '{',
        '  "database": "tienda",',
        '  "collection": "pedidos",',
        '  "filter": { "estado": "pagado" },',
        '  "sort": { "creado": -1 },',
        '  "projection": { "_id": 0 }',
        '}'
      ]
    },
    {
      name: 'Redis',
      summary: 'Un comando por línea, con comillas simples o dobles. No se permiten suscripciones, MONITOR, comandos bloqueantes ni SELECT (la base se elige en el perfil). Se paginan LRANGE, SMEMBERS, ZRANGE, HGETALL, HKEYS, HVALS y KEYS.',
      examples: [
        'GET "clave"',
        'LRANGE "lista" 0 -1',
        'HGETALL "hash"',
        'ZRANGE "zset" 0 -1 WITHSCORES'
      ]
    }
  ],
  troubleshooting: [
    {
      title: 'Llavero del sistema',
      paragraphs: [
        'Las contraseñas de conexión y los secretos SSH se guardan en el llavero del sistema con el servicio io.github.nautilusdb; nunca se escriben en connections.json.',
        'macOS usa el Llavero de acceso, Windows el Administrador de credenciales y Linux GNOME Keyring o KWallet.',
        'Si aparece un error de llavero (keyring), desbloquéalo e inténtalo de nuevo. Al eliminar una conexión o marcar «Borrar la contraseña guardada» se borran sus entradas.'
      ]
    },
    {
      title: 'SSH y known_hosts',
      paragraphs: [
        'El túnel SSH solo acepta servidores cuya clave esté registrada en ~/.ssh/known_hosts; nunca acepta claves desconocidas.',
        'Si el host es nuevo, conéctate una vez con ssh -p PUERTO USUARIO@SERVIDOR para registrar su clave y vuelve a probar.',
        'El host y el puerto de la base de datos se resuelven desde el servidor SSH. La clave privada admite ~; si se deja vacía se usa la contraseña SSH.',
        'El modo «Verificar certificado» (verify-full) no está disponible con túnel SSH porque el nombre del certificado no coincidiría.'
      ]
    },
    {
      title: 'TLS/SSL',
      paragraphs: [
        'Sin SSL: sin cifrado. Preferir SSL: intenta cifrar y continúa sin SSL si el servidor no lo ofrece (solo PostgreSQL y MariaDB/MySQL).',
        'Exigir SSL: cifra la conexión pero no valida la identidad del servidor; en MongoDB y Redis permite certificados no válidos. Úsalo solo en pruebas.',
        'Verificar certificado: valida el certificado y el nombre del host; falla con certificados autofirmados o nombres que no coinciden. No se puede combinar con túnel SSH.'
      ]
    },
    {
      title: 'Resultados tipados',
      paragraphs: [
        'La cuadrícula distingue NULL, texto, números, booleanos, JSON, fechas y binarios. Los números grandes y decimales se muestran como texto exacto para no perder precisión.',
        'Los binarios se muestran en hexadecimal y el detalle incluye base64 y tamaño; al copiar una celda binaria se copia el hexadecimal completo. Las celdas JSON se despliegan con clic o con Enter/Espacio.',
        '«Exportar JSON» guarda la página actual con metadatos de columna y celdas tipadas (incluido base64 para binarios) sin redondear números.'
      ]
    },
    {
      title: 'Registros y diagnóstico',
      paragraphs: [
        'Los registros locales se escriben en la carpeta de configuración de la app (logs/nautilus.log) con rotación de 1 MiB y 3 copias, y redacción de contraseñas, tokens y claves.',
        'Desde «Acerca de» puedes exportar un diagnóstico JSON con versión, sistema, motores, conexiones recientes y errores redactados; revísalo antes de compartirlo.'
      ]
    }
  ]
};

const enHelp: HelpContent = {
  shortcuts: [
    { keys: 'Ctrl/Cmd + T', description: 'Open a new tab for the active connection.' },
    { keys: 'Ctrl/Cmd + Shift + W', description: 'Close the active tab.' },
    { keys: 'Ctrl/Cmd + K', description: 'Focus the table and key filter.' },
    { keys: 'Ctrl/Cmd + 1…9', description: 'Switch to the indicated tab.' },
    { keys: '← / →', description: 'Switch tabs in the tab bar.' },
    { keys: 'Delete', description: 'Close the focused tab in the tab bar.' },
    { keys: '↑ / ↓ / Home / End', description: 'Move through explorer objects and result cells.' },
    { keys: 'Ctrl/Cmd + C', description: 'Copy the active cell with its exact value; binaries are copied as hexadecimal.' },
    { keys: 'Enter / Space', description: 'Collapse or expand a JSON cell in the grid.' },
    { keys: 'Ctrl/Cmd + Enter', description: 'Run the selection or the whole editor.' },
    { keys: 'Ctrl/Cmd + ,', description: 'Open Settings.' },
    { keys: 'F1', description: 'Open this help.' }
  ],
  engines: [
    {
      name: 'PostgreSQL',
      summary: 'Standard SQL with double quotes for identifiers. Single-statement SELECT queries are paginated on the server with LIMIT/OFFSET; other queries are repeated in a read-only transaction.',
      examples: [
        '-- Tables in the public schema',
        'SELECT * FROM public."table" LIMIT 100;',
        'SELECT version();'
      ]
    },
    {
      name: 'MariaDB / MySQL',
      summary: 'SQL with backtick-quoted identifiers. Single-statement SELECT queries are paginated on the server with LIMIT/OFFSET; other queries are repeated in a read-only transaction.',
      examples: [
        'SHOW TABLES;',
        'SELECT * FROM `database`.`table` LIMIT 100;'
      ]
    },
    {
      name: 'SQLite',
      summary: 'Opens existing files; never creates a new database. Use double quotes for identifiers. SELECT queries are paginated with LIMIT/OFFSET and paging blocks writes.',
      examples: [
        'SELECT * FROM "table" LIMIT 100;',
        "SELECT name FROM sqlite_master WHERE type = 'table';"
      ]
    },
    {
      name: 'MongoDB',
      summary: 'JSON query with a required collection and optional database, filter, sort, and projection fields. Returns up to the page size configured in Settings (100, 500, 1000, or 5000) documents per page.',
      examples: [
        '{',
        '  "database": "shop",',
        '  "collection": "orders",',
        '  "filter": { "status": "paid" },',
        '  "sort": { "created": -1 },',
        '  "projection": { "_id": 0 }',
        '}'
      ]
    },
    {
      name: 'Redis',
      summary: 'One command per line, with single or double quotes. Subscriptions, MONITOR, blocking commands, and SELECT are not allowed (the database is chosen in the profile). LRANGE, SMEMBERS, ZRANGE, HGETALL, HKEYS, HVALS, and KEYS are paginated.',
      examples: [
        'GET "key"',
        'LRANGE "list" 0 -1',
        'HGETALL "hash"',
        'ZRANGE "zset" 0 -1 WITHSCORES'
      ]
    }
  ],
  troubleshooting: [
    {
      title: 'System keychain',
      paragraphs: [
        'Connection passwords and SSH secrets are stored in the system keychain under the io.github.nautilusdb service; they are never written to connections.json.',
        'macOS uses Keychain Access, Windows uses Credential Manager, and Linux uses GNOME Keyring or KWallet.',
        'If a keychain (keyring) error appears, unlock it and try again. Deleting a connection or checking “Delete saved password” removes its entries.'
      ]
    },
    {
      title: 'SSH and known_hosts',
      paragraphs: [
        'The SSH tunnel only accepts servers whose key is registered in ~/.ssh/known_hosts; unknown keys are never accepted.',
        'If the host is new, connect once with ssh -p PORT USER@SERVER to register its key, then try again.',
        'The database host and port are resolved from the SSH server. The private key path supports ~; leave it empty to use the SSH password.',
        '“Verify certificate” (verify-full) is not available over an SSH tunnel because the certificate hostname would not match.'
      ]
    },
    {
      title: 'TLS/SSL',
      paragraphs: [
        'No SSL: no encryption. Prefer SSL: tries to encrypt and falls back to no SSL if the server does not offer it (PostgreSQL and MariaDB/MySQL only).',
        'Require SSL: encrypts the connection but does not validate the server identity; on MongoDB and Redis it allows invalid certificates. Use only for testing.',
        'Verify certificate: validates the certificate and hostname; it fails for self-signed certificates or mismatched names. It cannot be combined with an SSH tunnel.'
      ]
    },
    {
      title: 'Typed results',
      paragraphs: [
        'The grid distinguishes NULL, text, numbers, booleans, JSON, dates, and binaries. Large integers and decimals are shown as exact text so precision is not lost.',
        'Binaries are shown in hexadecimal and their details include base64 and size; copying a binary cell copies the full hexadecimal value. JSON cells expand with a click or Enter/Space.',
        '“Export JSON” saves the current page with column metadata and typed cells (including base64 for binaries) without rounding numbers.'
      ]
    },
    {
      title: 'Logs and diagnostics',
      paragraphs: [
        'Local logs are written to the app configuration folder (logs/nautilus.log) with 1 MiB rotation and 3 backups, redacting passwords, tokens, and keys.',
        'From “About” you can export a JSON diagnostic with the version, system, engines, recent connections, and redacted errors; review it before sharing.'
      ]
    }
  ]
};

export const errorCodes = [
  'auth',
  'network',
  'ssl',
  'ssh',
  'timeout',
  'driver',
  'invalid',
  'keyring',
  'storage',
  'update',
  'unknown'
] as const;

export type ErrorCodeKey = (typeof errorCodes)[number];

export interface ErrorEntry {
  title: string;
  action: string;
}

const esErrors: Record<ErrorCodeKey, ErrorEntry> = {
  auth: {
    title: 'Autenticación fallida',
    action: 'Verifica el usuario y la contraseña en los datos de la conexión y vuelve a intentarlo.'
  },
  network: {
    title: 'Error de red',
    action: 'Comprueba que el servidor esté encendido y accesible, y revisa el host, el puerto, la red y el firewall.'
  },
  ssl: {
    title: 'Error de SSL/TLS',
    action: 'Revisa el modo de cifrado y el certificado del servidor, o prueba con «Preferir SSL».'
  },
  ssh: {
    title: 'Error del túnel SSH',
    action: 'Verifica el servidor SSH, el usuario, la clave o contraseña, y que el host esté registrado en known_hosts.'
  },
  timeout: {
    title: 'Tiempo de espera agotado',
    action: 'Comprueba la conectividad con el servidor y vuelve a intentarlo; si persiste, reduce la consulta o el tiempo de espera.'
  },
  driver: {
    title: 'Error del motor de base de datos',
    action: 'Revisa la consulta, los permisos del usuario y el estado del servidor de base de datos.'
  },
  invalid: { title: 'Datos no válidos', action: '' },
  keyring: {
    title: 'Error del llavero del sistema',
    action: 'Desbloquea el llavero del sistema y vuelve a intentarlo.'
  },
  storage: {
    title: 'Error de almacenamiento',
    action: 'Revisa los permisos del archivo o de la carpeta de configuración de la aplicación.'
  },
  update: {
    title: 'Error al actualizar la aplicación',
    action: 'Comprueba tu conexión a Internet y que el canal elegido tenga una versión publicada; vuelve a intentarlo en unos minutos.'
  },
  unknown: { title: 'Error inesperado', action: '' }
};

const enErrors: Record<ErrorCodeKey, ErrorEntry> = {
  auth: {
    title: 'Authentication failed',
    action: 'Check the username and password in the connection details and try again.'
  },
  network: {
    title: 'Network error',
    action: 'Make sure the server is running and reachable, and check the host, port, network, and firewall.'
  },
  ssl: {
    title: 'SSL/TLS error',
    action: 'Check the encryption mode and the server certificate, or try “Prefer SSL”.'
  },
  ssh: {
    title: 'SSH tunnel error',
    action: 'Check the SSH server, user, key or password, and make sure the host is listed in known_hosts.'
  },
  timeout: {
    title: 'Request timed out',
    action: 'Check connectivity to the server and try again; if it persists, simplify the query or reduce the timeout.'
  },
  driver: {
    title: 'Database engine error',
    action: 'Check the query, the user permissions, and the database server status.'
  },
  invalid: { title: 'Invalid input', action: '' },
  keyring: {
    title: 'System keychain error',
    action: 'Unlock the system keychain and try again.'
  },
  storage: {
    title: 'Storage error',
    action: 'Check the permissions of the file or the application configuration folder.'
  },
  update: {
    title: 'Application update error',
    action: 'Check your Internet connection and that the selected channel has a published version; try again in a few minutes.'
  },
  unknown: { title: 'Unexpected error', action: '' }
};

export interface BackendTranslations {
  exact: Record<string, string>;
  patterns: { pattern: RegExp; replacement: string }[];
}

const enBackend: BackendTranslations = {
  exact: {
    'Completa los campos obligatorios.': 'Fill in the required fields.',
    'Este motor no admite "Preferir SSL".': 'This engine does not support "Prefer SSL".',
    'Completa los datos del servidor SSH.': 'Fill in the SSH server details.',
    'Con túnel SSH no se puede verificar el nombre del certificado.':
      'Certificate hostname verification is not available over an SSH tunnel.',
    'El perfil ya no existe.': 'The profile no longer exists.',
    'La conexión está cerrada.': 'The connection is closed.',
    'La consulta superó los 60 segundos.': 'The query timed out after 60 seconds.',
    'El archivo supera los 50 MB.': 'The file exceeds 50 MB.',
    'Filtro de MongoDB no válido.': 'Invalid MongoDB filter.',
    'Indica "database" en la consulta.': 'Specify "database" in the query.',
    'Solo se pagina una sentencia.': 'Only a single statement can be paginated.',
    'Tamaño de página no válido (100, 500, 1000 o 5000).':
      'Invalid page size (100, 500, 1000, or 5000).',
    'Faltan comillas de cierre.': 'A closing quote is missing.',
    'La base de Redis es un número.': 'The Redis database must be a number.',
    'Escribe un comando.': 'Type a command.',
    'Este comando no se pagina.': 'This command cannot be paginated.',
    'Este motor no importa archivos .sql.': 'This engine does not import .sql files.',
    'La conexión SSH superó los 10 segundos de espera.':
      'The SSH connection timed out after 10 seconds.',
    'Tiempo de conexión agotado tras 15 segundos.': 'Connection timed out after 15 seconds.',
    'el servidor rechazó la autenticación: revisa el usuario y la clave o contraseña SSH':
      'the server rejected authentication: check the SSH user and key or password',
    'No hay actualizaciones disponibles para este canal.':
      'No updates are available for this channel.',
    'Las actualizaciones no están configuradas: falta la clave pública de firma en plugins.updater.pubkey.':
      'Updates are not configured: the signing public key is missing in plugins.updater.pubkey.'
  },
  patterns: [
    { pattern: /^No se pudo leer el archivo: (.*)$/, replacement: 'Could not read the file: $1' },
    { pattern: /^JSON no válido: (.*)$/, replacement: 'Invalid JSON: $1' },
    { pattern: /^(.+) no está permitido en el editor\.$/, replacement: '$1 is not allowed in the editor.' },
    {
      pattern: /^(.*)\. Si el servidor es nuevo, conéctate antes una vez con: (.*)$/,
      replacement: '$1. If the server is new, connect once first with: $2'
    },
    {
      pattern: /^Canal de actualización desconocido: (.*)\.$/,
      replacement: 'Unknown update channel: $1.'
    }
  ]
};

export interface Catalog {
  messages: Record<MessageKey, string>;
  errors: Record<ErrorCodeKey, ErrorEntry>;
  help: HelpContent;
  backend: BackendTranslations;
}

export const catalogs: Record<Locale, Catalog> = {
  es: {
    messages: esMessages,
    errors: esErrors,
    help: esHelp,
    backend: { exact: {}, patterns: [] }
  },
  en: {
    messages: enMessages,
    errors: enErrors,
    help: enHelp,
    backend: enBackend
  }
};

export function translateMessage(
  catalog: Catalog,
  key: MessageKey,
  params?: Record<string, string | number>
): string {
  const template = catalog.messages[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match
  );
}

export function localizeBackendDetail(text: string, backend: BackendTranslations): string {
  let result = backend.exact[text] ?? text;
  for (const { pattern, replacement } of backend.patterns) {
    if (pattern.test(result)) result = result.replace(pattern, replacement);
  }
  return result;
}
