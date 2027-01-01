use std::time::Duration;

use async_trait::async_trait;
use futures_util::TryStreamExt;
use mongodb::{
    bson::{doc, Bson, Document},
    options::{ClientOptions, Credential, ServerAddress, Tls, TlsOptions},
    Client,
};
use serde_json::{json, Map, Value};

use super::{DatabaseDriver, DbObject, ObjectColumn, ObjectDetail, ObjectIndex, QueryContext};
use crate::{
    edit::DocumentEdit,
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine, SslMode},
    query::{safe_numbers, Cell, CellKind, ColumnMeta, QueryResult},
    tls::{TempPem, TlsMaterial},
};

const OPERATIONS: &str =
    "find, aggregate, countDocuments, distinct, insertOne, updateMany o deleteMany";

const KNOWN_FIELDS: [&str; 10] = [
    "operation",
    "database",
    "collection",
    "filter",
    "sort",
    "projection",
    "pipeline",
    "field",
    "document",
    "update",
];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Operation {
    Find,
    Aggregate,
    CountDocuments,
    Distinct,
    InsertOne,
    UpdateMany,
    DeleteMany,
}

impl Operation {
    fn parse(name: &str) -> Result<Self> {
        match name.to_ascii_lowercase().as_str() {
            "find" => Ok(Self::Find),
            "aggregate" => Ok(Self::Aggregate),
            "countdocuments" => Ok(Self::CountDocuments),
            "distinct" => Ok(Self::Distinct),
            "insertone" => Ok(Self::InsertOne),
            "updatemany" => Ok(Self::UpdateMany),
            "deletemany" => Ok(Self::DeleteMany),
            _ => Err(AppError::Invalid(format!(
                "Operación MongoDB no admitida: \"{name}\". Usa {OPERATIONS}."
            ))),
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Find => "find",
            Self::Aggregate => "aggregate",
            Self::CountDocuments => "countDocuments",
            Self::Distinct => "distinct",
            Self::InsertOne => "insertOne",
            Self::UpdateMany => "updateMany",
            Self::DeleteMany => "deleteMany",
        }
    }

    fn allowed_fields(self) -> &'static [&'static str] {
        match self {
            Self::Find => &[
                "operation",
                "database",
                "collection",
                "filter",
                "sort",
                "projection",
            ],
            Self::Aggregate => &["operation", "database", "collection", "pipeline"],
            Self::CountDocuments => &["operation", "database", "collection", "filter"],
            Self::Distinct => &["operation", "database", "collection", "filter", "field"],
            Self::InsertOne => &["operation", "database", "collection", "document"],
            Self::UpdateMany => &["operation", "database", "collection", "filter", "update"],
            Self::DeleteMany => &["operation", "database", "collection", "filter"],
        }
    }

    fn is_write(self) -> bool {
        matches!(self, Self::InsertOne | Self::UpdateMany | Self::DeleteMany)
    }
}

struct MongoQuery {
    operation: Operation,
    database: Option<String>,
    collection: String,
    filter: Document,
    sort: Document,
    projection: Document,
    pipeline: Vec<Document>,
    field: String,
    document: Document,
    update: Document,
}

fn invalid(message: impl Into<String>) -> AppError {
    AppError::Invalid(message.into())
}

fn document_value(value: &Value, invalid_message: &str) -> Result<Document> {
    match Bson::try_from(value.clone()) {
        Ok(Bson::Document(document)) => Ok(document),
        _ => Err(invalid(invalid_message)),
    }
}

fn optional_document(
    map: &Map<String, Value>,
    field: &str,
    invalid_message: &str,
) -> Result<Document> {
    match map.get(field) {
        None | Some(Value::Null) => Ok(Document::new()),
        Some(value @ Value::Object(_)) => document_value(value, invalid_message),
        Some(_) => Err(invalid(invalid_message)),
    }
}

fn parse_database(map: &Map<String, Value>) -> Result<Option<String>> {
    match map.get("database") {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(value)) => {
            let trimmed = value.trim();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(trimmed.to_string()))
            }
        }
        Some(_) => Err(invalid("El campo \"database\" debe ser texto.")),
    }
}

fn parse_collection(map: &Map<String, Value>) -> Result<String> {
    match map.get("collection") {
        Some(Value::String(value)) if !value.trim().is_empty() => Ok(value.trim().to_string()),
        Some(Value::String(_)) | Some(Value::Null) | None => {
            Err(invalid("Indica \"collection\" en la consulta."))
        }
        Some(_) => Err(invalid("El campo \"collection\" debe ser texto.")),
    }
}

