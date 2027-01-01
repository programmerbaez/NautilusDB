#!/usr/bin/env bash
# Genera la clave ed25519 efímera del cliente para las pruebas de integración SSH.
set -euo pipefail
dir="${1:?Uso: ssh-keys.sh DIRECTORIO}"
mkdir -p "$dir"
if [ ! -f "$dir/client_ed25519" ]; then
  ssh-keygen -q -t ed25519 -N '' -C 'nautilusdb-ssh-it' -f "$dir/client_ed25519"
fi
