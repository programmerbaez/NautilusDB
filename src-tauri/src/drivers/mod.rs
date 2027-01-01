mod mongo;
mod mysql;
mod postgres;
mod redis_kv;
mod sqlite;

use std::{
    sync::{
        atomic::{AtomicBool, AtomicU8, Ordering},
        Arc,
    },
    time::Duration,
};

use async_trait::async_trait;
use serde::Serialize;
use tokio::sync::Notify;

use crate::{
    edit::{EditValue, TableEdit},
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine},
    query::{Cell, ColumnMeta, QueryResult},
    ssh::Tunnel,
    transfer::{self, ExportPayload, ImportFailure, ImportOutcome, ImportRowError, TableColumn},
};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbObject {
    pub schema: String,
    pub name: String,
    pub kind: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObjectColumn {
    pub name: String,
    pub type_name: String,
    pub nullable: bool,
    pub default_value: Option<String>,
    pub primary_key: bool,
    pub identity: bool,
    pub references: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObjectIndex {
    pub name: String,
    pub columns: Vec<String>,
    pub unique: bool,
    pub primary: bool,
    pub definition: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObjectForeignKey {
    pub name: String,
    pub columns: Vec<String>,
    pub referenced_schema: String,
    pub referenced_table: String,
    pub referenced_columns: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObjectDetail {
    pub schema: String,
    pub name: String,
    pub kind: String,
    pub object_type: Option<String>,
    pub columns: Vec<ObjectColumn>,
    pub indexes: Vec<ObjectIndex>,
    pub foreign_keys: Vec<ObjectForeignKey>,
    pub ddl: String,
}

impl From<&TableColumn> for ObjectColumn {
    fn from(column: &TableColumn) -> Self {
        Self {
            name: column.name.clone(),
            type_name: column.type_name.clone(),
            nullable: column.nullable,
            default_value: column.default_value.clone(),
            primary_key: column.primary_key,
            identity: column.identity,
            references: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RedisScanPage {
    pub keys: Vec<String>,
    pub cursor: String,
    pub has_more: bool,
    pub database: i64,
}

const CANCEL_NONE: u8 = 0;
const CANCEL_USER: u8 = 1;
const CANCEL_TIMEOUT: u8 = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CancelReason {
    User,
    Timeout,
}

/// Señal compartida para detener una consulta en curso.
#[derive(Clone)]
pub struct CancelToken {
    flag: Arc<AtomicBool>,
    reason: Arc<AtomicU8>,
    notify: Arc<Notify>,
}

impl Default for CancelToken {
    fn default() -> Self {
        Self::new()
    }
}

impl CancelToken {
    pub fn new() -> Self {
        Self {
            flag: Arc::new(AtomicBool::new(false)),
            reason: Arc::new(AtomicU8::new(CANCEL_NONE)),
            notify: Arc::new(Notify::new()),
        }
    }

    fn finish(&self, reason: CancelReason) {
        if self.flag.load(Ordering::SeqCst) {
            return;
        }
        let value = match reason {
            CancelReason::User => CANCEL_USER,
            CancelReason::Timeout => CANCEL_TIMEOUT,
        };
        let _ =
            self.reason
                .compare_exchange(CANCEL_NONE, value, Ordering::SeqCst, Ordering::SeqCst);
        self.flag.store(true, Ordering::SeqCst);
        self.notify.notify_waiters();
    }

    pub fn cancel(&self) {
        self.finish(CancelReason::User);
    }

    pub fn cancel_timeout(&self) {
        self.finish(CancelReason::Timeout);
    }

    pub fn is_cancelled(&self) -> bool {
        self.flag.load(Ordering::SeqCst)
    }

    pub fn reason(&self) -> Option<CancelReason> {
        match self.reason.load(Ordering::SeqCst) {
            CANCEL_USER => Some(CancelReason::User),
            CANCEL_TIMEOUT => Some(CancelReason::Timeout),
            _ => None,
        }
    }

    /// Indicador atómico para callbacks nativos que solo pueden leer memoria.
    pub fn flag(&self) -> Arc<AtomicBool> {
        self.flag.clone()
    }

    pub fn same(&self, other: &Self) -> bool {
        Arc::ptr_eq(&self.flag, &other.flag)
    }

    pub async fn cancelled(&self) {
        loop {
            if self.is_cancelled() {
                return;
            }
            let notified = self.notify.notified();
            tokio::pin!(notified);
            notified.as_mut().enable();
            if self.is_cancelled() {
                return;
            }
            notified.await;
        }
    }
}

/// Identificador, token de cancelación y límite de tiempo de una consulta.
#[derive(Clone)]
pub struct QueryContext {
    id: Arc<str>,
    token: CancelToken,
    timeout: Option<Duration>,
}

impl QueryContext {
    pub fn unbounded() -> Self {
        Self {
            id: Arc::from(""),
            token: CancelToken::new(),
            timeout: None,
        }
    }

    pub fn new(id: impl Into<String>, timeout: Duration) -> Self {
        let token = CancelToken::new();
        let timer = token.clone();
        tokio::spawn(async move {
            tokio::time::sleep(timeout).await;
            timer.cancel_timeout();
        });
        Self {
            id: Arc::from(id.into()),
            token,
            timeout: Some(timeout),
        }
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn token(&self) -> CancelToken {
        self.token.clone()
    }

    pub fn timeout(&self) -> Option<Duration> {
        self.timeout
    }

    pub fn is_cancelled(&self) -> bool {
        self.token.is_cancelled()
    }

    pub fn error(&self) -> AppError {
        match self.token.reason() {
            Some(CancelReason::Timeout) => AppError::Timeout(format!(
                "La consulta superó los {} segundos.",
                self.timeout.map(|timeout| timeout.as_secs()).unwrap_or(60)
            )),
            _ => AppError::Cancelled("La consulta fue cancelada por el usuario.".into()),
        }
    }

    pub fn check(&self) -> Result<()> {
        if self.is_cancelled() {
            Err(self.error())
        } else {
            Ok(())
        }
    }

    pub async fn cancelled(&self) {
        self.token.cancelled().await;
    }
}

#[async_trait]
pub trait DatabaseDriver: Send + Sync {
    fn engine(&self) -> Engine;
    async fn ping(&self) -> Result<()>;
    async fn list_objects(&self) -> Result<Vec<DbObject>>;
    /// Esquemas o bases locales de la conexión activa (primer nivel del árbol).
    async fn list_schemas(&self) -> Result<Vec<String>> {
        let objects = self.list_objects().await?;
        let mut schemas: Vec<String> = objects
            .into_iter()
            .map(|object| object.schema)
            .filter(|schema| !schema.is_empty())
            .collect();
        schemas.sort();
        schemas.dedup();
        Ok(schemas)
    }
    /// Objetos de un esquema o base concreta; permite carga diferida por nodo.
    async fn list_objects_in_schema(&self, schema: &str) -> Result<Vec<DbObject>> {
        Ok(self
            .list_objects()
            .await?
            .into_iter()
            .filter(|object| object.schema == schema)
            .collect())
    }
    /// Metadatos completos de un objeto: columnas, clave primaria/foránea, índices y DDL.
    async fn describe_object(&self, schema: &str, name: &str) -> Result<ObjectDetail> {
        let columns = self
            .describe_table(schema, name)
            .await?
            .iter()
            .map(ObjectColumn::from)
            .collect();
        let kind = self
            .table_kind(schema, name)
            .await?
            .unwrap_or_else(|| "table".into());
        let ddl = self.table_ddl(schema, name).await.unwrap_or_default();
        Ok(ObjectDetail {
            schema: schema.to_string(),
            name: name.to_string(),
            kind,
            object_type: None,
            columns,
            indexes: Vec::new(),
            foreign_keys: Vec::new(),
            ddl,
        })
    }
    /// Bases de datos accesibles desde la conexión activa.
    async fn list_databases(&self) -> Result<Vec<String>> {
        Ok(Vec::new())
    }
    async fn execute_query(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
    ) -> Result<QueryResult>;
    /// Ejecuta una consulta respetando el timeout y la cancelación del contexto.
    async fn execute_query_with(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
        ctx: &QueryContext,
    ) -> Result<QueryResult> {
        ctx.check()?;
        tokio::select! {
            biased;
            _ = ctx.cancelled() => Err(ctx.error()),
            result = self.execute_query(query, page, page_size) => result,
        }
    }
    /// Consulta inicial al abrir un objeto del explorador.
    async fn default_query(&self, schema: &str, name: &str) -> Result<String>;
    /// Ejecuta un script con varias sentencias y devuelve las filas afectadas.
    async fn run_script(&self, _script: &str) -> Result<u64> {
        Err(AppError::Invalid(
            "Este motor no importa archivos .sql.".into(),
        ))
    }
    async fn describe_table(&self, _schema: &str, _name: &str) -> Result<Vec<TableColumn>> {
        Err(AppError::Invalid(
            "Este motor no describe tablas SQL.".into(),
        ))
    }
    async fn table_ddl(&self, _schema: &str, _name: &str) -> Result<String> {
        Err(AppError::Invalid(
            "Este motor no genera definiciones SQL.".into(),
        ))
    }
    /// Lee todas las filas de una tabla SQL con sus tipos.
    async fn table_data(
        &self,
        schema: &str,
        name: &str,
    ) -> Result<(Vec<ColumnMeta>, Vec<Vec<Cell>>)> {
        if !transfer::is_sql_engine(self.engine()) {
            return Err(AppError::Invalid(
                "Este motor no exporta tablas SQL.".into(),
            ));
        }
        let table_ref = transfer::sql_table_ref(schema, name, transfer::dialect(self.engine()));
        let result = self
            .execute_query(&format!("SELECT * FROM {table_ref}"), 0, usize::MAX)
            .await?;
        match result {
            QueryResult::Table { columns, rows, .. } => Ok((columns, rows)),
            _ => Err(AppError::Invalid(
                "La tabla no devolvió un resultado tabular.".into(),
            )),
        }
    }
    /// Exporta una tabla o vista a CSV, JSON, INSERT o volcado SQL.
    async fn export_table(&self, schema: &str, name: &str, format: &str) -> Result<ExportPayload> {
        if !transfer::is_sql_engine(self.engine()) {
            return Err(AppError::Invalid(
                "Este motor no exporta tablas SQL.".into(),
            ));
        }
        let format = transfer::export_format(format)?;
        let (columns, rows) = self.table_data(schema, name).await?;
        let dialect = transfer::dialect(self.engine());
        let contents = match format {
            "csv" => transfer::format_csv(&columns, &rows),
            "json" => transfer::format_json(&columns, &rows),
            "sql" => transfer::format_sql_inserts(&columns, &rows, schema, name, dialect),
            "sql-dump" => {
                let ddl = self.table_ddl(schema, name).await?;
                transfer::format_sql_dump(&columns, &rows, schema, name, &ddl, dialect)
            }
            _ => return Err(AppError::Invalid("Formato no admitido.".into())),
        };
        Ok(ExportPayload {
            format: format.into(),
            contents,
            row_count: rows.len(),
        })
    }
    /// Ejecuta las sentencias de una importación en una única transacción.
    async fn import_statements(
        &self,
        _statements: &[String],
    ) -> std::result::Result<(), ImportFailure> {
        Err(ImportFailure::Before(AppError::Invalid(
            "Este motor no importa filas en tablas SQL.".into(),
        )))
    }
    /// Valida e inserta filas en una tabla; todo o nada dentro de una transacción.
    async fn import_rows(
        &self,
        schema: &str,
        name: &str,
        columns: Vec<String>,
        rows: Vec<Vec<Cell>>,
    ) -> Result<ImportOutcome> {
        if !transfer::is_sql_engine(self.engine()) {
            return Err(AppError::Invalid(
                "Este motor no importa filas en tablas SQL.".into(),
            ));
        }
        let table = self.describe_table(schema, name).await?;
        let (normalized, errors) = transfer::validate_import(&table, &columns, &rows)?;
        if !errors.is_empty() {
            return Ok(ImportOutcome {
                inserted: 0,
                errors,
            });
        }
        if normalized.is_empty() {
            return Ok(ImportOutcome {
                inserted: 0,
                errors: Vec::new(),
            });
        }
        let dialect = transfer::dialect(self.engine());
        let table_ref = transfer::sql_table_ref(schema, name, dialect);
        let statements = normalized
            .iter()
            .map(|row| transfer::insert_statement(&table_ref, &columns, row, dialect))
            .collect::<Vec<_>>();
        match self.import_statements(&statements).await {
            Ok(()) => Ok(ImportOutcome {
                inserted: statements.len() as u64,
                errors: Vec::new(),
            }),
            Err(ImportFailure::Before(error)) => Err(error),
            Err(ImportFailure::Statement { index, error }) => Ok(ImportOutcome {
                inserted: 0,
                errors: vec![ImportRowError {
                    row: index + 1,
                    column: None,
                    value: None,
                    message: format!("No se pudo insertar la fila: {}", error.detail()),
                }],
            }),
        }
    }
    /// Tipo de objeto SQL (`table` o `view`) o `None` si no existe.
    async fn table_kind(&self, _schema: &str, _name: &str) -> Result<Option<String>> {
        Ok(None)
    }
    /// Metadatos para habilitar la edición de un resultado tabular.
    async fn edit_info(&self, schema: &str, name: &str) -> Result<Option<TableEdit>> {
        let Some(kind) = self.table_kind(schema, name).await? else {
            return Ok(None);
        };
        let columns = self.describe_table(schema, name).await?;
        let primary_key = columns
            .iter()
            .filter(|column| column.primary_key)
            .map(|column| column.name.clone())
            .collect();
        Ok(Some(TableEdit {
            schema: schema.into(),
            table: name.into(),
            kind,
            primary_key,
            columns,
        }))
    }
    async fn update_row(
        &self,
        _schema: &str,
        _table: &str,
        _keys: Vec<EditValue>,
        _changes: Vec<EditValue>,
    ) -> Result<u64> {
        Err(AppError::Invalid(
            "Este motor no admite edición de filas SQL.".into(),
        ))
    }
    async fn insert_row(
        &self,
        _schema: &str,
        _table: &str,
        _values: Vec<EditValue>,
    ) -> Result<u64> {
        Err(AppError::Invalid(
            "Este motor no admite inserción de filas SQL.".into(),
        ))
    }
    async fn delete_row(&self, _schema: &str, _table: &str, _keys: Vec<EditValue>) -> Result<u64> {
        Err(AppError::Invalid(
            "Este motor no admite eliminación de filas SQL.".into(),
        ))
    }
    async fn insert_document(
        &self,
        _database: &str,
        _collection: &str,
        _document: &str,
    ) -> Result<u64> {
        Err(AppError::Invalid(
            "Este motor no admite insertar documentos.".into(),
        ))
    }
    async fn update_document(
        &self,
        _database: &str,
        _collection: &str,
        _id: &str,
        _document: &str,
    ) -> Result<u64> {
        Err(AppError::Invalid(
            "Este motor no admite actualizar documentos.".into(),
        ))
    }
    async fn delete_document(&self, _database: &str, _collection: &str, _id: &str) -> Result<u64> {
        Err(AppError::Invalid(
            "Este motor no admite eliminar documentos.".into(),
        ))
    }
    async fn redis_edit(
        &self,
        _key: &str,
        _action: &str,
        _field: Option<&str>,
        _value: Option<&Cell>,
    ) -> Result<u64> {
        Err(AppError::Invalid(
            "Este motor no admite edición de claves Redis.".into(),
        ))
    }
    async fn redis_scan(
        &self,
        _cursor: &str,
        _search: Option<&str>,
        _count: usize,
    ) -> Result<RedisScanPage> {
        Err(AppError::Invalid(
            "Este motor no permite explorar claves Redis.".into(),
        ))
    }
    async fn redis_select_database(&self, _db: i64) -> Result<()> {
        Err(AppError::Invalid(
            "Este motor no permite cambiar la base de Redis.".into(),
        ))
    }
    async fn disconnect(&self);
}

pub async fn connect(
    profile: &ConnectionProfile,
    password: Option<&str>,
    ssh_secret: Option<&str>,
    tls_key_passphrase: Option<&str>,
) -> Result<Arc<dyn DatabaseDriver>> {
    connect_with_trust(profile, password, ssh_secret, tls_key_passphrase, None).await
}

pub async fn connect_with_trust(
    profile: &ConnectionProfile,
    password: Option<&str>,
    ssh_secret: Option<&str>,
    tls_key_passphrase: Option<&str>,
    trusted_fingerprint: Option<&str>,
) -> Result<Arc<dyn DatabaseDriver>> {
    let mut target = profile.clone();
    let tunnel = match &profile.ssh {
        Some(ssh) => {
            let tunnel = Tunnel::open_with(
                ssh,
                ssh_secret,
                &profile.host,
                profile.port,
                trusted_fingerprint,
                None,
            )
            .await?;
            target.host = "127.0.0.1".into();
            target.port = tunnel.local_port;
            Some(tunnel)
        }
        None => None,
    };
    let attempt = async {
        let driver: Arc<dyn DatabaseDriver> = match target.engine {
            Engine::Postgresql => Arc::new(
                postgres::PostgresDriver::connect(&target, password, tls_key_passphrase).await?,
            ),
            Engine::Mariadb => {
                Arc::new(mysql::MySqlDriver::connect(&target, password, tls_key_passphrase).await?)
            }
            Engine::Mongodb => Arc::new(mongo::MongoDriver::connect(
                &target,
                password,
                tls_key_passphrase,
            )?),
            Engine::Sqlite => Arc::new(sqlite::SqliteDriver::connect(&target).await?),
            Engine::Redis => Arc::new(
                redis_kv::RedisDriver::connect(&target, password, tls_key_passphrase).await?,
            ),
        };
        Ok::<_, AppError>(driver)
    };
    let driver = tokio::time::timeout(Duration::from_secs(15), attempt)
        .await
        .map_err(|_| AppError::Timeout("Tiempo de conexión agotado tras 15 segundos.".into()))??;
    Ok(match tunnel {
        Some(tunnel) => Arc::new(Tunneled { driver, tunnel }),
        None => driver,
    })
}

/// Mantiene vivo el túnel mientras exista el driver.
struct Tunneled {
    driver: Arc<dyn DatabaseDriver>,
    tunnel: Tunnel,
}

impl Tunneled {
    async fn guarded<F, T>(&self, operation: F) -> Result<T>
    where
        F: std::future::Future<Output = Result<T>>,
    {
        self.tunnel.ready().await?;
        match operation.await {
            Ok(value) => Ok(value),
            Err(error) => Err(self.tunnel.map_error(error)),
        }
    }
}

#[async_trait]
impl DatabaseDriver for Tunneled {
    fn engine(&self) -> Engine {
        self.driver.engine()
    }
    async fn ping(&self) -> Result<()> {
        self.guarded(self.driver.ping()).await
    }
    async fn list_objects(&self) -> Result<Vec<DbObject>> {
        self.guarded(self.driver.list_objects()).await
    }
    async fn list_schemas(&self) -> Result<Vec<String>> {
        self.guarded(self.driver.list_schemas()).await
    }
    async fn list_objects_in_schema(&self, schema: &str) -> Result<Vec<DbObject>> {
        self.guarded(self.driver.list_objects_in_schema(schema))
            .await
    }
    async fn describe_object(&self, schema: &str, name: &str) -> Result<ObjectDetail> {
        self.guarded(self.driver.describe_object(schema, name))
            .await
    }
    async fn list_databases(&self) -> Result<Vec<String>> {
        self.guarded(self.driver.list_databases()).await
    }
    async fn execute_query(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
    ) -> Result<QueryResult> {
        self.guarded(self.driver.execute_query(query, page, page_size))
            .await
    }
    async fn execute_query_with(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
        ctx: &QueryContext,
    ) -> Result<QueryResult> {
        self.tunnel.ready().await?;
        match self
            .driver
            .execute_query_with(query, page, page_size, ctx)
            .await
        {
            Ok(result) => Ok(result),
            Err(error @ (AppError::Cancelled(_) | AppError::Timeout(_))) => Err(error),
            Err(error) => Err(self.tunnel.map_error(error)),
        }
    }
    async fn default_query(&self, schema: &str, name: &str) -> Result<String> {
        self.guarded(self.driver.default_query(schema, name)).await
    }
    async fn run_script(&self, script: &str) -> Result<u64> {
        self.guarded(self.driver.run_script(script)).await
    }
    async fn describe_table(&self, schema: &str, name: &str) -> Result<Vec<TableColumn>> {
        self.guarded(self.driver.describe_table(schema, name)).await
    }
    async fn table_ddl(&self, schema: &str, name: &str) -> Result<String> {
        self.guarded(self.driver.table_ddl(schema, name)).await
    }
    async fn import_statements(
        &self,
        statements: &[String],
    ) -> std::result::Result<(), ImportFailure> {
        self.tunnel.ready().await.map_err(ImportFailure::Before)?;
        self.driver
            .import_statements(statements)
            .await
            .map_err(|failure| match failure {
                ImportFailure::Before(error) => ImportFailure::Before(self.tunnel.map_error(error)),
                ImportFailure::Statement { index, error } => ImportFailure::Statement {
                    index,
                    error: self.tunnel.map_error(error),
                },
            })
    }
    async fn table_kind(&self, schema: &str, name: &str) -> Result<Option<String>> {
        self.guarded(self.driver.table_kind(schema, name)).await
    }
    async fn edit_info(&self, schema: &str, name: &str) -> Result<Option<TableEdit>> {
        self.guarded(self.driver.edit_info(schema, name)).await
    }
    async fn update_row(
        &self,
        schema: &str,
        table: &str,
        keys: Vec<EditValue>,
        changes: Vec<EditValue>,
    ) -> Result<u64> {
        self.guarded(self.driver.update_row(schema, table, keys, changes))
            .await
    }
    async fn insert_row(&self, schema: &str, table: &str, values: Vec<EditValue>) -> Result<u64> {
        self.guarded(self.driver.insert_row(schema, table, values))
            .await
    }
    async fn delete_row(&self, schema: &str, table: &str, keys: Vec<EditValue>) -> Result<u64> {
        self.guarded(self.driver.delete_row(schema, table, keys))
            .await
    }
    async fn insert_document(
        &self,
        database: &str,
        collection: &str,
        document: &str,
    ) -> Result<u64> {
        self.guarded(self.driver.insert_document(database, collection, document))
            .await
    }
    async fn update_document(
        &self,
        database: &str,
        collection: &str,
        id: &str,
        document: &str,
    ) -> Result<u64> {
        self.guarded(
            self.driver
                .update_document(database, collection, id, document),
        )
        .await
    }
    async fn delete_document(&self, database: &str, collection: &str, id: &str) -> Result<u64> {
        self.guarded(self.driver.delete_document(database, collection, id))
            .await
    }
    async fn redis_edit(
        &self,
        key: &str,
        action: &str,
        field: Option<&str>,
        value: Option<&Cell>,
    ) -> Result<u64> {
        self.guarded(self.driver.redis_edit(key, action, field, value))
            .await
    }
    async fn redis_scan(
        &self,
        cursor: &str,
        search: Option<&str>,
        count: usize,
    ) -> Result<RedisScanPage> {
        self.guarded(self.driver.redis_scan(cursor, search, count))
            .await
    }
    async fn redis_select_database(&self, db: i64) -> Result<()> {
        self.guarded(self.driver.redis_select_database(db)).await
    }
    async fn disconnect(&self) {
        self.driver.disconnect().await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorCode;

    #[tokio::test]
    async fn el_token_notifica_cancelacion_y_conserva_el_primer_motivo() {
        let token = CancelToken::new();
        let waiter = token.clone();
        let task = tokio::spawn(async move {
            waiter.cancelled().await;
        });
        tokio::task::yield_now().await;
        token.cancel();
        task.await.unwrap();
        assert!(token.is_cancelled());
        assert_eq!(token.reason(), Some(CancelReason::User));
        token.cancel_timeout();
        assert_eq!(token.reason(), Some(CancelReason::User));
        assert!(token.same(&token.clone()));
        assert!(!token.same(&CancelToken::new()));
    }

    #[tokio::test]
    async fn el_contexto_propaga_cancelacion_de_usuario_y_timeout() {
        let user = QueryContext::new("q-user", Duration::from_secs(60));
        assert_eq!(user.id(), "q-user");
        assert_eq!(user.timeout(), Some(Duration::from_secs(60)));
        user.token().cancel();
        let error = user.check().unwrap_err();
        assert_eq!(error.code(), ErrorCode::Cancelled);
        assert!(error.detail().contains("cancelada por el usuario"));

        let timed = QueryContext::new("q-timeout", Duration::from_millis(50));
        timed.cancelled().await;
        let error = timed.check().unwrap_err();
        assert_eq!(error.code(), ErrorCode::Timeout);
        assert!(error.detail().starts_with("La consulta superó los"));
    }
}