fn parse_pipeline(map: &Map<String, Value>) -> Result<Vec<Document>> {
    match map.get("pipeline") {
        None | Some(Value::Null) => {
            Err(invalid("Indica el pipeline de agregación en \"pipeline\"."))
        }
        Some(Value::Array(stages)) => stages
            .iter()
            .map(|stage| match stage {
                Value::Object(_) => {
                    document_value(stage, "El pipeline de agregación no es BSON válido.")
                }
                _ => Err(invalid("Cada etapa del pipeline debe ser un objeto JSON.")),
            })
            .collect(),
        Some(_) => Err(invalid(
            "El pipeline de agregación debe ser una lista JSON.",
        )),
    }
}

fn parse_field(map: &Map<String, Value>) -> Result<String> {
    match map.get("field") {
        Some(Value::String(value)) if !value.trim().is_empty() => Ok(value.trim().to_string()),
        Some(Value::String(_)) | Some(Value::Null) | None => {
            Err(invalid("Indica el campo para distinct en \"field\"."))
        }
        Some(_) => Err(invalid("El campo para distinct debe ser texto.")),
    }
}

fn parse_insert_document(map: &Map<String, Value>) -> Result<Document> {
    match map.get("document") {
        None | Some(Value::Null) => Err(invalid("Indica el documento a insertar en \"document\".")),
        Some(value @ Value::Object(_)) => document_value(value, "El documento no es BSON válido."),
        Some(_) => Err(invalid("El documento a insertar debe ser un objeto JSON.")),
    }
}

fn parse_update(map: &Map<String, Value>) -> Result<Document> {
    match map.get("update") {
        None | Some(Value::Null) => Err(invalid("Indica la actualización en \"update\".")),
        Some(value @ Value::Object(entries)) => {
            if entries.is_empty() {
                return Err(invalid("La actualización no puede estar vacía."));
            }
            if entries.keys().any(|key| !key.starts_with('$')) {
                return Err(invalid(
                    "La actualización debe usar operadores como $set, $inc o $unset.",
                ));
            }
            document_value(value, "La actualización no es BSON válida.")
        }
        Some(_) => Err(invalid("La actualización debe ser un objeto JSON.")),
    }
}

fn parse_query(query: &str) -> Result<MongoQuery> {
    let value: Value =
        serde_json::from_str(query).map_err(|e| invalid(format!("JSON no válido: {e}")))?;
    let map = match value {
        Value::Object(map) => map,
        _ => return Err(invalid("La consulta MongoDB debe ser un objeto JSON.")),
    };
    let operation = match map.get("operation") {
        None | Some(Value::Null) => Operation::Find,
        Some(Value::String(name)) => Operation::parse(name)?,
        Some(_) => return Err(invalid("La operación MongoDB debe ser texto.")),
    };
    let allowed = operation.allowed_fields();
    for key in map.keys() {
        if !KNOWN_FIELDS.contains(&key.as_str()) {
            return Err(invalid(format!(
                "Campo no admitido en la consulta MongoDB: \"{key}\"."
            )));
        }
        if !allowed.contains(&key.as_str()) {
            return Err(invalid(format!(
                "El campo \"{key}\" no se usa con la operación {}.",
                operation.name()
            )));
        }
    }
    let database = parse_database(&map)?;
    let collection = parse_collection(&map)?;
    let mut parsed = MongoQuery {
        operation,
        database,
        collection,
        filter: Document::new(),
        sort: Document::new(),
        projection: Document::new(),
        pipeline: Vec::new(),
        field: String::new(),
        document: Document::new(),
        update: Document::new(),
    };
    match operation {
        Operation::Find => {
            parsed.filter = optional_document(&map, "filter", "Filtro de MongoDB no válido.")?;
            parsed.sort =
                optional_document(&map, "sort", "La ordenación de MongoDB no es válida.")?;
            parsed.projection =
                optional_document(&map, "projection", "La proyección de MongoDB no es válida.")?;
        }
        Operation::Aggregate => {
            parsed.pipeline = parse_pipeline(&map)?;
        }
        Operation::CountDocuments => {
            parsed.filter = optional_document(&map, "filter", "Filtro de MongoDB no válido.")?;
        }
        Operation::Distinct => {
            parsed.filter = optional_document(&map, "filter", "Filtro de MongoDB no válido.")?;
            parsed.field = parse_field(&map)?;
        }
        Operation::InsertOne => {
            parsed.document = parse_insert_document(&map)?;
        }
        Operation::UpdateMany => {
            parsed.filter = optional_document(&map, "filter", "Filtro de MongoDB no válido.")?;
            parsed.update = parse_update(&map)?;
        }
        Operation::DeleteMany => {
            parsed.filter = optional_document(&map, "filter", "Filtro de MongoDB no válido.")?;
        }
    }
    Ok(parsed)
}

