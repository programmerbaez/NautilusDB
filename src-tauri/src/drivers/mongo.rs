use std::time::Duration;

use async_trait::async_trait;
use futures_util::TryStreamExt;
use mongodb::{
    bson::{doc, Bson, Document},
    options::{ClientOptions, Credential, ServerAddress, Tls, TlsOptions},
    Client,
};
use serde::Deserialize;
use serde_json::{json, Map, Value};

use super::{DatabaseDriver, DbObject};
use crate::{
    edit::DocumentEdit,
    error::{AppError, Result},
    profiles::{ConnectionProfile, Engine, SslMode},
    query::{safe_numbers, QueryResult},
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Find {
    database: Option<String>,
    collection: String,
    #[serde(default)]
    filter: Map<String, Value>,
    #[serde(default)]
    sort: Map<String, Value>,
    #[serde(default)]
    projection: Map<String, Value>,
}

fn document(map: Map<String, Value>) -> Result<Document> {
    match Bson::try_from(Value::Object(map)) {
        Ok(Bson::Document(document)) => Ok(document),
        _ => Err(AppError::Invalid("Filtro de MongoDB no válido.".into())),
    }
}

pub struct MongoDriver {
    client: Client,
    database: String,
}

fn failed(e: mongodb::error::Error) -> AppError {
    AppError::Driver(format!("MongoDB: {e}"))
}

impl MongoDriver {
    pub fn connect(profile: &ConnectionProfile, password: Option<&str>) -> Result<Self> {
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
        if matches!(profile.ssl_mode, SslMode::Require | SslMode::VerifyFull) {
            let mut tls = TlsOptions::default();
            tls.allow_invalid_certificates = Some(profile.ssl_mode == SslMode::Require);
            options.tls = Some(Tls::Enabled(tls));
        }
        Ok(Self {
            client: Client::with_options(options).map_err(failed)?,
            database: profile.database.clone(),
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
        let databases = if self.database.is_empty() {
            self.client.list_database_names().await.map_err(failed)?
        } else {
            vec![self.database.clone()]
        };
        let mut objects = Vec::new();
        for db in databases {
            if self.database.is_empty() && ["admin", "local", "config"].contains(&db.as_str()) {
                continue;
            }
            let mut names = self
                .client
                .database(&db)
                .list_collection_names()
                .await
                .map_err(failed)?;
            names.sort();
            objects.extend(names.into_iter().map(|name| DbObject {
                schema: db.clone(),
                name,
                kind: "collection".into(),
            }));
        }
        Ok(objects)
    }

    async fn execute_query(
        &self,
        query: &str,
        page: usize,
        page_size: usize,
    ) -> Result<QueryResult> {
        let find: Find = serde_json::from_str(query)
            .map_err(|e| AppError::Invalid(format!("JSON no válido: {e}")))?;
        let database = find.database.unwrap_or_else(|| self.database.clone());
        if database.is_empty() {
            return Err(AppError::Invalid(
                "Indica \"database\" en la consulta.".into(),
            ));
        }
        let cursor = self
            .client
            .database(&database)
            .collection::<Document>(&find.collection)
            .find(document(find.filter)?)
            .sort(document(find.sort)?)
            .projection(document(find.projection)?)
            .skip(page.saturating_mul(page_size) as u64)
            .limit(page_size as i64 + 1)
            .await
            .map_err(failed)?;
        let found: Vec<Document> = cursor.try_collect().await.map_err(failed)?;
        let has_more = found.len() > page_size;
        let documents = found
            .into_iter()
            .take(page_size)
            .map(|d| safe_numbers(Bson::Document(d).into_relaxed_extjson()))
            .collect();
        Ok(QueryResult::Documents {
            documents,
            has_more,
            edit: Some(DocumentEdit::Mongo {
                database,
                collection: find.collection.clone(),
            }),
        })
    }

    async fn default_query(&self, schema: &str, name: &str) -> Result<String> {
        Ok(format!(
            "{{\n  \"database\": {},\n  \"collection\": {},\n  \"filter\": {{}}\n}}",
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
