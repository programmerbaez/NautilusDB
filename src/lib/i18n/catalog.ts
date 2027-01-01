export type Locale = 'es' | 'en';

const esMessages = {
  'app.skipToContent': 'Saltar al contenido principal',
  'app.updateAvailableTitle': 'Hay una actualización disponible',
  'app.updateButton': 'Actualización v{version}',
  'app.fontSizeTitle': 'Cambiar tamaño de letra del editor',
  'app.fontSizeButton': 'Aa {size}',
  'app.themeLabel': 'Tema',
  'app.help': 'Ayuda',
  'app.shortcuts': 'Atajos',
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
  'toast.connectionDuplicated': 'Conexión duplicada como «{name}».',
  'toast.profilesExported': 'Perfiles exportados en {path}.',
  'toast.profilesImported': 'Perfiles importados: {added} nuevos, {replaced} reemplazados, {renamed} renombrados, {skipped} omitidos.',
  'toast.reconnecting': 'Conexión perdida. Reconectando con «{name}»…',
  'toast.reconnected': 'Conexión restablecida con «{name}».',
  'toast.reconnectFailed': 'No se pudo reconectar con «{name}».',
  'toast.sshHostTrusted': 'Host SSH registrado en known_hosts.',
  'toast.copy': 'Copiar mensaje',
  'toast.copied': 'Mensaje copiado',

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
  'settings.editor': 'Editor',
  'settings.queries': 'Consultas',
  'settings.history': 'Historial',
  'settings.security': 'Seguridad',
  'settings.results': 'Resultados',
  'settings.fontSize': 'Tamaño de fuente',
  'settings.fontSizeOption': '{size} px',
  'settings.queryTimeout': 'Tiempo de espera de consultas (segundos)',
  'settings.queryTimeoutHint': 'Entre 5 y 600 segundos; se aplica a las próximas consultas.',
  'settings.historyEnabled': 'Guardar historial de consultas',
  'settings.historyLimit': 'Máximo de entradas del historial',
  'settings.historyLimitOption': '{count}',
  'settings.historyRetention': 'Caducidad del historial',
  'settings.historyRetentionOption': '{days} días',
  'settings.historyRetentionNever': 'Sin caducidad',
  'settings.historyHint': 'Las consultas nuevas se guardan por conexión hasta el máximo y la caducidad indicados. Al desactivar el historial se borran las entradas guardadas; las consultas con contraseñas, tokens o cadenas de conexión no se guardan.',
  'settings.historyPrivacy': 'Privacidad: el historial se guarda sin cifrar en el almacenamiento local de este dispositivo. Puedes exportarlo o borrarlo desde el panel Historial.',
  'settings.editorLineNumbers': 'Mostrar números de línea',
  'settings.editorWordWrap': 'Ajustar líneas largas',
  'settings.editorTabSize': 'Tamaño de tabulación',
  'settings.editorTabSizeOption': '{size} espacios',
  'settings.confirmDestructive': 'Confirmar sentencias destructivas',
  'settings.confirmDestructiveHint': 'Pide confirmación antes de ejecutar DROP, TRUNCATE o DELETE/UPDATE sin WHERE en SQL, o comandos de escritura en Redis, desde el editor.',
  'settings.export': 'Exportar ajustes',
  'settings.exporting': 'Exportando…',
  'settings.exportDialogTitle': 'Exportar ajustes',
  'settings.exportFileName': 'nautilus-ajustes.json',
  'settings.exportFilter': 'Ajustes JSON',
  'settings.exported': 'Ajustes exportados en {path}',
  'settings.reset': 'Restablecer ajustes',
  'settings.resetDone': 'Ajustes restablecidos a los valores predeterminados.',
  'settings.pageSize': 'Tamaño de página',
  'settings.pageSizeOption': '{size}',
  'settings.pageSizeHint': 'Se aplica a las próximas consultas; las pestañas abiertas conservan su tamaño al paginar.',
  'settings.close': 'Cerrar',

  'confirm.title': 'Confirmar sentencia destructiva',
  'confirm.detected': 'Se detectó una sentencia {kind} que puede modificar o eliminar datos.',
  'confirm.detail.drop': 'DROP elimina objetos y sus datos de forma permanente.',
  'confirm.detail.truncate': 'TRUNCATE vacía una tabla completa.',
  'confirm.detail.delete': 'DELETE sin WHERE puede eliminar todas las filas de la tabla.',
  'confirm.detail.update': 'UPDATE sin WHERE puede modificar todas las filas de la tabla.',
  'confirm.queryLabel': 'Consulta:',
  'confirm.cancel': 'Cancelar',
  'confirm.execute': 'Confirmar',
  'confirm.hint': 'Puedes desactivar esta confirmación en Ajustes → Seguridad.',

  'help.title': 'Ayuda',
  'help.close': 'Cerrar',
  'help.shortcutsTitle': 'Atajos de teclado',
  'help.allShortcuts': 'Ver todos los atajos de teclado',
  'help.enginesTitle': 'Sintaxis por motor',
  'help.troubleshootingTitle': 'Solución de problemas',

  'about.title': 'Acerca de NautilusDB',
  'about.version': 'Versión',
  'about.os': 'Sistema',
  'about.license': 'Licencia',
  'about.repository': 'Repositorio',
  'about.configPath': 'Carpeta de configuración',
  'about.configPathUnavailable': 'No disponible en la vista previa del navegador',
  'about.copyConfigPath': 'Copiar ruta de configuración',
  'about.configPathCopied': 'Ruta copiada',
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
  'sidebar.importTitle': 'Importar .sql, SQLite, CSV o JSON',
  'sidebar.importAria': 'Importar archivo',
  'sidebar.exportProfiles': 'Exportar perfiles',
  'sidebar.exportProfilesTitle': 'Exportar perfiles a JSON sin contraseñas ni secretos',
  'sidebar.exportProfilesDialogTitle': 'Exportar perfiles',
  'sidebar.exportProfilesFileName': 'nautilus-perfiles.json',
  'sidebar.exportProfilesFilter': 'Perfiles JSON',
  'sidebar.importProfiles': 'Importar perfiles',
  'sidebar.importProfilesTitle': 'Importar perfiles desde un JSON exportado',
  'sidebar.importProfilesFilter': 'Perfiles JSON',
  'sidebar.actionsNamed': 'Acciones de {name}',
  'sidebar.menuAria': 'Menú de acciones de {name}',
  'sidebar.duplicate': 'Duplicar',
  'sidebar.duplicateNamed': 'Duplicar {name}',
  'sidebar.groupAria': 'Grupo {group}',
  'sidebar.readOnlyBadge': 'Solo lectura',
  'sidebar.status.disconnected': 'Sin conexión',
  'sidebar.status.connecting': 'Conectando…',
  'sidebar.status.connected': 'Conectado',
  'sidebar.status.reconnecting': 'Reconectando…',
  'sidebar.status.error': 'Error de conexión',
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
  'sidebar.database': 'Base de datos',
  'sidebar.databaseChanged': 'Base de datos cambiada a {database}.',
  'sidebar.refresh': 'Actualizar',
  'sidebar.disconnect': 'Desconectar',
  'sidebar.edit': 'Editar',
  'sidebar.delete': 'Eliminar',
  'sidebar.deleteConfirm': '¿Eliminar?',
  'sidebar.viewSuffix': ' (vista)',
  'sidebar.noMatch': 'Nada coincide con el filtro.',
  'sidebar.noObjects': 'Sin tablas ni vistas.',
  'sidebar.loadMore': 'Cargar más claves',
  'sidebar.loadingKeys': 'Cargando claves…',
  'sidebar.redisLoaded': '{count} claves cargadas',
  'sidebar.noKeys': 'Sin claves.',
  'sidebar.empty': 'Aún no hay conexiones.',
  'sidebar.openSqlFirst': 'Abre primero una conexión SQL para importar el archivo.',
  'sidebar.importFilterName': 'SQL, SQLite, CSV o JSON',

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
  'connection.keyPath': 'Ruta de la clave privada',
  'connection.keyPassphrase': 'Passphrase de la clave',
  'connection.sshPassword': 'Contraseña SSH',
  'connection.sshAuth': 'Autenticación SSH',
  'connection.sshAuthPassword': 'Contraseña',
  'connection.sshAuthKey': 'Clave privada',
  'connection.sshAuthAgent': 'Agente SSH',
  'connection.sshAgentHint': 'Usa el agente SSH del sistema (SSH_AUTH_SOCK en macOS/Linux o el agente de OpenSSH en Windows). Carga la clave con ssh-add antes de conectar.',
  'connection.sshHint': 'El host de arriba se resuelve desde el servidor SSH. La huella del servidor se comprueba contra ~/.ssh/known_hosts y solo se añade tras tu confirmación.',
  'connection.sshTrustTitle': 'Huella del servidor SSH desconocido',
  'connection.sshTrustBody': 'El servidor {host}:{port} no está en ~/.ssh/known_hosts. Compara la huella SHA256 con el administrador del servidor antes de confiar.',
  'connection.sshTrustFingerprint': 'Huella SHA256',
  'connection.sshTrustAlgorithm': 'Algoritmo',
  'connection.sshTrustHint': 'Si confías, la clave se añadirá a ~/.ssh/known_hosts.',
  'connection.sshTrustConfirm': 'Confiar y probar',
  'sshTrust.title': 'Confiar en el servidor SSH',
  'sshTrust.body': 'El servidor SSH {host}:{port} de «{name}» no está en ~/.ssh/known_hosts. Compara la huella SHA256 con el administrador del servidor antes de confiar.',
  'sshTrust.host': 'Servidor',
  'sshTrust.fingerprint': 'Huella SHA256',
  'sshTrust.algorithm': 'Algoritmo',
  'sshTrust.hint': 'Si confías, la clave se añadirá a ~/.ssh/known_hosts y se reintentará la conexión.',
  'sshTrust.confirm': 'Confiar y conectar',
  'sshTrust.cancel': 'Cancelar',
  'sshTrust.busy': 'Conectando…',
  'connection.readOnly': 'Solo lectura (deshabilitar edición de datos)',
  'connection.group': 'Grupo o carpeta',
  'connection.groupPlaceholder': 'Sin grupo',
  'connection.color': 'Color',
  'connection.colorNone': 'Sin color',
  'connection.color.red': 'Rojo',
  'connection.color.amber': 'Ámbar',
  'connection.color.green': 'Verde',
  'connection.color.blue': 'Azul',
  'connection.color.purple': 'Morado',
  'connection.color.slate': 'Gris',
  'connection.order': 'Orden',
  'connection.testing': 'Conectando…',
  'connection.testOk': 'Conexión correcta.',
  'connection.test': 'Probar',
  'connection.cancel': 'Cancelar',
  'connection.save': 'Guardar',
  'connection.sqliteFilter': 'SQLite',
  'connection.pick': 'Examinar…',
  'connection.tlsSection': 'TLS / mTLS',
  'connection.tlsHint': 'La CA valida el certificado del servidor; el certificado y la clave de cliente permiten mTLS. Las rutas admiten ~.',
  'connection.tlsCa': 'CA personalizada (opcional)',
  'connection.tlsCert': 'Certificado de cliente (opcional)',
  'connection.tlsKey': 'Clave privada de cliente (opcional)',
  'connection.tlsPathPlaceholder': 'Ruta del archivo…',
  'connection.tlsFilter': 'Certificados y claves',
  'connection.tlsPick.ca': 'Examinar… archivo de CA',
  'connection.tlsPick.cert': 'Examinar… certificado de cliente',
  'connection.tlsPick.key': 'Examinar… clave privada',
  'connection.tlsPairError': 'Selecciona el certificado de cliente y la clave privada de cliente juntos.',
  'connection.tlsKeyPassphrase': 'Passphrase de la clave de cliente',
  'connection.tlsKeyPassphraseHint': 'Se guarda en el llavero del sistema; déjala vacía para conservar la guardada.',
  'connection.tlsVerifyHostname': 'Verificar el host del certificado',
  'connection.tlsVerifyHint': 'Solo se aplica con «Verificar certificado»; desmárcala si el certificado no coincide con el host configurado.',
  'connection.tlsMongoHostHint': 'MongoDB no permite desactivar solo la verificación del nombre del host.',

  'ssl.disable': 'Sin SSL',
  'ssl.prefer': 'Preferir SSL',
  'ssl.require': 'Exigir SSL',
  'ssl.verifyFull': 'Verificar certificado',

  'engine.postgresql': 'PostgreSQL',
  'engine.mariadb': 'MariaDB / MySQL',
  'engine.mongodb': 'MongoDB',
  'engine.sqlite': 'SQLite',
  'engine.redis': 'Redis',

  'workspace.readOnlyBadge': 'Solo lectura',
  'workspace.readOnlyTitle': 'El perfil está en modo solo lectura: las escrituras se rechazan.',
  'profileImport.title': 'Importar perfiles',
  'profileImport.summary': 'Perfiles: {count} · Conflictos: {conflicts}.',
  'profileImport.exportedAt': 'Exportado: {date}',
  'profileImport.noDate': 'Sin fecha de exportación',
  'profileImport.format': 'Formato: {format} v{version}',
  'profileImport.conflictId': 'Conflicto de identificador con «{name}»',
  'profileImport.conflictName': 'Conflicto de nombre con «{name}»',
  'profileImport.noConflict': 'Sin conflicto',
  'profileImport.listAria': 'Perfiles a importar',
  'profileImport.strategy': 'Estrategia ante conflictos',
  'profileImport.strategy.skip': 'Omitir los existentes',
  'profileImport.strategy.replace': 'Reemplazar los existentes',
  'profileImport.strategy.rename': 'Renombrar los nuevos',
  'profileImport.hint': 'Los archivos de perfiles no incluyen contraseñas, claves ni otros secretos.',
  'profileImport.confirm': 'Importar',
  'profileImport.busy': 'Importando…',
  'profileImport.cancel': 'Cancelar',
  'profileImport.readOnly': 'Solo lectura',
  'profileImport.empty': 'La exportación no contiene perfiles.',
  'workspace.run': 'Ejecutar',
  'workspace.format': 'Formatear',
  'workspace.formatTitle': 'Formatear SQL (Ctrl/Cmd + Mayús + F)',
  'workspace.comment': 'Comentar',
  'workspace.commentTitle': 'Comentar o descomentar líneas (Ctrl/Cmd + /)',
  'workspace.history': 'Historial',
  'workspace.page': 'Página {page}',
  'workspace.previous': 'Anterior',
  'workspace.next': 'Siguiente',
  'workspace.noHistory': 'Aún no hay consultas en esta conexión.',
  'workspace.noHistoryMatch': 'No hay consultas que coincidan con los filtros.',
  'workspace.historySearchPlaceholder': 'Buscar en el historial',
  'workspace.historySearchAria': 'Buscar consultas en el historial',
  'workspace.historyRange': 'Rango de fechas',
  'workspace.historyRange.all': 'Todas',
  'workspace.historyRange.day': 'Últimas 24 horas',
  'workspace.historyRange.week': 'Últimos 7 días',
  'workspace.historyRange.month': 'Últimos 30 días',
  'workspace.historyFavoritesOnly': 'Solo favoritos',
  'workspace.historyFavorite': 'Marcar como favorita: {query}',
  'workspace.historyUnfavorite': 'Quitar de favoritas: {query}',
  'workspace.historyRerun': 'Reejecutar',
  'workspace.historyRerunQuery': 'Reejecutar {query}',
  'workspace.clearHistory': 'Borrar historial',
  'workspace.clearAllHistory': 'Borrar todo el historial',
  'workspace.exportHistory': 'Exportar historial',
  'workspace.exportHistoryDialogTitle': 'Exportar historial',
  'workspace.exportHistoryFileName': 'nautilus-historial.json',
  'workspace.exportHistoryFilter': 'Historial JSON',
  'workspace.historyExported': 'Historial exportado en {path}',
  'workspace.historyCleared': 'Historial borrado.',
  'workspace.historyPrivacy': 'El historial se guarda sin cifrar en este dispositivo; las consultas con contraseñas, tokens o cadenas de conexión no se guardan.',
  'workspace.running': 'Ejecutando…',
  'workspace.noRows': 'Sin filas. Filas afectadas: {affected}.',
  'workspace.noResults': 'Sin resultados.',
  'workspace.editorAria': 'Editor de consultas de {title}',
  'editor.statementStatus': 'Sentencia {index} de {total}',
  'editor.selectionStatus': 'Selección',
  'editor.noStatement': 'Sin sentencia para ejecutar',
  'editor.context': 'Base: {database} · Esquema: {schema}',
  'editor.moreProblems': '+{count} más',
  'editor.problemAt': 'Línea {line}, columna {column}: {message}',
  'editor.kindFunction': 'función',
  'editor.kindKeyword': 'palabra clave',
  'editor.kindTable': 'tabla',
  'editor.kindView': 'vista',
  'editor.unterminatedString': 'Cadena sin cerrar.',
  'editor.unterminatedIdentifier': 'Identificador entre comillas sin cerrar.',
  'editor.unterminatedComment': 'Comentario sin cerrar.',
  'editor.unterminatedDollar': 'Cadena entre etiquetas sin cerrar.',
  'editor.unclosedParen': 'Paréntesis sin cerrar.',
  'editor.unmatchedParen': 'Paréntesis de cierre sin apertura.',
  'editor.syntaxError': 'Error de sintaxis.',
  'workspace.splitterAria': 'Redimensionar editor y resultados',
  'workspace.resultsAria': 'Resultados',
  'workspace.resultsTabsAria': 'Resultados del script',
  'workspace.resultTab': 'Resultado {index}',
  'workspace.limitNotice': 'Se muestran los primeros {limit} resultados. Usa Siguiente para ver más o cambia el tamaño de página en Ajustes.',
  'workspace.export': 'Exportar JSON',
  'workspace.exporting': 'Exportando…',
  'workspace.exportDialogTitle': 'Exportar resultados',
  'workspace.exportFileName': 'nautilus-resultados.json',
  'workspace.exportFilter': 'Resultados JSON',
  'workspace.exportTitle': 'Exporta columnas, tipos y valores exactos de la página actual',
  'workspace.exported': 'Resultados exportados en {path}',
  'workspace.exportData': 'Exportar datos',
  'workspace.exportDataTitle': 'Exporta la tabla o los resultados actuales a CSV, JSON o SQL',
  'workspace.exportDataDialogTitle': 'Exportar datos',
  'workspace.exportOptionsTitle': 'Opciones de exportación',
  'workspace.exportOptionsHeading': 'Exportar datos en {format}',
  'workspace.exportOptionsFormat': 'Formato: {format}',
  'transfer.delimiterLabel': 'Delimitador',
  'transfer.delimiterComma': 'Coma (,)',
  'transfer.delimiterSemicolon': 'Punto y coma (;)',
  'transfer.delimiterTab': 'Tabulador',
  'transfer.headersLabel': 'Incluir cabeceras',
  'transfer.nullLabel': 'Representar NULL como',
  'transfer.nullEmpty': 'Vacío (distinguido de texto vacío)',
  'transfer.nullWord': 'NULL',
  'transfer.prettyLabel': 'Formatear JSON con sangría',
  'transfer.sqlTableLabel': 'Tabla de destino',
  'transfer.sqlSchemaLabel': 'Esquema (opcional)',
  'transfer.sqlDialectLabel': 'Dialecto SQL',
  'transfer.dialectPostgresql': 'PostgreSQL',
  'transfer.dialectMariadb': 'MariaDB / MySQL',
  'transfer.dialectSqlite': 'SQLite',
  'transfer.sqlTableRequired': 'Indica el nombre de la tabla.',


  'transfer.formatCsv': 'CSV',
  'transfer.formatJson': 'JSON',
  'transfer.formatSql': 'SQL (INSERT)',
  'transfer.formatSqlDump': 'Volcado SQL (estructura + datos)',
  'transfer.filter.csv': 'CSV',
  'transfer.filter.json': 'JSON',
  'transfer.filter.sql': 'SQL',
  'transfer.exportDialogTitle': 'Exportar tabla',
  'transfer.exportTarget': 'Exportar {name}',
  'transfer.formatLabel': 'Formato',
  'transfer.cancel': 'Cancelar',
  'transfer.exporting': 'Exportando…',
  'transfer.exportButton': 'Exportar',
  'transfer.exported': 'Datos exportados en {path}',
  'transfer.tableExported': 'Tabla exportada en {path} · {count} filas',
  'transfer.importDialogTitle': 'Importar CSV o JSON',
  'transfer.importTarget': 'Importar en {name}',
  'transfer.targetTableLabel': 'Tabla de destino',
  'transfer.noTables': 'La conexión no tiene tablas disponibles. Crea una tabla antes de importar.',
  'transfer.loadingFile': 'Leyendo archivo…',
  'transfer.changeFile': 'Cambiar archivo…',
  'transfer.chooseFile': 'Elegir archivo CSV o JSON…',
  'transfer.importFileFilter': 'CSV o JSON',
  'transfer.containsHeader': 'La primera fila contiene encabezados',
  'transfer.detectedDelimiter': 'Delimitador detectado: {delimiter}',
  'transfer.sourceSummary': '{rows} filas, {columns} columnas',
  'transfer.jsonColumns': '{count} columnas',
  'transfer.loadingColumns': 'Leyendo columnas…',
  'transfer.mappingTitle': 'Mapeo de columnas',
  'transfer.nullable': 'opcional',
  'transfer.required': 'obligatoria',
  'transfer.mappingLabel': 'Columna de origen para {column}',
  'transfer.unmapped': 'Sin asignar',
  'transfer.previewTitle': 'Vista previa de las primeras {count} filas',
  'transfer.previewEmpty': 'No hay filas para previsualizar.',
  'transfer.rowColumn': 'Fila',
  'transfer.rowsDetected': '{count} filas detectadas',
  'transfer.validationErrors': '{count} errores de validación',
  'transfer.errorsHeading': 'Errores de importación ({count})',
  'transfer.moreErrors': '… y {count} errores más en el resumen descargable',
  'transfer.downloadErrors': 'Descargar resumen de errores',
  'transfer.importing': 'Importando…',
  'transfer.importButton': 'Importar',
  'transfer.previewNull': 'NULL',
  'transfer.mappingRow': 'Mapeo',
  'transfer.rowLabel': 'Fila {row}',
  'transfer.errorsDialogTitle': 'Guardar resumen de errores',
  'transfer.errorsFilter': 'Resumen CSV',
  'transfer.errorsFileName': 'nautilus-errores-importacion.csv',
  'transfer.errorsDownloaded': 'Resumen de errores guardado en {path}',
  'transfer.imported': 'Importación terminada. Filas insertadas: {count}.',
  'transfer.emptyJson': 'El archivo JSON no contiene filas.',
  'transfer.emptyCsv': 'El archivo CSV está vacío.',
  'transfer.objectActions': 'Acciones de datos para {name}',
  'transfer.importNamed': 'Importar datos a {name}',
  'transfer.exportNamed': 'Exportar {name}',

  'tabs.aria': 'Pestañas',
  'tabs.title': '{title} en {profile}',
  'tabs.context': '{database} · {schema}',
  'tabs.contextTitle': 'Base: {database} · Esquema: {schema}',
  'tabs.close': 'Cerrar {title}',
  'tabs.rename': 'Renombrar {title}',
  'tabs.renameInput': 'Título de la pestaña',
  'tabs.closeDirtyTitle': 'Cerrar pestaña',
  'tabs.closeDirtyMessage': 'La pestaña «{title}» tiene cambios sin guardar. ¿Cerrar de todos modos?',
  'tabs.closeDirtyConfirm': 'Cerrar sin guardar',
  'tabs.new': 'Nueva pestaña',

  'grid.aria': 'Resultados de la consulta',
  'grid.null': 'NULL',
  'grid.copied': 'Celda copiada al portapapeles.',
  'grid.copyFailed': 'No se pudo copiar la celda.',
  'grid.jsonPanel': 'Contenido JSON de {column}',
  'grid.jsonPanelTitle': 'JSON · {column}',
  'grid.closeJson': 'Cerrar JSON',
  'grid.editToolbar': 'Edición de filas',
  'grid.editingTarget': 'Editar {table} · clave primaria: {pk}',
  'grid.editRow': 'Editar fila',
  'grid.insertRow': 'Insertar fila',
  'grid.deleteRow': 'Eliminar fila',
  'grid.saveRow': 'Guardar',
  'grid.cancelEdit': 'Cancelar',
  'grid.saving': 'Guardando…',
  'grid.deleting': 'Eliminando…',
  'grid.editCell': 'Editar {column}',
  'grid.nullToggle': 'NULL en {column}',
  'grid.keyMissing': 'No se puede identificar la fila por su clave primaria.',
  'grid.deleteTitle': 'Eliminar fila',
  'grid.deleteConfirm': '¿Eliminar la fila {keys} de la tabla {table}?',
  'grid.updated': 'Fila actualizada. Filas afectadas: {count}.',
  'grid.inserted': 'Fila insertada. Filas afectadas: {count}.',
  'grid.deleted': 'Fila eliminada. Filas afectadas: {count}.',
  'grid.readOnlyProfile': 'Solo lectura: el perfil está configurado como solo lectura.',
  'grid.readOnlyView': 'Solo lectura: las vistas no se pueden editar.',
  'grid.readOnlyNoPk': 'Solo lectura: la tabla no tiene clave primaria.',
  'grid.readOnlyMulti':
    'Solo lectura: los resultados de un script de varias sentencias no se pueden editar.',
  'grid.readOnlyQuery':
    'Solo lectura: solo se pueden editar resultados de una tabla con clave primaria (SELECT * FROM tabla).',
  'grid.close': 'Cerrar',
  'grid.tools': 'Herramientas de resultados',
  'grid.filterPlaceholder': 'Filtrar filas de esta página',
  'grid.filterAria': 'Filtrar filas de la página actual',
  'grid.filterCount': '{shown} de {total} filas',
  'grid.copyFormat': 'Formato de copia',
  'grid.copyTsv': 'TSV (tabuladores)',
  'grid.copyCsv': 'CSV (coma)',
  'grid.copyCell': 'Copiar celda',
  'grid.copyCellTitle': 'Copia el valor completo de la celda activa',
  'grid.copyRow': 'Copiar fila',
  'grid.copyRowTitle': 'Copia la fila activa con cabeceras en el formato elegido',
  'grid.copyTable': 'Copiar tabla',
  'grid.copyTableTitle': 'Copia las filas mostradas con cabeceras en el formato elegido',
  'grid.rowCopied': 'Fila copiada al portapapeles.',
  'grid.tableCopied': '{count} filas copiadas al portapapeles.',
  'grid.detail': 'Detalle de celda',
  'grid.detailTitleHint': 'Abre el valor completo de la celda activa',
  'grid.detailTitle': 'Detalle de celda · {column}',
  'grid.detailMeta': 'Fila {row} · {type}',
  'grid.detailValue': 'Valor completo',
  'grid.detailFormattedJson': 'JSON formateado',
  'grid.detailRawValue': 'Valor original',
  'grid.detailBinary': 'Valor binario · {length} bytes',
  'grid.detailHex': 'Hexadecimal',
  'grid.copyValue': 'Copiar valor',
  'grid.noMatches': 'No hay filas que coincidan con el filtro.',
  'grid.sortBy': 'Ordenar por {column}',
  'grid.sortHint': 'Ordenar por {column} (clic para cambiar dirección)',
  'grid.resizeColumn': 'Redimensionar columna {column}',
  'grid.resizeColumnHint': 'Arrastra para redimensionar; flechas o Inicio para restablecer',
  'grid.documentsTarget': 'Colección {collection}',
  'grid.insertDocument': 'Insertar documento',
  'grid.editDocument': 'Editar documento',
  'grid.deleteDocument': 'Eliminar documento',
  'grid.documentJson': 'Documento JSON',
  'grid.documentIdMissing': 'El documento no tiene un _id utilizable para editarlo.',
  'grid.documentJsonInvalid': 'El documento no es un JSON válido.',
  'grid.documentObjectRequired': 'El documento debe ser un objeto JSON.',
  'grid.saveDocument': 'Guardar documento',
  'grid.documentUpdated': 'Documento actualizado. Filas afectadas: {count}.',
  'grid.documentInserted': 'Documento insertado. Filas afectadas: {count}.',
  'grid.documentDeleted': 'Documento eliminado. Filas afectadas: {count}.',
  'grid.deleteDocumentTitle': 'Eliminar documento',
  'grid.deleteDocumentConfirm': '¿Eliminar el documento {keys} de {collection}?',
  'grid.redisValueLabel': 'Valor',
  'grid.redisValueTitle': 'Editar valor de {key}',
  'grid.editValue': 'Editar valor',
  'grid.deleteKey': 'Eliminar clave',
  'grid.deleteKeyTitle': 'Eliminar clave',
  'grid.deleteKeyConfirm': '¿Eliminar la clave {key} de Redis?',
  'grid.redisHashTitle': 'Campos de {key}',
  'grid.editHash': 'Editar campos',
  'grid.redisFieldValue': 'Valor de {field}',
  'grid.saveField': 'Guardar campo',
  'grid.deleteField': 'Eliminar campo',
  'grid.deleteFieldTitle': 'Eliminar campo',
  'grid.deleteFieldConfirm': '¿Eliminar el campo {field}?',
  'grid.redisEmptyHash': 'El hash no tiene campos.',
  'grid.redisNewField': 'Nuevo campo',
  'grid.redisNewValue': 'Nuevo valor',
  'grid.addField': 'Añadir campo',
  'grid.redisFieldRequired': 'Indica el nombre del campo.',
  'grid.redisSaved': 'Clave actualizada. Filas afectadas: {count}.',
  'grid.redisRemoved': 'Elemento eliminado. Filas afectadas: {count}.',
  'grid.redisReadOnlyType': 'Solo lectura: el tipo de clave {kind} no se puede editar.',

  'redis.database': 'Base de datos',
  'redis.databaseOption': 'db {db}',
  'redis.databaseChanged': 'Base de datos cambiada a db {db}.',
  'redis.blockedCommand': '{command} no está permitido en el editor.',
  'redis.confirmTitle': 'Confirmar comando de escritura',
  'redis.confirmDetected': 'El comando {command} puede modificar o eliminar datos en Redis.',
  'redis.helpTitle': 'Ayuda de comandos Redis',
  'redis.helpCommands': 'GET, HGETALL, LRANGE, ZRANGE, XRANGE…',
  'redis.helpHint': 'Haz clic en un ejemplo para insertarlo en el editor.',
  'redis.stringValue': 'Valor',
  'redis.hashField': 'Campo',
  'redis.hashValue': 'Valor',
  'redis.listIndex': 'Índice',
  'redis.listValue': 'Valor',
  'redis.setMember': 'Miembro',
  'redis.zsetMember': 'Miembro',
  'redis.zsetScore': 'Puntuación',
  'redis.streamId': 'ID de entrada',
  'redis.streamFields': 'Campos',
  'redis.streamEmpty': 'Sin campos',
  'redis.empty': 'La clave no existe o no tiene valor.',
  'redis.valueCaption': 'Contenido de {key}',
  'redis.cmd.get': 'Lee el valor de una clave string.',
  'redis.cmd.set': 'Guarda un valor string.',
  'redis.cmd.hgetall': 'Devuelve todos los campos de un hash.',
  'redis.cmd.hset': 'Crea o actualiza un campo del hash.',
  'redis.cmd.lrange': 'Devuelve un rango de la lista.',
  'redis.cmd.lpush': 'Añade un elemento al inicio de la lista.',
  'redis.cmd.smembers': 'Lista los miembros del conjunto.',
  'redis.cmd.sadd': 'Añade miembros al conjunto.',
  'redis.cmd.zrange': 'Devuelve un rango del conjunto ordenado.',
  'redis.cmd.zadd': 'Añade o actualiza un miembro con su puntuación.',
  'redis.cmd.xrange': 'Devuelve un rango de entradas del stream.',
  'redis.cmd.xadd': 'Añade una entrada al stream.',
  'redis.cmd.del': 'Elimina una o más claves.',
  'redis.cmd.incr': 'Incrementa un contador entero.',
  'redis.cmd.expire': 'Asigna un tiempo de vida en segundos.',
  'redis.cmd.type': 'Muestra el tipo de la clave.',
  'redis.cmd.scan': 'Recorre claves con cursor y patrón.',

  'mongo.helpTitle': 'Ayuda de MongoDB',
  'mongo.helpCommands': 'find, aggregate, countDocuments, distinct, insertOne, updateMany, deleteMany',
  'mongo.helpHint': 'Haz clic en una operación para insertar su plantilla JSON en el editor. "operation" es opcional: si falta, se usa find.',
  'mongo.cmd.find': 'Filtra documentos con filter, sort y projection opcionales.',
  'mongo.cmd.aggregate': 'Ejecuta un pipeline de agregación; se pagina con $skip y $limit.',
  'mongo.cmd.countDocuments': 'Cuenta los documentos que cumplen el filtro.',
  'mongo.cmd.distinct': 'Lista los valores distintos de un campo.',
  'mongo.cmd.insertOne': 'Inserta un documento en la colección.',
  'mongo.cmd.updateMany': 'Actualiza con operadores ($set, $inc…) los documentos que cumplen el filtro.',
  'mongo.cmd.deleteMany': 'Elimina los documentos que cumplen el filtro.'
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
  'app.shortcuts': 'Shortcuts',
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
  'toast.connectionDuplicated': 'Connection duplicated as “{name}”.',
  'toast.profilesExported': 'Profiles exported to {path}.',
  'toast.profilesImported': 'Profiles imported: {added} added, {replaced} replaced, {renamed} renamed, {skipped} skipped.',
  'toast.reconnecting': 'Connection lost. Reconnecting to “{name}”…',
  'toast.reconnected': 'Connection restored to “{name}”.',
  'toast.reconnectFailed': 'Could not reconnect to “{name}”.',
  'toast.sshHostTrusted': 'SSH host recorded in known_hosts.',
  'toast.copy': 'Copy message',
  'toast.copied': 'Message copied',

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
  'settings.editor': 'Editor',
  'settings.queries': 'Queries',
  'settings.history': 'History',
  'settings.security': 'Security',
  'settings.results': 'Results',
  'settings.fontSize': 'Font size',
  'settings.fontSizeOption': '{size} px',
  'settings.queryTimeout': 'Query timeout (seconds)',
  'settings.queryTimeoutHint': 'Between 5 and 600 seconds; applies to subsequent queries.',
  'settings.historyEnabled': 'Save query history',
  'settings.historyLimit': 'Maximum history entries',
  'settings.historyLimitOption': '{count}',
  'settings.historyRetention': 'History expiration',
  'settings.historyRetentionOption': '{days} days',
  'settings.historyRetentionNever': 'No expiration',
  'settings.historyHint': 'New queries are stored per connection up to the selected limit and expiration. Disabling history deletes stored entries; queries with passwords, tokens, or connection strings are not saved.',
  'settings.historyPrivacy': 'Privacy: history is stored unencrypted in this device’s local storage. You can export or delete it from the History panel.',
  'settings.editorLineNumbers': 'Show line numbers',
  'settings.editorWordWrap': 'Wrap long lines',
  'settings.editorTabSize': 'Tab size',
  'settings.editorTabSizeOption': '{size} spaces',
  'settings.confirmDestructive': 'Confirm destructive statements',
  'settings.confirmDestructiveHint': 'Ask for confirmation before running DROP, TRUNCATE, or DELETE/UPDATE without WHERE in SQL, or write commands in Redis, from the editor.',
  'settings.export': 'Export settings',
  'settings.exporting': 'Exporting…',
  'settings.exportDialogTitle': 'Export settings',
  'settings.exportFileName': 'nautilus-settings.json',
  'settings.exportFilter': 'JSON settings',
  'settings.exported': 'Settings exported to {path}',
  'settings.reset': 'Reset settings',
  'settings.resetDone': 'Settings restored to their default values.',
  'settings.pageSize': 'Page size',
  'settings.pageSizeOption': '{size}',
  'settings.pageSizeHint': 'Applies to subsequent queries; open tabs keep their size while paging.',
  'settings.close': 'Close',

  'confirm.title': 'Confirm destructive statement',
  'confirm.detected': 'A {kind} statement was detected that may modify or delete data.',
  'confirm.detail.drop': 'DROP permanently removes objects and their data.',
  'confirm.detail.truncate': 'TRUNCATE empties an entire table.',
  'confirm.detail.delete': 'DELETE without WHERE may remove every row in the table.',
  'confirm.detail.update': 'UPDATE without WHERE may modify every row in the table.',
  'confirm.queryLabel': 'Query:',
  'confirm.cancel': 'Cancel',
  'confirm.execute': 'Confirm',
  'confirm.hint': 'You can disable this confirmation in Settings → Security.',

  'help.title': 'Help',
  'help.close': 'Close',
  'help.shortcutsTitle': 'Keyboard shortcuts',
  'help.allShortcuts': 'View all keyboard shortcuts',
  'help.enginesTitle': 'Syntax by engine',
  'help.troubleshootingTitle': 'Troubleshooting',

  'about.title': 'About NautilusDB',
  'about.version': 'Version',
  'about.os': 'System',
  'about.license': 'License',
  'about.repository': 'Repository',
  'about.configPath': 'Configuration folder',
  'about.configPathUnavailable': 'Not available in the browser preview',
  'about.copyConfigPath': 'Copy configuration path',
  'about.configPathCopied': 'Path copied',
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
  'sidebar.importTitle': 'Import .sql, SQLite, CSV, or JSON',
  'sidebar.importAria': 'Import file',
  'sidebar.exportProfiles': 'Export profiles',
  'sidebar.exportProfilesTitle': 'Export profiles to JSON without passwords or secrets',
  'sidebar.exportProfilesDialogTitle': 'Export profiles',
  'sidebar.exportProfilesFileName': 'nautilus-profiles.json',
  'sidebar.exportProfilesFilter': 'JSON profiles',
  'sidebar.importProfiles': 'Import profiles',
  'sidebar.importProfilesTitle': 'Import profiles from an exported JSON file',
  'sidebar.importProfilesFilter': 'JSON profiles',
  'sidebar.actionsNamed': 'Actions for {name}',
  'sidebar.menuAria': 'Actions menu for {name}',
  'sidebar.duplicate': 'Duplicate',
  'sidebar.duplicateNamed': 'Duplicate {name}',
  'sidebar.groupAria': 'Group {group}',
  'sidebar.readOnlyBadge': 'Read-only',
  'sidebar.status.disconnected': 'Disconnected',
  'sidebar.status.connecting': 'Connecting…',
  'sidebar.status.connected': 'Connected',
  'sidebar.status.reconnecting': 'Reconnecting…',
  'sidebar.status.error': 'Connection error',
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
  'sidebar.database': 'Database',
  'sidebar.databaseChanged': 'Database switched to {database}.',
  'sidebar.refresh': 'Refresh',
  'sidebar.disconnect': 'Disconnect',
  'sidebar.edit': 'Edit',
  'sidebar.delete': 'Delete',
  'sidebar.deleteConfirm': 'Delete?',
  'sidebar.viewSuffix': ' (view)',
  'sidebar.noMatch': 'Nothing matches the filter.',
  'sidebar.noObjects': 'No tables or views.',
  'sidebar.loadMore': 'Load more keys',
  'sidebar.loadingKeys': 'Loading keys…',
  'sidebar.redisLoaded': '{count} keys loaded',
  'sidebar.noKeys': 'No keys.',
  'sidebar.empty': 'No connections yet.',
  'sidebar.openSqlFirst': 'Open a SQL connection first to import the file.',
  'sidebar.importFilterName': 'SQL, SQLite, CSV, or JSON',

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
  'connection.keyPath': 'Private key path',
  'connection.keyPassphrase': 'Key passphrase',
  'connection.sshPassword': 'SSH password',
  'connection.sshAuth': 'SSH authentication',
  'connection.sshAuthPassword': 'Password',
  'connection.sshAuthKey': 'Private key',
  'connection.sshAuthAgent': 'SSH agent',
  'connection.sshAgentHint': 'Uses the system SSH agent (SSH_AUTH_SOCK on macOS/Linux or the OpenSSH agent on Windows). Load the key with ssh-add before connecting.',
  'connection.sshHint': 'The host above is resolved from the SSH server. The server fingerprint is checked against ~/.ssh/known_hosts and only added after you confirm it.',
  'connection.sshTrustTitle': 'Unknown SSH server fingerprint',
  'connection.sshTrustBody': 'The server {host}:{port} is not in ~/.ssh/known_hosts. Compare the SHA256 fingerprint with the server administrator before trusting it.',
  'connection.sshTrustFingerprint': 'SHA256 fingerprint',
  'connection.sshTrustAlgorithm': 'Algorithm',
  'connection.sshTrustHint': 'If you trust it, the key will be added to ~/.ssh/known_hosts.',
  'connection.sshTrustConfirm': 'Trust and test',
  'sshTrust.title': 'Trust SSH server',
  'sshTrust.body': 'The SSH server {host}:{port} for “{name}” is not in ~/.ssh/known_hosts. Compare the SHA256 fingerprint with the server administrator before trusting it.',
  'sshTrust.host': 'Server',
  'sshTrust.fingerprint': 'SHA256 fingerprint',
  'sshTrust.algorithm': 'Algorithm',
  'sshTrust.hint': 'If you trust it, the key will be added to ~/.ssh/known_hosts and the connection will be retried.',
  'sshTrust.confirm': 'Trust and connect',
  'sshTrust.cancel': 'Cancel',
  'sshTrust.busy': 'Connecting…',
  'connection.readOnly': 'Read-only (disable data editing)',
  'connection.group': 'Group or folder',
  'connection.groupPlaceholder': 'No group',
  'connection.color': 'Color',
  'connection.colorNone': 'No color',
  'connection.color.red': 'Red',
  'connection.color.amber': 'Amber',
  'connection.color.green': 'Green',
  'connection.color.blue': 'Blue',
  'connection.color.purple': 'Purple',
  'connection.color.slate': 'Slate',
  'connection.order': 'Order',
  'connection.testing': 'Connecting…',
  'connection.testOk': 'Connection successful.',
  'connection.test': 'Test',
  'connection.cancel': 'Cancel',
  'connection.save': 'Save',
  'connection.sqliteFilter': 'SQLite',
  'connection.pick': 'Browse…',
  'connection.tlsSection': 'TLS / mTLS',
  'connection.tlsHint': 'The CA validates the server certificate; the client certificate and key enable mTLS. Paths support ~.',
  'connection.tlsCa': 'Custom CA (optional)',
  'connection.tlsCert': 'Client certificate (optional)',
  'connection.tlsKey': 'Client private key (optional)',
  'connection.tlsPathPlaceholder': 'File path…',
  'connection.tlsFilter': 'Certificates and keys',
  'connection.tlsPick.ca': 'Browse… CA file',
  'connection.tlsPick.cert': 'Browse… client certificate',
  'connection.tlsPick.key': 'Browse… private key',
  'connection.tlsPairError': 'Select the client certificate and client private key together.',
  'connection.tlsKeyPassphrase': 'Client key passphrase',
  'connection.tlsKeyPassphraseHint': 'Stored in the system keychain; leave empty to keep the saved one.',
  'connection.tlsVerifyHostname': 'Verify certificate host',
  'connection.tlsVerifyHint': 'Only applies with “Verify certificate”; clear it if the certificate does not match the configured host.',
  'connection.tlsMongoHostHint': 'MongoDB does not allow disabling hostname verification alone.',

  'ssl.disable': 'No SSL',
  'ssl.prefer': 'Prefer SSL',
  'ssl.require': 'Require SSL',
  'ssl.verifyFull': 'Verify certificate',

  'engine.postgresql': 'PostgreSQL',
  'engine.mariadb': 'MariaDB / MySQL',
  'engine.mongodb': 'MongoDB',
  'engine.sqlite': 'SQLite',
  'engine.redis': 'Redis',

  'workspace.readOnlyBadge': 'Read-only',
  'workspace.readOnlyTitle': 'The profile is in read-only mode: writes are rejected.',
  'profileImport.title': 'Import profiles',
  'profileImport.summary': 'Profiles: {count} · Conflicts: {conflicts}.',
  'profileImport.exportedAt': 'Exported: {date}',
  'profileImport.noDate': 'No export date',
  'profileImport.format': 'Format: {format} v{version}',
  'profileImport.conflictId': 'ID conflict with “{name}”',
  'profileImport.conflictName': 'Name conflict with “{name}”',
  'profileImport.noConflict': 'No conflict',
  'profileImport.listAria': 'Profiles to import',
  'profileImport.strategy': 'Conflict strategy',
  'profileImport.strategy.skip': 'Skip existing',
  'profileImport.strategy.replace': 'Replace existing',
  'profileImport.strategy.rename': 'Rename new',
  'profileImport.hint': 'Profile files do not include passwords, keys, or other secrets.',
  'profileImport.confirm': 'Import',
  'profileImport.busy': 'Importing…',
  'profileImport.cancel': 'Cancel',
  'profileImport.readOnly': 'Read-only',
  'profileImport.empty': 'The export contains no profiles.',
  'workspace.run': 'Run',
  'workspace.format': 'Format',
  'workspace.formatTitle': 'Format SQL (Ctrl/Cmd + Shift + F)',
  'workspace.comment': 'Comment',
  'workspace.commentTitle': 'Comment or uncomment lines (Ctrl/Cmd + /)',
  'workspace.history': 'History',
  'workspace.page': 'Page {page}',
  'workspace.previous': 'Previous',
  'workspace.next': 'Next',
  'workspace.noHistory': 'No queries in this connection yet.',
  'workspace.noHistoryMatch': 'No queries match the filters.',
  'workspace.historySearchPlaceholder': 'Search history',
  'workspace.historySearchAria': 'Search queries in history',
  'workspace.historyRange': 'Date range',
  'workspace.historyRange.all': 'All',
  'workspace.historyRange.day': 'Last 24 hours',
  'workspace.historyRange.week': 'Last 7 days',
  'workspace.historyRange.month': 'Last 30 days',
  'workspace.historyFavoritesOnly': 'Favorites only',
  'workspace.historyFavorite': 'Mark as favorite: {query}',
  'workspace.historyUnfavorite': 'Remove from favorites: {query}',
  'workspace.historyRerun': 'Run again',
  'workspace.historyRerunQuery': 'Run again {query}',
  'workspace.clearHistory': 'Clear history',
  'workspace.clearAllHistory': 'Delete all history',
  'workspace.exportHistory': 'Export history',
  'workspace.exportHistoryDialogTitle': 'Export history',
  'workspace.exportHistoryFileName': 'nautilus-history.json',
  'workspace.exportHistoryFilter': 'History JSON',
  'workspace.historyExported': 'History exported to {path}',
  'workspace.historyCleared': 'History deleted.',
  'workspace.historyPrivacy': 'History is stored unencrypted on this device; queries containing passwords, tokens, or connection strings are not saved.',
  'workspace.running': 'Running…',
  'workspace.noRows': 'No rows. Rows affected: {affected}.',
  'workspace.noResults': 'No results.',
  'workspace.editorAria': 'Query editor for {title}',
  'editor.statementStatus': 'Statement {index} of {total}',
  'editor.selectionStatus': 'Selection',
  'editor.noStatement': 'No statement to run',
  'editor.context': 'Database: {database} · Schema: {schema}',
  'editor.moreProblems': '+{count} more',
  'editor.problemAt': 'Line {line}, column {column}: {message}',
  'editor.kindFunction': 'function',
  'editor.kindKeyword': 'keyword',
  'editor.kindTable': 'table',
  'editor.kindView': 'view',
  'editor.unterminatedString': 'Unterminated string.',
  'editor.unterminatedIdentifier': 'Unterminated quoted identifier.',
  'editor.unterminatedComment': 'Unterminated comment.',
  'editor.unterminatedDollar': 'Unterminated dollar-quoted string.',
  'editor.unclosedParen': 'Unclosed parenthesis.',
  'editor.unmatchedParen': 'Unmatched closing parenthesis.',
  'editor.syntaxError': 'Syntax error.',
  'workspace.splitterAria': 'Resize editor and results',
  'workspace.resultsAria': 'Results',
  'workspace.resultsTabsAria': 'Script results',
  'workspace.resultTab': 'Result {index}',
  'workspace.limitNotice': 'Showing the first {limit} results. Use Next to see more or change the page size in Settings.',
  'workspace.export': 'Export JSON',
  'workspace.exporting': 'Exporting…',
  'workspace.exportDialogTitle': 'Export results',
  'workspace.exportFileName': 'nautilus-results.json',
  'workspace.exportFilter': 'JSON results',
  'workspace.exportTitle': 'Export columns, types, and exact values from the current page',
  'workspace.exported': 'Results exported to {path}',
  'workspace.exportData': 'Export data',
  'workspace.exportDataTitle': 'Export the current table or results to CSV, JSON, or SQL',
  'workspace.exportDataDialogTitle': 'Export data',
  'workspace.exportOptionsTitle': 'Export options',
  'workspace.exportOptionsHeading': 'Export data as {format}',
  'workspace.exportOptionsFormat': 'Format: {format}',
  'transfer.delimiterLabel': 'Delimiter',
  'transfer.delimiterComma': 'Comma (,)',
  'transfer.delimiterSemicolon': 'Semicolon (;)',
  'transfer.delimiterTab': 'Tab',
  'transfer.headersLabel': 'Include headers',
  'transfer.nullLabel': 'Represent NULL as',
  'transfer.nullEmpty': 'Empty (distinct from empty string)',
  'transfer.nullWord': 'NULL',
  'transfer.prettyLabel': 'Format JSON with indentation',
  'transfer.sqlTableLabel': 'Target table',
  'transfer.sqlSchemaLabel': 'Schema (optional)',
  'transfer.sqlDialectLabel': 'SQL dialect',
  'transfer.dialectPostgresql': 'PostgreSQL',
  'transfer.dialectMariadb': 'MariaDB / MySQL',
  'transfer.dialectSqlite': 'SQLite',
  'transfer.sqlTableRequired': 'Enter a table name.',


  'transfer.formatCsv': 'CSV',
  'transfer.formatJson': 'JSON',
  'transfer.formatSql': 'SQL (INSERT)',
  'transfer.formatSqlDump': 'SQL dump (structure + data)',
  'transfer.filter.csv': 'CSV',
  'transfer.filter.json': 'JSON',
  'transfer.filter.sql': 'SQL',
  'transfer.exportDialogTitle': 'Export table',
  'transfer.exportTarget': 'Export {name}',
  'transfer.formatLabel': 'Format',
  'transfer.cancel': 'Cancel',
  'transfer.exporting': 'Exporting…',
  'transfer.exportButton': 'Export',
  'transfer.exported': 'Data exported to {path}',
  'transfer.tableExported': 'Table exported to {path} · {count} rows',
  'transfer.importDialogTitle': 'Import CSV or JSON',
  'transfer.importTarget': 'Import into {name}',
  'transfer.targetTableLabel': 'Target table',
  'transfer.noTables': 'This connection has no available tables. Create a table before importing.',
  'transfer.loadingFile': 'Reading file…',
  'transfer.changeFile': 'Change file…',
  'transfer.chooseFile': 'Choose CSV or JSON file…',
  'transfer.importFileFilter': 'CSV or JSON',
  'transfer.containsHeader': 'The first row contains headers',
  'transfer.detectedDelimiter': 'Detected delimiter: {delimiter}',
  'transfer.sourceSummary': '{rows} rows, {columns} columns',
  'transfer.jsonColumns': '{count} columns',
  'transfer.loadingColumns': 'Reading columns…',
  'transfer.mappingTitle': 'Column mapping',
  'transfer.nullable': 'optional',
  'transfer.required': 'required',
  'transfer.mappingLabel': 'Source column for {column}',
  'transfer.unmapped': 'Unassigned',
  'transfer.previewTitle': 'Preview of the first {count} rows',
  'transfer.previewEmpty': 'No rows to preview.',
  'transfer.rowColumn': 'Row',
  'transfer.rowsDetected': '{count} rows detected',
  'transfer.validationErrors': '{count} validation errors',
  'transfer.errorsHeading': 'Import errors ({count})',
  'transfer.moreErrors': '… and {count} more errors in the downloadable summary',
  'transfer.downloadErrors': 'Download error summary',
  'transfer.importing': 'Importing…',
  'transfer.importButton': 'Import',
  'transfer.previewNull': 'NULL',
  'transfer.mappingRow': 'Mapping',
  'transfer.rowLabel': 'Row {row}',
  'transfer.errorsDialogTitle': 'Save error summary',
  'transfer.errorsFilter': 'CSV summary',
  'transfer.errorsFileName': 'nautilus-import-errors.csv',
  'transfer.errorsDownloaded': 'Error summary saved to {path}',
  'transfer.imported': 'Import finished. Rows inserted: {count}.',
  'transfer.emptyJson': 'The JSON file contains no rows.',
  'transfer.emptyCsv': 'The CSV file is empty.',
  'transfer.objectActions': 'Data actions for {name}',
  'transfer.importNamed': 'Import data into {name}',
  'transfer.exportNamed': 'Export {name}',

  'tabs.aria': 'Tabs',
  'tabs.title': '{title} on {profile}',
  'tabs.context': '{database} · {schema}',
  'tabs.contextTitle': 'Database: {database} · Schema: {schema}',
  'tabs.close': 'Close {title}',
  'tabs.rename': 'Rename {title}',
  'tabs.renameInput': 'Tab title',
  'tabs.closeDirtyTitle': 'Close tab',
  'tabs.closeDirtyMessage': 'The tab “{title}” has unsaved changes. Close anyway?',
  'tabs.closeDirtyConfirm': 'Close without saving',
  'tabs.new': 'New tab',

  'grid.aria': 'Query results',
  'grid.null': 'NULL',
  'grid.copied': 'Cell copied to clipboard.',
  'grid.copyFailed': 'Could not copy the cell.',
  'grid.jsonPanel': 'JSON content of {column}',
  'grid.jsonPanelTitle': 'JSON · {column}',
  'grid.closeJson': 'Close JSON',
  'grid.editToolbar': 'Row editing',
  'grid.editingTarget': 'Edit {table} · primary key: {pk}',
  'grid.editRow': 'Edit row',
  'grid.insertRow': 'Insert row',
  'grid.deleteRow': 'Delete row',
  'grid.saveRow': 'Save',
  'grid.cancelEdit': 'Cancel',
  'grid.saving': 'Saving…',
  'grid.deleting': 'Deleting…',
  'grid.editCell': 'Edit {column}',
  'grid.nullToggle': 'NULL in {column}',
  'grid.keyMissing': 'The row cannot be identified by its primary key.',
  'grid.deleteTitle': 'Delete row',
  'grid.deleteConfirm': 'Delete row {keys} from table {table}?',
  'grid.updated': 'Row updated. Rows affected: {count}.',
  'grid.inserted': 'Row inserted. Rows affected: {count}.',
  'grid.deleted': 'Row deleted. Rows affected: {count}.',
  'grid.readOnlyProfile': 'Read-only: the profile is configured as read-only.',
  'grid.readOnlyView': 'Read-only: views cannot be edited.',
  'grid.readOnlyNoPk': 'Read-only: the table has no primary key.',
  'grid.readOnlyMulti':
    'Read-only: results of a multi-statement script cannot be edited.',
  'grid.readOnlyQuery':
    'Read-only: only results from a table with a primary key (SELECT * FROM table) can be edited.',
  'grid.close': 'Close',
  'grid.tools': 'Result tools',
  'grid.filterPlaceholder': 'Filter rows on this page',
  'grid.filterAria': 'Filter rows on the current page',
  'grid.filterCount': '{shown} of {total} rows',
  'grid.copyFormat': 'Copy format',
  'grid.copyTsv': 'TSV (tabs)',
  'grid.copyCsv': 'CSV (comma)',
  'grid.copyCell': 'Copy cell',
  'grid.copyCellTitle': 'Copy the full value of the active cell',
  'grid.copyRow': 'Copy row',
  'grid.copyRowTitle': 'Copy the active row with headers in the selected format',
  'grid.copyTable': 'Copy table',
  'grid.copyTableTitle': 'Copy the displayed rows with headers in the selected format',
  'grid.rowCopied': 'Row copied to clipboard.',
  'grid.tableCopied': '{count} rows copied to clipboard.',
  'grid.detail': 'Cell detail',
  'grid.detailTitleHint': 'Open the full value of the active cell',
  'grid.detailTitle': 'Cell detail · {column}',
  'grid.detailMeta': 'Row {row} · {type}',
  'grid.detailValue': 'Full value',
  'grid.detailFormattedJson': 'Formatted JSON',
  'grid.detailRawValue': 'Original value',
  'grid.detailBinary': 'Binary value · {length} bytes',
  'grid.detailHex': 'Hexadecimal',
  'grid.copyValue': 'Copy value',
  'grid.noMatches': 'No rows match the filter.',
  'grid.sortBy': 'Sort by {column}',
  'grid.sortHint': 'Sort by {column} (click to change direction)',
  'grid.resizeColumn': 'Resize column {column}',
  'grid.resizeColumnHint': 'Drag to resize; arrows or Home to reset',
  'grid.documentsTarget': 'Collection {collection}',
  'grid.insertDocument': 'Insert document',
  'grid.editDocument': 'Edit document',
  'grid.deleteDocument': 'Delete document',
  'grid.documentJson': 'JSON document',
  'grid.documentIdMissing': 'The document has no usable _id for editing.',
  'grid.documentJsonInvalid': 'The document is not valid JSON.',
  'grid.documentObjectRequired': 'The document must be a JSON object.',
  'grid.saveDocument': 'Save document',
  'grid.documentUpdated': 'Document updated. Rows affected: {count}.',
  'grid.documentInserted': 'Document inserted. Rows affected: {count}.',
  'grid.documentDeleted': 'Document deleted. Rows affected: {count}.',
  'grid.deleteDocumentTitle': 'Delete document',
  'grid.deleteDocumentConfirm': 'Delete document {keys} from {collection}?',
  'grid.redisValueLabel': 'Value',
  'grid.redisValueTitle': 'Edit value of {key}',
  'grid.editValue': 'Edit value',
  'grid.deleteKey': 'Delete key',
  'grid.deleteKeyTitle': 'Delete key',
  'grid.deleteKeyConfirm': 'Delete Redis key {key}?',
  'grid.redisHashTitle': 'Fields of {key}',
  'grid.editHash': 'Edit fields',
  'grid.redisFieldValue': 'Value of {field}',
  'grid.saveField': 'Save field',
  'grid.deleteField': 'Delete field',
  'grid.deleteFieldTitle': 'Delete field',
  'grid.deleteFieldConfirm': 'Delete field {field}?',
  'grid.redisEmptyHash': 'The hash has no fields.',
  'grid.redisNewField': 'New field',
  'grid.redisNewValue': 'New value',
  'grid.addField': 'Add field',
  'grid.redisFieldRequired': 'Enter the field name.',
  'grid.redisSaved': 'Key updated. Rows affected: {count}.',
  'grid.redisRemoved': 'Item deleted. Rows affected: {count}.',
  'grid.redisReadOnlyType': 'Read-only: key type {kind} cannot be edited.',

  'redis.database': 'Database',
  'redis.databaseOption': 'db {db}',
  'redis.databaseChanged': 'Database switched to db {db}.',
  'redis.blockedCommand': '{command} is not allowed in the editor.',
  'redis.confirmTitle': 'Confirm write command',
  'redis.confirmDetected': 'The {command} command can modify or delete data in Redis.',
  'redis.helpTitle': 'Redis command help',
  'redis.helpCommands': 'GET, HGETALL, LRANGE, ZRANGE, XRANGE…',
  'redis.helpHint': 'Click an example to insert it into the editor.',
  'redis.stringValue': 'Value',
  'redis.hashField': 'Field',
  'redis.hashValue': 'Value',
  'redis.listIndex': 'Index',
  'redis.listValue': 'Value',
  'redis.setMember': 'Member',
  'redis.zsetMember': 'Member',
  'redis.zsetScore': 'Score',
  'redis.streamId': 'Entry ID',
  'redis.streamFields': 'Fields',
  'redis.streamEmpty': 'No fields',
  'redis.empty': 'The key does not exist or has no value.',
  'redis.valueCaption': 'Contents of {key}',
  'redis.cmd.get': 'Read the value of a string key.',
  'redis.cmd.set': 'Store a string value.',
  'redis.cmd.hgetall': 'Return all fields of a hash.',
  'redis.cmd.hset': 'Create or update a hash field.',
  'redis.cmd.lrange': 'Return a range of the list.',
  'redis.cmd.lpush': 'Prepend an element to the list.',
  'redis.cmd.smembers': 'List the members of the set.',
  'redis.cmd.sadd': 'Add members to the set.',
  'redis.cmd.zrange': 'Return a range of the sorted set.',
  'redis.cmd.zadd': 'Add or update a member with its score.',
  'redis.cmd.xrange': 'Return a range of stream entries.',
  'redis.cmd.xadd': 'Append an entry to the stream.',
  'redis.cmd.del': 'Delete one or more keys.',
  'redis.cmd.incr': 'Increment an integer counter.',
  'redis.cmd.expire': 'Set a time to live in seconds.',
  'redis.cmd.type': 'Show the key type.',
  'redis.cmd.scan': 'Iterate keys with a cursor and pattern.',

  'mongo.helpTitle': 'MongoDB help',
  'mongo.helpCommands': 'find, aggregate, countDocuments, distinct, insertOne, updateMany, deleteMany',
  'mongo.helpHint': 'Click an operation to insert its JSON template into the editor. "operation" is optional: find is used when omitted.',
  'mongo.cmd.find': 'Filter documents with optional filter, sort, and projection.',
  'mongo.cmd.aggregate': 'Run an aggregation pipeline; paginated with $skip and $limit.',
  'mongo.cmd.countDocuments': 'Count the documents matching the filter.',
  'mongo.cmd.distinct': 'List the distinct values of a field.',
  'mongo.cmd.insertOne': 'Insert one document into the collection.',
  'mongo.cmd.updateMany': 'Update matching documents with operators ($set, $inc…).',
  'mongo.cmd.deleteMany': 'Delete the documents matching the filter.'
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
    { keys: 'Doble clic / F2 en pestaña', description: 'Renombra la pestaña; Enter guarda y Escape cancela.' },
    { keys: '↑ / ↓ / Inicio / Fin', description: 'Recorre los objetos del explorador y las celdas de resultados.' },
    { keys: 'Ctrl/Cmd + C', description: 'Copia la celda activa con su valor exacto; los binarios se copian en hexadecimal.' },
    { keys: 'Enter / Espacio', description: 'Pliega o despliega una celda JSON en la cuadrícula.' },
    { keys: 'F2 / doble clic', description: 'Inicia la edición inline de la fila activa en resultados editables.' },
    { keys: 'Enter / Escape', description: 'En edición inline, guarda o cancela la fila; Enter sobre una celda no JSON inicia la edición.' },
    { keys: 'Ctrl/Cmd + Enter', description: 'Ejecuta la sentencia bajo el cursor o la selección.' },
    { keys: 'Ctrl + Espacio', description: 'Muestra sugerencias de esquemas, tablas, columnas, funciones y palabras clave.' },
    { keys: 'Ctrl/Cmd + /', description: 'Comenta o descomenta las líneas de la selección o la línea actual.' },
    { keys: 'Ctrl/Cmd + Mayús + F', description: 'Formatea el SQL de la selección o del editor.' },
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
      summary: 'Consulta JSON con collection (obligatoria), database opcional (si falta, la del perfil) y operation opcional (find por defecto). Admite find (filter, sort, projection), aggregate (pipeline), countDocuments (filter), distinct (field, filter), insertOne (document), updateMany (filter, update) y deleteMany (filter). Devuelve documentos, conteo, valores distintos o filas afectadas; find y aggregate se paginan con el tamaño configurado en Ajustes (100, 500, 1000 o 5000).',
      examples: [
        '{',
        '  "operation": "find",',
        '  "database": "tienda",',
        '  "collection": "pedidos",',
        '  "filter": { "estado": "pagado" },',
        '  "sort": { "creado": -1 },',
        '  "projection": { "_id": 0 }',
        '}',
        '{ "operation": "aggregate", "collection": "pedidos", "pipeline": [{ "$count": "total" }] }',
        '{ "operation": "updateMany", "collection": "pedidos", "filter": { "estado": "pendiente" }, "update": { "$set": { "estado": "pagado" } } }'
      ]
    },
    {
      name: 'Redis',
      summary: 'Un comando por línea, con comillas simples o dobles. No se permiten suscripciones, MONITOR, comandos bloqueantes ni SELECT: la base se elige en el selector de la barra de herramientas y cada base usa una conexión separada. El catálogo usa SCAN con búsqueda incremental y paginación; los tipos hash, list, set, zset, stream y string se muestran con su formato propio. Los comandos de escritura piden confirmación según Ajustes → Seguridad. Se paginan LRANGE, SMEMBERS, ZRANGE, HGETALL, HKEYS, HVALS, KEYS, XRANGE, XREVRANGE, ZREVRANGE, HSCAN, SSCAN y ZSCAN.',
      examples: [
        'GET "clave"',
        'SET "clave" "valor"',
        'HGETALL "hash"',
        'LRANGE "lista" 0 -1',
        'ZRANGE "ranking" 0 -1 WITHSCORES',
        'XRANGE "eventos" - + COUNT 100'
      ]
    }
  ],
  troubleshooting: [
    {
      title: 'Llavero del sistema',
      paragraphs: [
        'Las contraseñas de conexión, los secretos SSH y las passphrases de claves TLS se guardan en el llavero del sistema con el servicio io.github.nautilusdb; nunca se escriben en connections.json.',
        'macOS usa el Llavero de acceso, Windows el Administrador de credenciales y Linux GNOME Keyring o KWallet.',
        'Si aparece un error de llavero (keyring), desbloquéalo e inténtalo de nuevo. Al eliminar una conexión o marcar «Borrar la contraseña guardada» se borran sus entradas.'
      ]
    },
    {
      title: 'SSH y known_hosts',
      paragraphs: [
        'El túnel SSH admite autenticación con contraseña, clave privada o ssh-agent. La contraseña SSH y la passphrase de la clave se guardan en el llavero del sistema; nunca en connections.json.',
        'Cada conexión verifica la clave del servidor contra ~/.ssh/known_hosts. Si el host es desconocido, la app muestra su huella SHA256 y pide confirmación explícita antes de añadirla a known_hosts; si la clave registrada cambió, la conexión se rechaza para evitar ataques de intermediario.',
        'Con ssh-agent se usan las claves cargadas en el agente del sistema (SSH_AUTH_SOCK en macOS/Linux o el agente de OpenSSH en Windows); si no hay claves, ejecuta ssh-add.',
        'El host y el puerto de la base de datos se resuelven desde el servidor SSH. La ruta de la clave privada admite ~.',
        'El túnel comprueba periódicamente la sesión SSH y, si se corta, la reconecta con reintentos y espera acotados; mientras se restablece o si falla, las operaciones muestran un error claro sin bloquear la interfaz.',
        'El modo «Verificar certificado» (verify-full) no está disponible con túnel SSH porque el nombre del certificado no coincidiría.'
      ]
    },
    {
      title: 'TLS/SSL',
      paragraphs: [
        'Sin SSL: sin cifrado. Preferir SSL: intenta cifrar y continúa sin SSL si el servidor no lo ofrece (solo PostgreSQL y MariaDB/MySQL).',
        'Exigir SSL: cifra la conexión pero no valida la identidad del servidor; en MongoDB y Redis permite certificados no válidos. Úsalo solo en pruebas.',
        'Verificar certificado: valida el certificado con la CA del sistema o la CA personalizada indicada y, si está marcada, el nombre del host. Para certificados autofirmados indica el archivo de CA; con túnel SSH solo se permite si desmarcas la verificación del nombre del host.',
        'CA personalizada y certificado/clave de cliente (mTLS): las rutas admiten ~. La passphrase de la clave se guarda en el llavero del sistema y nunca en connections.json. Las claves cifradas deben estar en formato PKCS#8 (ENCRYPTED PRIVATE KEY). MongoDB no permite desactivar solo la verificación del nombre del host, por lo que esa casilla queda bloqueada.'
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
      title: 'Edición de datos',
      paragraphs: [
        'Puedes editar celdas, insertar y eliminar filas desde los resultados de una tabla con clave primaria en SQLite, PostgreSQL y MySQL/MariaDB. La edición se bloquea en vistas, tablas sin clave primaria, resultados de consultas con expresiones o columnas agregadas y perfiles marcados como «Solo lectura».',
        'Cada operación genera sentencias parametrizadas (UPDATE, INSERT y DELETE; updateOne/deleteOne en MongoDB; SET, HSET, HDEL y DEL en Redis) a partir de la clave primaria y se ejecuta en una transacción en SQL. Los valores con comillas, caracteres especiales, NULL explícito, booleanos, números y binarios en hexadecimal 0x… se guardan sin concatenarse en la sentencia.',
        'En la cuadrícula, F2, doble clic o Enter inician la edición inline; Enter guarda, Escape cancela y la casilla NULL permite asignar o quitar NULL. Al guardar se refresca la página actual y se muestran las filas afectadas. La eliminación pide confirmación. En MongoDB se edita el documento JSON sin modificar _id; en Redis se editan valores string y hashes, y otros tipos de clave solo permiten eliminar.'
      ]
    },
    {
      title: 'Importación y exportación de datos',
      paragraphs: [
        'Desde los resultados puedes exportar la página actual a CSV, JSON o SQL (INSERT) con el menú «Exportar datos»; desde el explorador, el botón «Exportar» de una tabla o vista genera CSV, JSON, INSERT o un volcado SQL completo con estructura y datos. El volcado y los INSERT solo están disponibles en motores SQL.',
        'CSV usa RFC 4180 con delimitador coma, NULL como campo vacío sin comillas, texto vacío como «""» y binarios en hexadecimal 0x…. JSON es una lista de objetos con números exactos, JSON incrustado y binarios como {"$binary": {"base64": "…", "length": n}}; se reimporta sin pérdida de datos.',
        '«Importar archivo» acepta .csv y .json hacia una tabla existente (o usa «Importar datos a …» en el explorador): detecta delimitador y cabeceras, permite ajustar el mapeo de columnas y muestra una vista previa de las primeras filas antes de confirmar.',
        'La importación valida los tipos en el cliente y en el backend; si hay errores, no se modifica la base de datos y puedes descargar un resumen CSV por fila. Si todo es válido, las inserciones se ejecutan en una sola transacción: cualquier fallo revierte toda la importación.',
        'El límite de importación es de 50 MB y 500 000 filas por archivo. En PostgreSQL los INSERT cualifican la tabla con el esquema; en MySQL y SQLite usan el nombre de tabla.'
      ]
    },
    {
      title: 'Ajustes y sentencias destructivas',
      paragraphs: [
        'Ajustes (Ctrl/Cmd+,) reúne tema, idioma, tamaño de fuente, tiempo de espera de consultas, tamaño de página, historial y opciones del editor. Los cambios se guardan en el almacenamiento local y se aplican de inmediato; también puedes exportarlos o restablecerlos.',
        'En Ajustes → Historial puedes desactivar el historial o fijar su límite y caducidad; al desactivarlo se borran las entradas guardadas. Las consultas con contraseñas, tokens o cadenas de conexión no se guardan, y desde el panel Historial puedes exportarlo o borrarlo por completo.',
        'Con «Confirmar sentencias destructivas» activado (por defecto), el editor pide confirmación antes de ejecutar DROP, TRUNCATE o DELETE/UPDATE sin WHERE. La detección ignora comentarios y cadenas, pero no sustituye una revisión cuidadosa de la consulta.',
        'Los errores y avisos aparecen como notificaciones descartables con un botón para copiar su mensaje.'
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
    { keys: 'Double-click / F2 on tab', description: 'Rename the tab; Enter saves and Escape cancels.' },
    { keys: '↑ / ↓ / Home / End', description: 'Move through explorer objects and result cells.' },
    { keys: 'Ctrl/Cmd + C', description: 'Copy the active cell with its exact value; binaries are copied as hexadecimal.' },
    { keys: 'Enter / Space', description: 'Collapse or expand a JSON cell in the grid.' },
    { keys: 'F2 / double-click', description: 'Start inline editing of the active row in editable results.' },
    { keys: 'Enter / Escape', description: 'In inline editing, save or cancel the row; Enter on a non-JSON cell starts editing.' },
    { keys: 'Ctrl/Cmd + Enter', description: 'Run the statement under the cursor or the selection.' },
    { keys: 'Ctrl + Space', description: 'Show suggestions for schemas, tables, columns, functions, and keywords.' },
    { keys: 'Ctrl/Cmd + /', description: 'Comment or uncomment the selected lines or the current line.' },
    { keys: 'Ctrl/Cmd + Shift + F', description: 'Format the SQL in the selection or the editor.' },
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
      summary: 'JSON query with required collection, optional database (defaults to the profile database), and optional operation (find by default). Supports find (filter, sort, projection), aggregate (pipeline), countDocuments (filter), distinct (field, filter), insertOne (document), updateMany (filter, update), and deleteMany (filter). Returns documents, a count, distinct values, or affected rows; find and aggregate are paginated with the page size configured in Settings (100, 500, 1000, or 5000).',
      examples: [
        '{',
        '  "operation": "find",',
        '  "database": "shop",',
        '  "collection": "orders",',
        '  "filter": { "status": "paid" },',
        '  "sort": { "created": -1 },',
        '  "projection": { "_id": 0 }',
        '}',
        '{ "operation": "aggregate", "collection": "orders", "pipeline": [{ "$count": "total" }] }',
        '{ "operation": "updateMany", "collection": "orders", "filter": { "status": "pending" }, "update": { "$set": { "status": "paid" } } }'
      ]
    },
    {
      name: 'Redis',
      summary: 'One command per line, with single or double quotes. Subscriptions, MONITOR, blocking commands, and SELECT are not allowed: the database is chosen in the toolbar selector and each database uses a separate connection. The catalog uses SCAN with incremental search and pagination; hash, list, set, zset, stream, and string keys are shown in their own format. Write commands ask for confirmation according to Settings → Security. LRANGE, SMEMBERS, ZRANGE, HGETALL, HKEYS, HVALS, KEYS, XRANGE, XREVRANGE, ZREVRANGE, HSCAN, SSCAN, and ZSCAN are paginated.',
      examples: [
        'GET "key"',
        'SET "key" "value"',
        'HGETALL "hash"',
        'LRANGE "list" 0 -1',
        'ZRANGE "ranking" 0 -1 WITHSCORES',
        'XRANGE "events" - + COUNT 100'
      ]
    }
  ],
  troubleshooting: [
    {
      title: 'System keychain',
      paragraphs: [
        'Connection passwords, SSH secrets, and TLS key passphrases are stored in the system keychain under the io.github.nautilusdb service; they are never written to connections.json.',
        'macOS uses Keychain Access, Windows uses Credential Manager, and Linux uses GNOME Keyring or KWallet.',
        'If a keychain (keyring) error appears, unlock it and try again. Deleting a connection or checking “Delete saved password” removes its entries.'
      ]
    },
    {
      title: 'SSH and known_hosts',
      paragraphs: [
        'The SSH tunnel supports password, private key, or ssh-agent authentication. The SSH password and key passphrase are stored in the system keychain; never in connections.json.',
        'Every connection checks the server key against ~/.ssh/known_hosts. If the host is unknown, the app shows its SHA256 fingerprint and asks for explicit confirmation before adding it to known_hosts; if the recorded key changed, the connection is rejected to prevent man-in-the-middle attacks.',
        'With ssh-agent, keys loaded in the system agent are used (SSH_AUTH_SOCK on macOS/Linux or the OpenSSH agent on Windows); if there are no keys, run ssh-add.',
        'The database host and port are resolved from the SSH server. The private key path supports ~.',
        'The tunnel periodically checks the SSH session and, if it drops, reconnects with bounded retries and backoff; while reconnecting or if it fails, operations show a clear error without blocking the UI.',
        '“Verify certificate” (verify-full) is not available over an SSH tunnel because the certificate hostname would not match.'
      ]
    },
    {
      title: 'TLS/SSL',
      paragraphs: [
        'No SSL: no encryption. Prefer SSL: tries to encrypt and falls back to no SSL if the server does not offer it (PostgreSQL and MariaDB/MySQL only).',
        'Require SSL: encrypts the connection but does not validate the server identity; on MongoDB and Redis it allows invalid certificates. Use only for testing.',
        'Verify certificate: validates the certificate with the system CA or the specified custom CA and, when checked, the hostname. For self-signed certificates specify the CA file; over an SSH tunnel it is only allowed if you clear hostname verification.',
        'Custom CA and client certificate/key (mTLS): paths support ~. The key passphrase is stored in the system keychain and never in connections.json. Encrypted keys must be in PKCS#8 format (ENCRYPTED PRIVATE KEY). MongoDB does not allow disabling hostname verification alone, so that checkbox is locked.'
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
      title: 'Data editing',
      paragraphs: [
        'You can edit cells and insert or delete rows from the results of a table with a primary key on SQLite, PostgreSQL, and MySQL/MariaDB. Editing is blocked on views, tables without a primary key, query results with expressions or aggregate columns, and profiles marked as “Read-only”.',
        'Each operation generates parameterized statements (UPDATE, INSERT, and DELETE; updateOne/deleteOne on MongoDB; SET, HSET, HDEL, and DEL on Redis) from the primary key and runs in a transaction on SQL engines. Quoted values, special characters, explicit NULLs, booleans, numbers, and hexadecimal 0x… binaries are saved without being concatenated into the statement.',
        'In the grid, F2, double-click, or Enter starts inline editing; Enter saves, Escape cancels, and the NULL checkbox sets or clears NULL. Saving refreshes the current page and shows affected rows. Deletion asks for confirmation. On MongoDB the JSON document is edited without changing _id; on Redis string values and hashes can be edited, while other key types can only be deleted.'
      ]
    },
    {
      title: 'Data import and export',
      paragraphs: [
        'From results you can export the current page to CSV, JSON, or SQL (INSERT) with the “Export data” menu; from the explorer, the “Export” button on a table or view produces CSV, JSON, INSERT, or a full SQL dump with structure and data. Dumps and INSERTs are only available on SQL engines.',
        'CSV follows RFC 4180 with a comma delimiter, NULL as an unquoted empty field, empty text as "", and binaries as 0x… hexadecimal. JSON is a list of objects with exact numbers, embedded JSON, and binaries as {"$binary": {"base64": "…", "length": n}}; it imports back without data loss.',
        '“Import file” accepts .csv and .json into an existing table (or use “Import data into …” in the explorer): it detects the delimiter and headers, lets you adjust the column mapping, and shows a preview of the first rows before confirming.',
        'Import validates types on the client and in the backend; if there are errors, the database is not modified and you can download a per-row CSV summary. When everything is valid, inserts run in a single transaction: any failure rolls back the whole import.',
        'The import limit is 50 MB and 500,000 rows per file. On PostgreSQL, INSERTs qualify the table with the schema; on MySQL and SQLite they use the table name.'
      ]
    },
    {
      title: 'Settings and destructive statements',
      paragraphs: [
        'Settings (Ctrl/Cmd+,) brings together theme, language, font size, query timeout, page size, history, and editor options. Changes are saved to local storage and applied immediately; you can also export or reset them.',
        'In Settings → History you can disable history or set its limit and expiration; disabling it deletes stored entries. Queries with passwords, tokens, or connection strings are not saved, and you can export or fully delete history from the History panel.',
        'With “Confirm destructive statements” enabled (default), the editor asks for confirmation before running DROP, TRUNCATE, or DELETE/UPDATE without WHERE. Detection ignores comments and strings, but does not replace careful query review.',
        'Errors and warnings appear as dismissible notifications with a button to copy their message.'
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
  'ssh-host-unknown',
  'ssh-host-changed',
  'timeout',
  'driver',
  'invalid',
  'readonly',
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
    action: 'Revisa el modo de cifrado, la CA personalizada, el certificado de cliente y la verificación del nombre del host, o prueba con «Preferir SSL».'
  },
  ssh: {
    title: 'Error del túnel SSH',
    action: 'Verifica el servidor SSH, el usuario, la clave, la contraseña o las claves del ssh-agent.'
  },
  'ssh-host-unknown': {
    title: 'Servidor SSH desconocido',
    action: 'Compara la huella SHA256 con el administrador del servidor y confirma solo si coincide para añadirla a ~/.ssh/known_hosts.'
  },
  'ssh-host-changed': {
    title: 'Clave del servidor SSH cambiada',
    action: 'La clave registrada en known_hosts no coincide con la del servidor; verifica el servidor y resuelve la entrada manualmente antes de continuar.'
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
  readonly: {
    title: 'Solo lectura',
    action: 'Desactiva el modo solo lectura en los datos de la conexión para ejecutar escrituras.'
  },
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
    action: 'Check the encryption mode, custom CA, client certificate, and hostname verification, or try “Prefer SSL”.'
  },
  ssh: {
    title: 'SSH tunnel error',
    action: 'Check the SSH server, user, key, password, or ssh-agent keys.'
  },
  'ssh-host-unknown': {
    title: 'Unknown SSH server',
    action: 'Compare the SHA256 fingerprint with the server administrator and confirm only if it matches to add it to ~/.ssh/known_hosts.'
  },
  'ssh-host-changed': {
    title: 'SSH server key changed',
    action: 'The key recorded in known_hosts does not match the server key; verify the server and resolve the entry manually before continuing.'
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
  readonly: {
    title: 'Read-only',
    action: 'Turn off read-only mode in the connection details to run writes.'
  },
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
    'Selecciona el certificado de cliente y la clave privada de cliente juntos.':
      'Select the client certificate and client private key together.',
    'La clave privada está cifrada; escribe la passphrase de la clave de cliente.':
      'The private key is encrypted; enter the client key passphrase.',
    'No se pudo descifrar la clave privada; revisa la passphrase de la clave de cliente.':
      'Could not decrypt the private key; check the client key passphrase.',
    'No se pudo leer la clave privada cifrada; usa el formato PKCS#8 (ENCRYPTED PRIVATE KEY).':
      'Could not read the encrypted private key; use PKCS#8 format (ENCRYPTED PRIVATE KEY).',
    'MongoDB no permite desactivar la verificación del nombre del host; mantén marcada la verificación del nombre.':
      'MongoDB does not allow disabling hostname verification alone; keep hostname verification checked.',
    'El archivo de CA no contiene ningún certificado PEM.':
      'The CA file does not contain any PEM certificate.',
    'El archivo del certificado de cliente no contiene ningún certificado PEM.':
      'The client certificate file does not contain any PEM certificate.',
    'El archivo de la clave privada no contiene una clave privada PEM.':
      'The private key file does not contain a PEM private key.',
    'El archivo de la clave privada no contiene ninguna clave privada PEM.':
      'The private key file does not contain any PEM private key.',
    'El perfil ya no existe.': 'The profile no longer exists.',
    'La conexión está cerrada.': 'The connection is closed.',
    'Selecciona una base de datos.': 'Select a database.',
    'Este motor no permite cambiar la base de datos.':
      'This engine does not support changing the database.',
    'La consulta superó los 60 segundos.': 'The query timed out after 60 seconds.',
    'Tiempo de espera no válido (1 a 600 segundos).': 'Invalid timeout (1 to 600 seconds).',
    'El archivo supera los 50 MB.': 'The file exceeds 50 MB.',
    'Filtro de MongoDB no válido.': 'Invalid MongoDB filter.',
    'Indica "database" en la consulta.': 'Specify "database" in the query.',
    'Indica "collection" en la consulta.': 'Specify "collection" in the query.',
    'La consulta MongoDB debe ser un objeto JSON.': 'The MongoDB query must be a JSON object.',
    'La operación MongoDB debe ser texto.': 'The MongoDB operation must be text.',
    'La ordenación de MongoDB no es válida.': 'The MongoDB sort is invalid.',
    'La proyección de MongoDB no es válida.': 'The MongoDB projection is invalid.',
    'Indica el pipeline de agregación en "pipeline".': 'Specify the aggregation pipeline in "pipeline".',
    'El pipeline de agregación debe ser una lista JSON.': 'The aggregation pipeline must be a JSON array.',
    'Cada etapa del pipeline debe ser un objeto JSON.': 'Each pipeline stage must be a JSON object.',
    'El pipeline de agregación no es BSON válido.': 'The aggregation pipeline is not valid BSON.',
    'Indica el campo para distinct en "field".': 'Specify the field for distinct in "field".',
    'El campo para distinct debe ser texto.': 'The distinct field must be text.',
    'Indica el documento a insertar en "document".': 'Specify the document to insert in "document".',
    'El documento a insertar debe ser un objeto JSON.': 'The inserted document must be a JSON object.',
    'El documento no es BSON válido.': 'The document is not valid BSON.',
    'Indica la actualización en "update".': 'Specify the update in "update".',
    'La actualización debe ser un objeto JSON.': 'The update must be a JSON object.',
    'La actualización no puede estar vacía.': 'The update cannot be empty.',
    'La actualización debe usar operadores como $set, $inc o $unset.': 'The update must use operators such as $set, $inc, or $unset.',
    'La actualización no es BSON válida.': 'The update is not valid BSON.',
    'El perfil está en modo solo lectura; la edición está deshabilitada.': 'The profile is in read-only mode; editing is disabled.',
    'El perfil está en modo solo lectura; solo se permiten consultas de lectura.':
      'The profile is in read-only mode; only read queries are allowed.',
    'El perfil está en modo solo lectura; el script contiene sentencias de escritura.':
      'The profile is in read-only mode; the script contains write statements.',
    'El perfil está en modo solo lectura; no se pueden importar filas.':
      'The profile is in read-only mode; rows cannot be imported.',
    'El grupo no puede superar los 80 caracteres.': 'The group cannot exceed 80 characters.',
    'El orden del perfil no puede ser negativo.': 'The profile order cannot be negative.',
    'El archivo no es una exportación de perfiles de NautilusDB.':
      'The file is not a NautilusDB profile export.',
    'Solo se pagina una sentencia.': 'Only a single statement can be paginated.',
    'Tamaño de página no válido (100, 500, 1000 o 5000).':
      'Invalid page size (100, 500, 1000, or 5000).',
    'Faltan comillas de cierre.': 'A closing quote is missing.',
    'La base de Redis es un número.': 'The Redis database must be a number.',
    'La base de Redis debe ser un número positivo.':
      'The Redis database must be a non-negative number.',
    'Cursor de SCAN no válido.': 'Invalid SCAN cursor.',
    'Escribe un comando.': 'Type a command.',
    'Este comando no se pagina.': 'This command cannot be paginated.',
    'Este motor no importa archivos .sql.': 'This engine does not import .sql files.',
    'La conexión SSH superó los 10 segundos de espera.':
      'The SSH connection timed out after 10 seconds.',
    'Indica la ruta de la clave privada SSH.': 'Enter the SSH private key path.',
    'El servidor SSH no está en known_hosts.': 'The SSH server is not in known_hosts.',
    'La clave del servidor SSH no coincide con known_hosts.':
      'The SSH server key does not match known_hosts.',
    'La huella confirmada no coincide con la clave que presentó el servidor SSH.':
      'The confirmed fingerprint does not match the key presented by the SSH server.',
    'El servidor SSH presentó un certificado de host no compatible.':
      'The SSH server presented an unsupported host certificate.',
    'No se encontró la carpeta personal para leer ~/.ssh/known_hosts.':
      'Could not find the home folder to read ~/.ssh/known_hosts.',
    'SSH_AUTH_SOCK no está definido: inicia ssh-agent y carga una clave con ssh-add.':
      'SSH_AUTH_SOCK is not set: start ssh-agent and load a key with ssh-add.',
    'No se pudo conectar al agente SSH (SSH_AUTH_SOCK): inicia ssh-agent y vuelve a intentarlo.':
      'Could not connect to the SSH agent (SSH_AUTH_SOCK): start ssh-agent and try again.',
    'El agente SSH no tiene claves cargadas: añade una con ssh-add.':
      'The SSH agent has no loaded keys: add one with ssh-add.',
    'el agente SSH no pudo autenticar: revisa las claves cargadas y el usuario SSH':
      'the SSH agent could not authenticate: check the loaded keys and the SSH user',
    'El agente SSH no está disponible en esta plataforma.':
      'The SSH agent is not available on this platform.',
    'El túnel SSH se perdió y no se pudo restablecer.':
      'The SSH tunnel was lost and could not be re-established.',
    'El túnel SSH se está restableciendo; vuelve a intentarlo.':
      'The SSH tunnel is being re-established; try again.',
    'Tiempo de conexión agotado tras 15 segundos.': 'Connection timed out after 15 seconds.',
    'el servidor rechazó la autenticación: revisa el usuario y la clave o contraseña SSH':
      'the server rejected authentication: check the SSH user and key or password',
    'No hay actualizaciones disponibles para este canal.':
      'No updates are available for this channel.',
    'Las actualizaciones no están configuradas: falta la clave pública de firma en plugins.updater.pubkey.':
      'Updates are not configured: the signing public key is missing in plugins.updater.pubkey.'
  },
  patterns: [
    {
      pattern: /^La conexión SSH superó los (\d+) segundos de espera\.$/,
      replacement: 'The SSH connection timed out after $1 seconds.'
    },
    {
      pattern: /^No se pudo conectar al agente SSH: (.*)$/,
      replacement: 'Could not connect to the SSH agent: $1'
    },
    {
      pattern: /^No se pudo conectar al agente SSH de OpenSSH en Windows: (.*)$/,
      replacement: 'Could not connect to the Windows OpenSSH agent: $1'
    },
    {
      pattern: /^No se pudo consultar el agente SSH: (.*)$/,
      replacement: 'Could not query the SSH agent: $1'
    },
    {
      pattern: /^Error al autenticar con ssh-agent: (.*)$/,
      replacement: 'Error authenticating with ssh-agent: $1'
    },
    {
      pattern: /^No se pudo añadir el servidor SSH a known_hosts: (.*)$/,
      replacement: 'Could not add the SSH server to known_hosts: $1'
    },
    {
      pattern: /^No se pudo comprobar known_hosts: (.*)$/,
      replacement: 'Could not check known_hosts: $1'
    },
    {
      pattern: /^no se pudo abrir el canal del túnel SSH: (.*)$/,
      replacement: 'could not open the SSH tunnel channel: $1'
    },
    {
      pattern: /^No existe o no se puede leer el archivo de CA: (.*)$/,
      replacement: 'The CA file does not exist or cannot be read: $1'
    },
    {
      pattern: /^No existe o no se puede leer el archivo del certificado de cliente: (.*)$/,
      replacement: 'The client certificate file does not exist or cannot be read: $1'
    },
    {
      pattern: /^No existe o no se puede leer el archivo de la clave privada: (.*)$/,
      replacement: 'The client private key file does not exist or cannot be read: $1'
    },
    {
      pattern: /^No se pudo preparar el archivo temporal TLS: (.*)$/,
      replacement: 'Could not prepare the temporary TLS file: $1'
    },
    {
      pattern: /^La consulta superó los (\d+) segundos\.$/,
      replacement: 'The query timed out after $1 seconds.'
    },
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
    },
    {
      pattern: /^Operación MongoDB no admitida: "(.*)"\. Usa .*$/,
      replacement: 'Unsupported MongoDB operation: "$1". Use find, aggregate, countDocuments, distinct, insertOne, updateMany, or deleteMany.'
    },
    {
      pattern: /^Campo no admitido en la consulta MongoDB: "(.*)"\.$/,
      replacement: 'Unsupported field in the MongoDB query: "$1".'
    },
    {
      pattern: /^El campo "(.*)" no se usa con la operación (.*)\.$/,
      replacement: 'The field "$1" is not used with operation $2.'
    },
    {
      pattern: /^El grupo no puede superar los (\d+) caracteres\.$/,
      replacement: 'The group cannot exceed $1 characters.'
    },
    {
      pattern: /^Color de perfil no admitido: "(.*)"\.$/,
      replacement: 'Unsupported profile color: "$1".'
    },
    {
      pattern: /^Versión de exportación no admitida: (\d+)\.$/,
      replacement: 'Unsupported export version: $1.'
    },
    {
      pattern: /^La exportación supera el máximo de (\d+) perfiles\.$/,
      replacement: 'The export exceeds the maximum of $1 profiles.'
    },
    {
      pattern: /^La exportación repite el identificador "(.*)"\.$/,
      replacement: 'The export repeats the identifier "$1".'
    },
    {
      pattern: /^No se pudo leer la exportación de perfiles: (.*)$/,
      replacement: 'Could not read the profile export: $1'
    },
    {
      pattern: /^Estrategia de importación no admitida: "(.*)"\.$/,
      replacement: 'Unsupported import strategy: "$1".'
    },
    {
      pattern: /^No se pudo serializar la exportación: (.*)$/,
      replacement: 'Could not serialize the export: $1'
    },
    {
      pattern: /^El campo "(.*)" debe ser texto\.$/,
      replacement: 'The field "$1" must be text.'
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