pub struct MongoDriver {
    client: Client,
    database: String,
    read_only: bool,
    _tls_temp: Option<TempPem>,
}

fn bson_type_name(value: &Bson) -> &'static str {
    match value {
        Bson::String(_) => "string",
        Bson::Int32(_) | Bson::Int64(_) => "int",
        Bson::Double(_) => "double",
        Bson::Decimal128(_) => "decimal",
        Bson::Boolean(_) => "bool",
        Bson::ObjectId(_) => "objectId",
        Bson::DateTime(_) => "date",
        Bson::Timestamp(_) => "timestamp",
        Bson::Array(_) => "array",
        Bson::Document(_) => "object",
        Bson::Binary(_) => "binary",
        Bson::Null => "null",
        _ => "mixed",
    }
}

fn indexes_ordered<'a>(
    models: &'a [mongodb::IndexModel],
    indexes: &'a [ObjectIndex],
) -> Vec<&'a ObjectIndex> {
    models
        .iter()
        .filter_map(|model| {
            let columns: Vec<String> = model.keys.keys().cloned().collect();
            let name = model
                .options
                .as_ref()
                .and_then(|options| options.name.clone())
                .unwrap_or_else(|| columns.join("_"));
            indexes.iter().find(|index| index.name == name)
        })
        .collect()
}

fn failed(e: mongodb::error::Error) -> AppError {
    AppError::Driver(format!("MongoDB: {e}"))
}

fn changed(affected: u64) -> QueryResult {
    QueryResult::Table {
        columns: Vec::new(),
        rows: Vec::new(),
        affected,
        has_more: false,
        edit: None,
    }
}

fn bson_cell(value: Bson) -> (Cell, CellKind) {
    match value {
        Bson::Null | Bson::Undefined => (Cell::Null, CellKind::Null),
        Bson::Boolean(value) => (Cell::boolean(value), CellKind::Bool),
        Bson::Int32(value) => (Cell::number(value.to_string()), CellKind::Number),
        Bson::Int64(value) => (Cell::number(value.to_string()), CellKind::Number),
        Bson::Double(value) if value.is_finite() => {
            (Cell::number(value.to_string()), CellKind::Number)
        }
        Bson::String(value) => (Cell::text(value), CellKind::Text),
        other => {
            let json = safe_numbers(other.into_relaxed_extjson());
            (Cell::json(json.to_string()), CellKind::Json)
        }
    }
}

impl MongoDriver {
    pub fn connect(
        profile: &ConnectionProfile,
        password: Option<&str>,
        tls_key_passphrase: Option<&str>,
    ) -> Result<Self> {
        let material = TlsMaterial::load(profile, tls_key_passphrase)?;
        let mut options = ClientOptions::default();
        options.hosts = vec![ServerAddress::Tcp {
            host: profile.host.clone(),
            port: Some(profile.port),
        }];
        options.app_name = Some("NautilusDB".into());
        options.direct_connection = Some(true);
        options.server_selection_timeout = Some(Duration::from_secs(10));
        if !profile.user.is_empty() {
            let mut credential = Credential::default();
            credential.username = Some(profile.user.clone());
            credential.password = password.map(String::from);
            credential.source = Some("admin".into());
            options.credential = Some(credential);
        }
        let mut temp = None;
        if matches!(profile.ssl_mode, SslMode::Require | SslMode::VerifyFull) {
            let mut tls = TlsOptions::default();
            tls.allow_invalid_certificates = Some(profile.ssl_mode == SslMode::Require);
            if let Some(ca_path) = material.ca_path {
                tls.ca_file_path = Some(ca_path);
            }
            if let (Some(cert), Some(key)) = (&material.client_cert_pem, &material.client_key_pem) {
                let file = TempPem::combined(cert, key)?;
                tls.cert_key_file_path = Some(file.path().to_path_buf());
                temp = Some(file);
            }
            options.tls = Some(Tls::Enabled(tls));
        }
        Ok(Self {
            client: Client::with_options(options).map_err(failed)?,
            database: profile.database.clone(),
            read_only: profile.read_only,
            _tls_temp: temp,
        })
    }

