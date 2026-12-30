use std::{collections::BTreeSet, time::Duration};

use async_trait::async_trait;
use redis::{
    aio::MultiplexedConnection, AsyncConnectionConfig, Client, ConnectionAddr,
    IntoConnectionInfo, RedisConnectionInfo,
};

use super::{DatabaseDriver, DbObject};
use crate::{
    error::{AppError, Result},
    profiles::{ConnectionProfile, SslMode},
};

const MAX_KEYS: usize = 500;

pub struct RedisDriver {
    connection: MultiplexedConnection,
    db: i64,
}

fn failed(e: redis::RedisError) -> AppError {
    AppError::Driver(format!("Redis: {e}"))
}

impl RedisDriver {
    pub async fn connect(profile: &ConnectionProfile, password: Option<&str>) -> Result<Self> {
        let db = match profile.database.trim() {
            "" => 0,
            text => text
                .parse()
                .map_err(|_| AppError::Invalid("La base de Redis es un número.".into()))?,
        };
        let (host, port) = (profile.host.clone(), profile.port);
        let address = match profile.ssl_mode {
            SslMode::Require | SslMode::VerifyFull => ConnectionAddr::TcpTls {
                host,
                port,
                insecure: profile.ssl_mode == SslMode::Require,
                tls_params: None,
            },
            _ => ConnectionAddr::Tcp(host, port),
        };
        let mut auth = RedisConnectionInfo::default().set_db(db);
        if !profile.user.is_empty() {
            auth = auth.set_username(&profile.user);
        }
        if let Some(password) = password {
            auth = auth.set_password(password);
        }
        let info = address.into_connection_info().map_err(failed)?.set_redis_settings(auth);
        let config = AsyncConnectionConfig::new()
            .set_connection_timeout(Some(Duration::from_secs(10)))
            .set_response_timeout(Some(Duration::from_secs(10)));
        let connection = Client::open(info)
            .map_err(failed)?
            .get_multiplexed_async_connection_with_config(&config)
            .await
            .map_err(failed)?;
        Ok(Self { connection, db })
    }
}

#[async_trait]
impl DatabaseDriver for RedisDriver {
    async fn ping(&self) -> Result<()> {
        redis::cmd("PING")
            .query_async::<()>(&mut self.connection.clone())
            .await
            .map_err(failed)
    }

    /// Usa SCAN (nunca KEYS) y se detiene al reunir unas 500 claves.
    async fn list_objects(&self) -> Result<Vec<DbObject>> {
        let mut connection = self.connection.clone();
        let mut keys = BTreeSet::new();
        let mut cursor = 0u64;
        for _ in 0..1000 {
            let (next, batch): (u64, Vec<Vec<u8>>) = redis::cmd("SCAN")
                .arg(cursor)
                .arg("COUNT")
                .arg(200)
                .query_async(&mut connection)
                .await
                .map_err(failed)?;
            keys.extend(batch.iter().map(|k| String::from_utf8_lossy(k).into_owned()));
            cursor = next;
            if cursor == 0 || keys.len() >= MAX_KEYS {
                break;
            }
        }
        let partial = cursor != 0 || keys.len() > MAX_KEYS;
        let schema = format!("db{}", self.db);
        let object = |name: String, kind: &str| DbObject {
            schema: schema.clone(),
            name,
            kind: kind.into(),
        };
        let mut objects: Vec<_> = keys
            .into_iter()
            .take(MAX_KEYS)
            .map(|k| object(k, "key"))
            .collect();
        if partial {
            objects.push(object("… hay más claves".into(), "notice"));
        }
        Ok(objects)
    }

    async fn disconnect(&self) {}
}
