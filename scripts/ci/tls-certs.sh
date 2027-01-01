#!/usr/bin/env bash
set -euo pipefail

DIR="${1:-$PWD/tls-certs}"
PASS="${NAUTILUSDB_TLS_PASSPHRASE:-nautilus-tls-test}"

rm -rf "$DIR"
mkdir -p "$DIR"
cd "$DIR"

openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 2 \
  -subj "/CN=NautilusDB Test CA" >/dev/null 2>&1
chmod 600 ca.key
chmod 644 ca.crt

cat > server.ext <<'EXT'
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:localhost,IP:127.0.0.1
EXT
openssl req -newkey rsa:2048 -nodes -keyout server.key -out server.csr \
  -subj "/CN=localhost" >/dev/null 2>&1
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out server.crt -days 2 -extfile server.ext >/dev/null 2>&1
chmod 600 server.key
chmod 644 server.crt
cp server.key server-other.key
chmod 644 server-other.key
cat server.crt server.key > mongo-server.pem
chmod 600 mongo-server.pem

cat > client.ext <<'EXT'
basicConstraints=CA:FALSE
keyUsage=digitalSignature
extendedKeyUsage=clientAuth
EXT
openssl req -newkey rsa:2048 -nodes -keyout client-plain.key -out client.csr \
  -subj "/CN=nautilusdb-client" >/dev/null 2>&1
openssl x509 -req -in client.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out client.crt -days 2 -extfile client.ext >/dev/null 2>&1
openssl pkcs8 -topk8 -in client-plain.key -out client-encrypted.key \
  -v2 aes-256-cbc -passout "pass:$PASS" >/dev/null 2>&1
chmod 600 client-plain.key client-encrypted.key
chmod 644 client.crt

cat > pg_hba.conf <<'HBA'
local all all trust
hostssl all ca_user 0.0.0.0/0 scram-sha-256
hostssl all mtls_user 0.0.0.0/0 scram-sha-256 clientcert=verify-ca
HBA

cat > init-pg.sql <<'SQL'
CREATE ROLE ca_user LOGIN PASSWORD 'cappass';
CREATE ROLE mtls_user LOGIN PASSWORD 'mtlspass';
SQL

cat > init-mysql.sql <<'SQL'
CREATE USER 'ca_user'@'%' IDENTIFIED BY 'cappass';
CREATE USER 'mtls_user'@'%' IDENTIFIED BY 'mtlspass' REQUIRE X509;
GRANT SELECT ON *.* TO 'ca_user'@'%';
GRANT SELECT ON *.* TO 'mtls_user'@'%';
FLUSH PRIVILEGES;
SQL

chmod 644 pg_hba.conf init-pg.sql init-mysql.sql server.ext client.ext
echo "Certificados TLS de prueba generados en $DIR"