    fn resolve_database(&self, database: &str) -> Result<String> {
        let name = if database.is_empty() {
            self.database.clone()
        } else {
            database.to_string()
        };
        if name.is_empty() {
            return Err(AppError::Invalid(
                "Indica \"database\" en la consulta.".into(),
            ));
        }
        Ok(name)
    }

    fn ensure_writable(&self, operation: Operation) -> Result<()> {
        if self.read_only && operation.is_write() {
            return Err(AppError::ReadOnly(
                "El perfil está en modo solo lectura; la edición está deshabilitada.".into(),
            ));
        }
        Ok(())
    }
    async fn kill_operation(&self, comment: &str) {
        let admin = self.client.database("admin");
        let pipeline = doc! {
            "aggregate": 1,
            "cursor": {},
            "pipeline": [
                {"$currentOp": {"allUsers": true, "idleSessions": true, "localOps": true}},
                {"$match": {"command.comment": comment}},
                {"$project": {"_id": 0, "opid": 1}}
            ]
        };
        let Ok(response) = admin.run_command(pipeline).await else {
            return;
        };
        let Some(batch) = response
            .get_document("cursor")
            .ok()
            .and_then(|cursor| cursor.get_array("firstBatch").ok())
        else {
            return;
        };
        for item in batch {
            let Some(id) = item
                .as_document()
                .and_then(|document| document.get("opid"))
                .and_then(|value| value.as_i64())
            else {
                continue;
            };
            let _ = admin.run_command(doc! {"killOp": 1, "op": id}).await;
        }
    }

    async fn execute_mongo_query(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
        ctx: &QueryContext,
        comment: Option<Bson>,
    ) -> Result<QueryResult> {
        ctx.check()?;
        let query = parse_query(query)?;
        self.ensure_writable(query.operation)?;
        let database = self.resolve_database(query.database.as_deref().unwrap_or(""))?;
        let collection = self
            .client
            .database(&database)
            .collection::<Document>(&query.collection);
        let skip = page.saturating_mul(page_size) as u64;
        match query.operation {
            Operation::Find => {
                let mut action = collection
                    .find(query.filter)
                    .sort(query.sort)
                    .projection(query.projection)
                    .skip(skip)
                    .limit(page_size as i64 + 1);
                if let Some(timeout) = ctx.timeout() {
                    action = action.max_time(timeout);
                }
                if let Some(comment) = comment {
                    action = action.comment(comment);
                }
                let cursor = action.await.map_err(failed)?;
                let found: Vec<Document> = cursor.try_collect().await.map_err(failed)?;
                let (documents, has_more) = documents_from(found, page_size);
                Ok(QueryResult::Documents {
                    documents,
                    has_more,
                    edit: Some(DocumentEdit::Mongo {
                        database,
                        collection: query.collection,
                    }),
                })
            }
            Operation::Aggregate => {
                let mut pipeline = query.pipeline;
                if skip > 0 {
                    pipeline.push(doc! { "$skip": skip as i64 });
                }
                pipeline.push(doc! { "$limit": page_size as i64 + 1 });
                let mut action = collection.aggregate(pipeline);
                if let Some(timeout) = ctx.timeout() {
                    action = action.max_time(timeout);
                }
                if let Some(comment) = comment {
                    action = action.comment(comment);
                }
                let cursor = action.await.map_err(failed)?;
                let found: Vec<Document> = cursor.try_collect().await.map_err(failed)?;
                let (documents, has_more) = documents_from(found, page_size);
                Ok(QueryResult::Documents {
                    documents,
                    has_more,
                    edit: None,
                })
            }
            Operation::CountDocuments => {
                let mut action = collection.count_documents(query.filter);
                if let Some(timeout) = ctx.timeout() {
                    action = action.max_time(timeout);
                }
                if let Some(comment) = comment {
                    action = action.comment(comment);
                }
                let count = action.await.map_err(failed)?;
                Ok(QueryResult::Table {
                    columns: vec![ColumnMeta::new("count", "int64", CellKind::Number)],
                    rows: vec![vec![Cell::number(count.to_string())]],
                    affected: 0,
                    has_more: false,
                    edit: None,
                })
            }
            Operation::Distinct => {
                let mut action = collection.distinct(&query.field, query.filter);
                if let Some(timeout) = ctx.timeout() {
                    action = action.max_time(timeout);
                }
                if let Some(comment) = comment {
                    action = action.comment(comment);
                }
                let values = action.await.map_err(failed)?;
                let all: Vec<(Cell, CellKind)> = values.into_iter().map(bson_cell).collect();
                let kind = all.first().map(|(_, kind)| *kind).unwrap_or(CellKind::Text);
                let start = page.saturating_mul(page_size);
                let has_more = all.len() > start.saturating_add(page_size);
                let rows = all
                    .into_iter()
                    .skip(start)
                    .take(page_size)
                    .map(|(cell, _)| vec![cell])
                    .collect();
                Ok(QueryResult::Table {
                    columns: vec![ColumnMeta::new(query.field, "mixed", kind)],
                    rows,
                    affected: 0,
                    has_more,
                    edit: None,
                })
            }
            Operation::InsertOne => {
                collection
                    .insert_one(query.document)
                    .await
                    .map_err(failed)?;
                Ok(changed(1))
            }
            Operation::UpdateMany => {
                let result = collection
                    .update_many(query.filter, query.update)
                    .await
                    .map_err(failed)?;
                Ok(changed(result.modified_count))
            }
            Operation::DeleteMany => {
                let result = collection.delete_many(query.filter).await.map_err(failed)?;
                Ok(changed(result.deleted_count))
            }
        }
    }
}

