#!/usr/bin/env bash
set -euo pipefail

missing=()
[ -n "${APPLE_CERTIFICATE:-}" ] || missing+=("APPLE_CERTIFICATE")
[ -n "${APPLE_CERTIFICATE_PASSWORD:-}" ] || missing+=("APPLE_CERTIFICATE_PASSWORD")
[ -n "${APPLE_ID:-}" ] || missing+=("APPLE_ID")
[ -n "${APPLE_PASSWORD:-}" ] || missing+=("APPLE_PASSWORD")
[ -n "${APPLE_TEAM_ID:-}" ] || missing+=("APPLE_TEAM_ID")

if [ "${#missing[@]}" -gt 0 ]; then
  if [ "${ALLOW_UNSIGNED:-}" = "true" ]; then
    echo "::warning title=Firma macOS omitida::Faltan secretos (${missing[*]}); se generará un build ad-hoc sin notarizar porque ALLOW_UNSIGNED_RELEASE=true."
    echo "args=${BASE_ARGS:-}" >> "$GITHUB_OUTPUT"
    echo "signed=false" >> "$GITHUB_OUTPUT"
    exit 0
  fi
  echo "::error title=Secretos de firma macOS faltantes::Faltan: ${missing[*]}. Configura los secretos en Settings > Secrets and variables > Actions, o define la variable ALLOW_UNSIGNED_RELEASE=true para publicar sin firmar."
  exit 1
fi

CERT_FILE="$RUNNER_TEMP/certificate.p12"
KEYCHAIN="$RUNNER_TEMP/build.keychain-db"
KEYCHAIN_PASSWORD="${KEYCHAIN_PASSWORD:-$(openssl rand -base64 24)}"

printf '%s' "$APPLE_CERTIFICATE" | base64 --decode > "$CERT_FILE"
security create-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security set-keychain-settings -t 3600 -u "$KEYCHAIN"
security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security import "$CERT_FILE" -k "$KEYCHAIN" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign -T /usr/bin/security
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KEYCHAIN_PASSWORD" "$KEYCHAIN" >/dev/null

IDENTITIES=$(security find-identity -v -p codesigning "$KEYCHAIN" | sed -n 's/.*"\(.*\)".*/\1/p')
if [ -n "${APPLE_SIGNING_IDENTITY:-}" ] && printf '%s\n' "$IDENTITIES" | grep -Fq "$APPLE_SIGNING_IDENTITY"; then
  IDENTITY="$APPLE_SIGNING_IDENTITY"
else
  IDENTITY=$(printf '%s\n' "$IDENTITIES" | grep -E 'Developer ID Application|Apple Distribution' | head -n1 || true)
  [ -n "$IDENTITY" ] || IDENTITY=$(printf '%s\n' "$IDENTITIES" | head -n1 || true)
fi
if [ -z "$IDENTITY" ]; then
  echo "::error title=Certificado macOS inválido::No se encontró una identidad de firma en el archivo .p12 importado."
  exit 1
fi
echo "Identidad de firma macOS: $IDENTITY"

EXISTING_KEYCHAINS=$(security list-keychains -d user | tr -d '"' | tr '\n' ' ')
# shellcheck disable=SC2086
security list-keychains -d user -s "$KEYCHAIN" $EXISTING_KEYCHAINS

append_env() {
  local name="$1" value="$2"
  local delimiter="__NAUTILUS_${name}_EOF__"
  {
    echo "${name}<<${delimiter}"
    printf '%s\n' "$value"
    echo "${delimiter}"
  } >> "$GITHUB_ENV"
}

# Se exportan solo cuando hay firma real; así los builds sin firmar no reciben
# variables vacías que Tauri interpretaría como credenciales presentes.
append_env APPLE_CERTIFICATE "$APPLE_CERTIFICATE"
append_env APPLE_CERTIFICATE_PASSWORD "$APPLE_CERTIFICATE_PASSWORD"
append_env APPLE_ID "$APPLE_ID"
append_env APPLE_PASSWORD "$APPLE_PASSWORD"
append_env APPLE_TEAM_ID "$APPLE_TEAM_ID"
append_env APPLE_SIGNING_IDENTITY "$IDENTITY"

cat > src-tauri/tauri.signing.macos.json <<EOF
{"bundle":{"macOS":{"signingIdentity":"$IDENTITY"}}}
EOF
echo "args=${BASE_ARGS:-} --config src-tauri/tauri.signing.macos.json" >> "$GITHUB_OUTPUT"
echo "signed=true" >> "$GITHUB_OUTPUT"
