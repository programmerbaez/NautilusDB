#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const root = resolve(process.cwd());
const platform = process.env.RUNNER_OS || '';
const tag = process.env.GITHUB_REF_NAME || '';
const candidates = [
  'src-tauri/target/release/bundle',
  'src-tauri/target/universal-apple-darwin/release/bundle'
].map((path) => resolve(root, path));
const bundle = candidates.find((path) => existsSync(path));
if (!bundle) {
  console.error(`error: no se encontró el directorio de artefactos (${candidates.join(', ')}).`);
  process.exit(1);
}

function filesIn(dir) {
  const target = join(bundle, dir);
  if (!existsSync(target)) return [];
  return readdirSync(target)
    .map((name) => join(target, name))
    .filter((path) => statSync(path).isFile());
}

function find(dir, pattern) {
  return filesIn(dir).filter((path) => pattern.test(basename(path)));
}

function requireFiles(label, dir, pattern) {
  const found = find(dir, pattern);
  if (found.length === 0) {
    console.error(`error: falta el artefacto ${label} en ${join(bundle, dir)} (patrón ${pattern}).`);
    process.exit(1);
  }
  for (const path of found) console.log(`ok: ${path}`);
  return found;
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function hasSigningConfig(name) {
  return existsSync(resolve(root, 'src-tauri', name));
}

function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

const checksummed = [];

if (platform === 'Linux') {
  const appImages = requireFiles('AppImage', 'appimage', /\.AppImage$/);
  for (const appImage of appImages) {
    requireFiles(`firma de ${basename(appImage)}`, 'appimage', new RegExp(`^${escape(basename(appImage))}\\.sig$`));
  }
  const debs = requireFiles('paquete .deb', 'deb', /\.deb$/);
  const rpms = requireFiles('paquete .rpm', 'rpm', /\.rpm$/);
  checksummed.push(...appImages, ...debs, ...rpms);
} else if (platform === 'macOS') {
  const archives = requireFiles('archivo .app.tar.gz', 'macos', /\.app\.tar\.gz$/);
  for (const archive of archives) {
    requireFiles(`firma de ${basename(archive)}`, 'macos', new RegExp(`^${escape(basename(archive))}\\.sig$`));
  }
  const dmgs = requireFiles('instalador .dmg', 'dmg', /\.dmg$/);
  if (hasSigningConfig('tauri.signing.macos.json')) {
    const macosDir = join(bundle, 'macos');
    const apps = existsSync(macosDir)
      ? readdirSync(macosDir)
          .map((name) => join(macosDir, name))
          .filter((path) => path.endsWith('.app') && statSync(path).isDirectory())
      : [];
    if (apps.length === 0) {
      console.error('error: no se encontró la app firmada para verificar con codesign.');
      process.exit(1);
    }
    for (const app of apps) {
      run('codesign', ['--verify', '--deep', '--strict', app]);
      const subject = run('sh', ['-c', 'codesign -dv --verbose=2 "$1" 2>&1', 'sh', app]);
      if (!subject.includes('Developer ID Application')) {
        console.error(`error: ${basename(app)} no está firmada con un certificado Developer ID Application.`);
        process.exit(1);
      }
      console.log(`ok: codesign verificó ${basename(app)}`);
    }
  } else {
    console.log('aviso: build macOS sin firma de desarrollador (ALLOW_UNSIGNED_RELEASE=true).');
  }
  checksummed.push(...archives, ...dmgs);
} else if (platform === 'Windows') {
  const installers = requireFiles('instalador NSIS', 'nsis', /-setup\.exe$/);
  for (const installer of installers) {
    requireFiles(`firma de ${basename(installer)}`, 'nsis', new RegExp(`^${escape(basename(installer))}\\.sig$`));
  }
  const msis = requireFiles('instalador MSI', 'msi', /\.msi$/);
  for (const msi of msis) {
    requireFiles(`firma de ${basename(msi)}`, 'msi', new RegExp(`^${escape(basename(msi))}\\.sig$`));
  }
  if (hasSigningConfig('tauri.signing.windows.json')) {
    for (const installer of [...installers, ...msis]) {
      const status = run('powershell.exe', [
        '-NoProfile',
        '-Command',
        `(Get-AuthenticodeSignature -LiteralPath '${installer.replace(/'/g, "''")}').Status`
      ]).trim();
      if (status !== 'Valid') {
        console.error(`error: la firma Authenticode de ${installer} no es válida (estado: ${status}).`);
        process.exit(1);
      }
      console.log(`ok: firma Authenticode válida en ${basename(installer)}`);
    }
  } else {
    console.log('aviso: build Windows sin firma de código (ALLOW_UNSIGNED_RELEASE=true).');
  }
  checksummed.push(...installers, ...msis);
} else {
  console.error(`error: sistema operativo de runner desconocido: ${platform}`);
  process.exit(1);
}

const sums = join(root, `SHA256SUMS-${platform === 'macOS' ? 'macos' : platform.toLowerCase()}.txt`);
writeFileSync(sums, checksummed.map((path) => `${sha256(path)}  ${basename(path)}`).join('\n') + '\n');
console.log(`checksums escritos en ${sums}`);

if (tag && process.env.GH_TOKEN) {
  execFileSync('gh', ['release', 'upload', tag, sums, '--clobber'], {
    cwd: root,
    stdio: 'inherit'
  });
}

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