fn check_collection(collection: &str) -> Result<()> {
    if collection.trim().is_empty() {
        return Err(AppError::Invalid("Indica la colección a editar.".into()));
    }
    Ok(())
}

fn parse_bson(text: &str) -> Result<Bson> {
    let value: Value = serde_json::from_str(text)
        .map_err(|e| AppError::Invalid(format!("JSON no válido: {e}")))?;
    Bson::try_from(value).map_err(|_| AppError::Invalid("Valor BSON no válido.".into()))
}

fn parse_document(text: &str) -> Result<Document> {
    match parse_bson(text)? {
        Bson::Document(document) => Ok(document),
        _ => Err(AppError::Invalid(
            "El documento debe ser un objeto JSON.".into(),
        )),
    }
}

fn documents_from(found: Vec<Document>, page_size: usize) -> (Vec<Value>, bool) {
    let has_more = found.len() > page_size;
    let documents = found
        .into_iter()
        .take(page_size)
        .map(|d| safe_numbers(Bson::Document(d).into_relaxed_extjson()))
        .collect();
    (documents, has_more)
}

#[async_trait]
impl DatabaseDriver for MongoDriver {
    fn engine(&self) -> Engine {
        Engine::Mongodb
    }

    async fn ping(&self) -> Result<()> {
        let name = if self.database.is_empty() {
            "admin"
        } else {
            &self.database
        };
        self.client
            .database(name)
            .run_command(doc! { "ping": 1 })
            .await
            .map_err(failed)?;
        Ok(())
    }

    async fn list_objects(&self) -> Result<Vec<DbObject>> {
        let schemas = self.list_schemas().await?;
        let mut objects = Vec::new();
        for db in schemas {
            objects.extend(self.list_objects_in_schema(&db).await?);
        }
        Ok(objects)
    }

    async fn list_schemas(&self) -> Result<Vec<String>> {
        let databases = if self.database.is_empty() {
            self.client.list_database_names().await.map_err(failed)?
        } else {
            vec![self.database.clone()]
        };
        let mut databases: Vec<String> = databases
            .into_iter()
            .filter(|db| {
                !(self.database.is_empty() && ["admin", "local", "config"].contains(&db.as_str()))
            })
            .collect();
        databases.sort();
        Ok(databases)
    }

    async fn list_objects_in_schema(&self, schema: &str) -> Result<Vec<DbObject>> {
        let mut names = self
            .client
            .database(schema)
            .list_collection_names()
            .await
            .map_err(failed)?;
        names.sort();
        Ok(names
            .into_iter()
            .map(|name| DbObject {
                schema: schema.to_string(),
                name,
                kind: "collection".into(),
            })
            .collect())
    }

