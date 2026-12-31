#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const json = (path) => JSON.parse(read(path));
const PLACEHOLDER = 'REEMPLAZAR_CON_CLAVE_PUBLICA';

function versions() {
  return {
    package: json('package.json').version,
    cargo: read('src-tauri/Cargo.toml').match(/^\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m)?.[1],
    tauri: json('src-tauri/tauri.conf.json').version
  };
}

function check() {
  const found = versions();
  const errors = [];
  for (const [name, version] of Object.entries(found)) {
    if (!version) errors.push(`No se encontró la versión en ${name}.`);
  }
  const unique = new Set(Object.values(found).filter(Boolean));
  if (unique.size > 1) {
    errors.push(
      `Las versiones no coinciden: package.json=${found.package}, Cargo.toml=${found.cargo}, tauri.conf.json=${found.tauri}.`
    );
  }
  const version = found.package;
  const refName = process.env.GITHUB_REF_NAME || '';
  if (process.env.GITHUB_REF_TYPE === 'tag' && refName && refName !== `v${version}`) {
    errors.push(`La etiqueta ${refName} no coincide con la versión v${version}.`);
  }

  const config = json('src-tauri/tauri.conf.json');
  const updater = config.plugins?.updater;
  if (!updater?.pubkey || updater.pubkey.includes(PLACEHOLDER)) {
    errors.push(
      'Falta la clave pública del actualizador: configura plugins.updater.pubkey en src-tauri/tauri.conf.json con la salida de `npm run tauri signer generate -- -w ~/.tauri/nautilusdb.key`.'
    );
  }
  if (!Array.isArray(updater?.endpoints) || updater.endpoints.length === 0) {
    errors.push('Falta el endpoint del actualizador en plugins.updater.endpoints.');
  }
  if (config.bundle?.createUpdaterArtifacts !== true) {
    errors.push('bundle.createUpdaterArtifacts debe ser true para firmar las actualizaciones.');
  }

  if (errors.length) {
    for (const error of errors) console.error(`error: ${error}`);
    process.exit(1);
  }
  console.log(`Versión coherente: v${version}${refName ? ` (etiqueta ${refName})` : ''}`);
}

function changelogNotes(version) {
  const path = resolve(root, 'CHANGELOG.md');
  if (!existsSync(path)) return '';
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  const heading = new RegExp(`^##\\s+\\[?v?${version.replace(/\./g, '\\.')}\\]?(\\s.*)?$`);
  const start = lines.findIndex((line) => heading.test(line.trim()));
  if (start === -1) return '';
  const body = [];
  for (const line of lines.slice(start + 1)) {
    if (/^##\s+/.test(line)) break;
    body.push(line);
  }
  return body.join('\n').trim();
}

function commitsNotes() {
  const version = versions().package;
  try {
    const previous = execFileSync(
      'git',
      ['describe', '--tags', '--abbrev=0', '--exclude', `v${version}`, '--exclude', version],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    return execFileSync('git', ['log', '--pretty=format:- %s (%h)', `${previous}..HEAD`], {
      cwd: root,
      encoding: 'utf8'
    }).trim();
  } catch {
    try {
      return execFileSync('git', ['log', '--pretty=format:- %s (%h)', '-20'], {
        cwd: root,
        encoding: 'utf8'
      }).trim();
    } catch {
      return '';
    }
  }
}

function notes() {
  const version = versions().package;
  const tag = process.env.GITHUB_REF_NAME || `v${version}`;
  const prerelease = tag.includes('-');
  const body =
    changelogNotes(version) ||
    commitsNotes() ||
    'Sin notas detalladas para esta versión.';
  const channelNote = prerelease
    ? '\n> Canal **beta**: al publicar este borrador como prerelease, su `latest.json` se copia automáticamente al release rodante `beta`.\n'
    : '\n> Canal **estable**: al publicar este borrador, pasa a ser `/releases/latest/download/latest.json`.\n';

  process.stdout.write(`## Cambios en v${version}\n\n${body}\n${channelNote}
## Artefactos incluidos

- **macOS universal**: \`.dmg\`, actualización \`.app.tar.gz\` + \`.sig\` y \`SHA256SUMS-macos.txt\`.
- **Windows x64**: instaladores NSIS \`.exe\` y MSI con sus firmas de actualización y \`SHA256SUMS-windows.txt\`.
- **Linux x64**: AppImage + \`.sig\`, \`.deb\`, \`.rpm\` y \`SHA256SUMS-linux.txt\`.
- \`latest.json\` para el actualizador firmado (canal ${prerelease ? 'beta' : 'estable'}).

## Checklist de publicación

- [ ] Revisar las notas y confirmar que la etiqueta \`${tag}\` coincide con la versión \`${version}\`.
- [ ] Verificar que cada artefacto tenga su \`.sig\` y que las firmas de macOS/Windows sean válidas.
- [ ] Confirmar que \`latest.json\` y los \`SHA256SUMS-*.txt\` están adjuntos al borrador.
- [ ] Instalar el artefacto en al menos un equipo por plataforma y probar la conexión a un motor.
- [ ] Publicar el borrador (los borradores requieren revisión humana; no se publican solos).
`);
}

const command = process.argv[2];
if (command === 'check') check();
else if (command === 'notes') notes();
else if (command === 'version') console.log(versions().package);
else {
  console.error('Uso: node scripts/release.mjs <check|notes|version>');
  process.exit(1);
}
