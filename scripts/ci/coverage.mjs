#!/usr/bin/env node
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const lcovPath = process.argv[2] ?? 'lcov.info';
const threshold = Number(process.argv[3] ?? '80');

if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
  console.error(`Umbral de cobertura no válido: ${process.argv[3]}`);
  process.exit(2);
}

if (!existsSync(lcovPath)) {
  console.error(`::error::No se encontró el informe de cobertura: ${lcovPath}`);
  process.exit(1);
}

const required = [
  { label: 'src/query.rs', match: /\/src\/query\.rs$/ },
  { label: 'src/profiles.rs', match: /\/src\/profiles\.rs$/ },
  { label: 'src/drivers/sqlite.rs', match: /\/src\/drivers\/sqlite\.rs$/ }
];

const records = new Map();
let current = null;
for (const rawLine of readFileSync(lcovPath, 'utf8').split(/\r?\n/)) {
  const line = rawLine.trim();
  if (line.startsWith('SF:')) {
    const source = line.slice(3).replace(/\\/g, '/');
    current = required.find((item) => item.match.test(source)) ?? null;
    if (current && !records.has(current.label)) {
      records.set(current.label, { lf: 0, lh: 0 });
    }
  } else if (current && line.startsWith('LF:')) {
    records.get(current.label).lf += Number(line.slice(3));
  } else if (current && line.startsWith('LH:')) {
    records.get(current.label).lh += Number(line.slice(3));
  } else if (line === 'end_of_record') {
    current = null;
  }
}

const summary = [];
let failed = false;
for (const item of required) {
  const data = records.get(item.label);
  if (!data || data.lf === 0) {
    const message = `::error::No hay datos de cobertura para ${item.label}`;
    console.error(message);
    summary.push(`- **${item.label}**: sin datos`);
    failed = true;
    continue;
  }
  const percent = (data.lh / data.lf) * 100;
  const line = `- **${item.label}**: ${percent.toFixed(2)}% (${data.lh}/${data.lf} líneas)`;
  console.log(`${item.label}: ${percent.toFixed(2)}% (${data.lh}/${data.lf} líneas)`);
  summary.push(line);
  if (percent + 1e-9 < threshold) {
    console.error(
      `::error::Cobertura insuficiente en ${item.label}: ${percent.toFixed(2)}% < ${threshold}%`
    );
    failed = true;
  }
}

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Cobertura mínima ${threshold}%\n\n${summary.join('\n')}\n\n`
  );
}

if (failed) {
  process.exit(1);
}

console.log(`Cobertura mínima de ${threshold}% cumplida para query.rs, profiles.rs y sqlite.rs.`);