    async fn describe_object(&self, schema: &str, name: &str) -> Result<ObjectDetail> {
        let database = self.client.database(schema);
        let names = database.list_collection_names().await.map_err(failed)?;
        if !names.iter().any(|item| item == name) {
            return Err(AppError::Invalid(format!(
                "No se encontró la colección \"{name}\"."
            )));
        }
        let collection = database.collection::<Document>(name);
        let models: Vec<mongodb::IndexModel> = collection
            .list_indexes()
            .await
            .map_err(failed)?
            .try_collect()
            .await
            .map_err(failed)?;
        let sample = collection.find_one(doc! {}).await.map_err(failed)?;

        let mut indexes = Vec::with_capacity(models.len());
        for model in &models {
            let columns: Vec<String> = model.keys.keys().cloned().collect();
            let options = model.options.as_ref();
            let index_name = options
                .and_then(|options| options.name.clone())
                .unwrap_or_else(|| columns.join("_"));
            let primary = index_name == "_id_";
            let unique = primary || options.and_then(|options| options.unique).unwrap_or(false);
            let definition = serde_json::to_string_pretty(model).ok();
            indexes.push(ObjectIndex {
                name: index_name,
                columns,
                unique,
                primary,
                definition,
            });
        }
        indexes.sort_by(|a, b| b.primary.cmp(&a.primary).then_with(|| a.name.cmp(&b.name)));

        let mut field_names: Vec<String> = vec!["_id".into()];
        if let Some(document) = &sample {
            for key in document.keys() {
                if key != "_id" && !field_names.contains(key) {
                    field_names.push(key.clone());
                }
            }
        }
        for index in &indexes {
            for column in &index.columns {
                if !field_names.contains(column) {
                    field_names.push(column.clone());
                }
            }
        }
        let columns = field_names
            .into_iter()
            .map(|field| {
                let value = sample
                    .as_ref()
                    .and_then(|document| document.get(&field))
                    .or_else(|| models.iter().find_map(|model| model.keys.get(&field)));
                let is_id = field == "_id";
                ObjectColumn {
                    name: field,
                    type_name: value
                        .map(bson_type_name)
                        .unwrap_or(if is_id { "objectId" } else { "mixed" })
                        .into(),
                    nullable: !is_id,
                    default_value: None,
                    primary_key: is_id,
                    identity: false,
                    references: None,
                }
            })
            .collect();

        let escaped = name.replace('"', "\\\"");
        let mut ddl = format!("db.createCollection(\"{escaped}\");");
        for (model, index) in models.iter().zip(indexes_ordered(&models, &indexes)) {
            let keys = serde_json::to_string(&model.keys).unwrap_or_else(|_| "{}".into());
            let mut opts = Vec::new();
            opts.push(format!("\"name\": \"{}\"", index.name.replace('"', "\\\"")));
            if index.unique && !index.primary {
                opts.push("\"unique\": true".into());
            }
            if let Some(options) = &model.options {
                if options.sparse == Some(true) {
                    opts.push("\"sparse\": true".into());
                }
            }
            ddl.push_str(&format!(
                "\ndb.{escaped}.createIndex({keys}, {{ {} }});",
                opts.join(", ")
            ));
        }
        Ok(ObjectDetail {
            schema: schema.to_string(),
            name: name.to_string(),
            kind: "collection".into(),
            object_type: Some("collection".into()),
            columns,
            indexes,
            foreign_keys: Vec::new(),
            ddl,
        })
    }

    async fn execute_query(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
    ) -> Result<QueryResult> {
        self.execute_query_with(query, page, page_size, &QueryContext::unbounded())
            .await
    }

    async fn execute_query_with(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
        ctx: &QueryContext,
    ) -> Result<QueryResult> {
        ctx.check()?;
        let comment = if ctx.id().is_empty() {
            None
        } else {
            Some(Bson::String(format!("nautilusdb:{}", ctx.id())))
        };
        let comment_for_cancel = comment
            .as_ref()
            .and_then(|value| value.as_str())
            .map(str::to_string);
        let work = self.execute_mongo_query(query, page, page_size, ctx, comment);
        tokio::pin!(work);
        let result = tokio::select! {
            biased;
            result = &mut work => result,
            _ = ctx.cancelled() => {
                if let Some(comment) = comment_for_cancel.as_deref() {
                    self.kill_operation(comment).await;
                }
                Err(ctx.error())
            }
        };
        match result {
            Ok(result) => Ok(result),
            Err(_) if ctx.is_cancelled() => Err(ctx.error()),
            Err(AppError::Driver(message))
                if message.to_ascii_lowercase().contains("maxtime")
                    || message.to_ascii_lowercase().contains("exceeded time limit") =>
            {
                Err(AppError::Timeout(format!(
                    "La consulta superó los {} segundos.",
                    ctx.timeout().map(|timeout| timeout.as_secs()).unwrap_or(60)
                )))
            }
            Err(error) => Err(error),
        }
    }

    async fn default_query(&self, schema: &str, name: &str) -> Result<String> {
        Ok(format!(
            "{{\n  \"operation\": \"find\",\n  \"database\": {},\n  \"collection\": {},\n  \"filter\": {{}}\n}}",
            json!(schema),
            json!(name)
        ))
    }

    async fn insert_document(
        &self,
        database: &str,
        collection: &str,
        document: &str,
    ) -> Result<u64> {
        let database = self.resolve_database(database)?;
        check_collection(collection)?;
        let document = parse_document(document)?;
        self.client
            .database(&database)
            .collection::<Document>(collection)
            .insert_one(document)
            .await
            .map_err(failed)?;
        Ok(1)
    }

    async fn update_document(
        &self,
        database: &str,
        collection: &str,
        id: &str,
        document: &str,
    ) -> Result<u64> {
        let database = self.resolve_database(database)?;
        check_collection(collection)?;
        let id = parse_bson(id)?;
        let mut changes = parse_document(document)?;
        changes.remove("_id");
        if changes.is_empty() {
            return Err(AppError::Invalid(
                "No hay cambios que guardar en el documento.".into(),
            ));
        }
        let result = self
            .client
            .database(&database)
            .collection::<Document>(collection)
            .update_one(doc! { "_id": id }, doc! { "$set": changes })
            .await
            .map_err(failed)?;
        Ok(result.modified_count)
    }

    async fn delete_document(&self, database: &str, collection: &str, id: &str) -> Result<u64> {
        let database = self.resolve_database(database)?;
        check_collection(collection)?;
        let id = parse_bson(id)?;
        let result = self
            .client
            .database(&database)
            .collection::<Document>(collection)
            .delete_one(doc! { "_id": id })
            .await
            .map_err(failed)?;
        Ok(result.deleted_count)
    }

    async fn disconnect(&self) {
        self.client.clone().shutdown().await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn error(query: &str) -> String {
        match parse_query(query) {
            Err(AppError::Invalid(message)) => message,
            Err(other) => panic!("se esperaba error de validación: {other:?}"),
            Ok(_) => panic!("la consulta debió rechazarse: {query}"),
        }
    }

    #[test]
    fn find_es_la_operacion_por_defecto() {
        let query = parse_query(
            r#"{"database":"shop","collection":"pedidos","filter":{"estado":"pagado"},"sort":{"total":-1},"projection":{"_id":0}}"#,
        )
        .unwrap();
        assert_eq!(query.operation, Operation::Find);
        assert_eq!(query.database.as_deref(), Some("shop"));
        assert_eq!(query.collection, "pedidos");
        assert!(query.filter.contains_key("estado"));
        assert!(query.sort.contains_key("total"));
        assert!(query.projection.contains_key("_id"));

        let explicit = parse_query(r#"{"operation":"find","collection":"pedidos"}"#).unwrap();
        assert_eq!(explicit.operation, Operation::Find);
        assert!(explicit.filter.is_empty());
    }

    #[test]
    fn valida_operaciones_y_campos() {
        assert_eq!(
            error(r#"{"operation":"drop","collection":"pedidos"}"#),
            "Operación MongoDB no admitida: \"drop\". Usa find, aggregate, countDocuments, distinct, insertOne, updateMany o deleteMany."
        );
        assert_eq!(
            error(r#"{"operation":7,"collection":"pedidos"}"#),
            "La operación MongoDB debe ser texto."
        );
        assert_eq!(
            error(r#"{"operation":"find","collection":"pedidos","pipeline":[]}"#),
            "El campo \"pipeline\" no se usa con la operación find."
        );
        assert_eq!(
            error(r#"{"collection":"pedidos","desconocido":1}"#),
            "Campo no admitido en la consulta MongoDB: \"desconocido\"."
        );
        assert_eq!(
            error(r#"{"database":"shop"}"#),
            "Indica \"collection\" en la consulta."
        );
        assert_eq!(
            error(r#"{"collection":""}"#),
            "Indica \"collection\" en la consulta."
        );
        assert_eq!(
            error(r#"{"collection":5}"#),
            "El campo \"collection\" debe ser texto."
        );
        assert_eq!(
            error(r#"{"collection":"pedidos","database":5}"#),
            "El campo \"database\" debe ser texto."
        );
        assert_eq!(error("[]"), "La consulta MongoDB debe ser un objeto JSON.");
        assert!(error("{").starts_with("JSON no válido: "));
    }

    #[test]
    fn valida_cada_operacion() {
        let aggregate = parse_query(
            r#"{"operation":"aggregate","collection":"pedidos","pipeline":[{"$match":{"estado":"pagado"}},{"$count":"total"}]}"#,
        )
        .unwrap();
        assert_eq!(aggregate.operation, Operation::Aggregate);
        assert_eq!(aggregate.pipeline.len(), 2);
        assert_eq!(
            error(r#"{"operation":"aggregate","collection":"pedidos"}"#),
            "Indica el pipeline de agregación en \"pipeline\"."
        );
        assert_eq!(
            error(r#"{"operation":"aggregate","collection":"pedidos","pipeline":{}}"#),
            "El pipeline de agregación debe ser una lista JSON."
        );
        assert_eq!(
            error(r#"{"operation":"aggregate","collection":"pedidos","pipeline":[1]}"#),
            "Cada etapa del pipeline debe ser un objeto JSON."
        );

        let distinct = parse_query(
            r#"{"operation":"distinct","collection":"pedidos","field":"estado","filter":{"total":{"$gt":10}}}"#,
        )
        .unwrap();
        assert_eq!(distinct.operation, Operation::Distinct);
        assert_eq!(distinct.field, "estado");
        assert_eq!(
            error(r#"{"operation":"distinct","collection":"pedidos"}"#),
            "Indica el campo para distinct en \"field\"."
        );
        assert_eq!(
            error(r#"{"operation":"distinct","collection":"pedidos","field":3}"#),
            "El campo para distinct debe ser texto."
        );

        let insert = parse_query(
            r#"{"operation":"insertOne","collection":"pedidos","document":{"cliente":"Ana"}}"#,
        )
        .unwrap();
        assert_eq!(insert.operation, Operation::InsertOne);
        assert!(insert.document.contains_key("cliente"));
        assert_eq!(
            error(r#"{"operation":"insertOne","collection":"pedidos"}"#),
            "Indica el documento a insertar en \"document\"."
        );
        assert_eq!(
            error(r#"{"operation":"insertOne","collection":"pedidos","document":[]}"#),
            "El documento a insertar debe ser un objeto JSON."
        );

        let update = parse_query(
            r#"{"operation":"updateMany","collection":"pedidos","filter":{"cliente":"Ana"},"update":{"$set":{"estado":"pagado"}}}"#,
        )
        .unwrap();
        assert_eq!(update.operation, Operation::UpdateMany);
        assert!(update.update.contains_key("$set"));
        assert_eq!(
            error(r#"{"operation":"updateMany","collection":"pedidos"}"#),
            "Indica la actualización en \"update\"."
        );
        assert_eq!(
            error(r#"{"operation":"updateMany","collection":"pedidos","update":{}}"#),
            "La actualización no puede estar vacía."
        );
        assert_eq!(
            error(
                r#"{"operation":"updateMany","collection":"pedidos","update":{"estado":"pagado"}}"#
            ),
            "La actualización debe usar operadores como $set, $inc o $unset."
        );
        assert_eq!(
            error(r#"{"operation":"updateMany","collection":"pedidos","update":[]}"#),
            "La actualización debe ser un objeto JSON."
        );

        let delete = parse_query(
            r#"{"operation":"deleteMany","collection":"pedidos","filter":{"estado":"pagado"}}"#,
        )
        .unwrap();
        assert_eq!(delete.operation, Operation::DeleteMany);
        assert!(delete.filter.contains_key("estado"));

        assert_eq!(
            error(r#"{"collection":"pedidos","filter":[]}"#),
            "Filtro de MongoDB no válido."
        );
        assert_eq!(
            error(r#"{"collection":"pedidos","sort":[]}"#),
            "La ordenación de MongoDB no es válida."
        );
        assert_eq!(
            error(r#"{"collection":"pedidos","projection":[]}"#),
            "La proyección de MongoDB no es válida."
        );
    }
}
