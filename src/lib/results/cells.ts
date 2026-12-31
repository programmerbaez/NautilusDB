import type { Cell } from '../types/database';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = new Int16Array(256).fill(-1);
for (let i = 0; i < ALPHABET.length; i++) LOOKUP[ALPHABET.charCodeAt(i)] = i;

/** Convierte base64 a su representación hexadecimal en minúsculas. */
export function base64ToHex(base64: string): string {
  let hex = '';
  let buffer = 0;
  let bits = 0;
  for (const char of base64) {
    if (char === '=') break;
    const value = LOOKUP[char.charCodeAt(0)];
    if (value < 0) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      hex += ((buffer >> bits) & 0xff).toString(16).padStart(2, '0');
      buffer &= (1 << bits) - 1;
    }
  }
  return hex;
}

/** Convierte un hexadecimal válido (sin 0x) a base64; devuelve null si no es válido. */
export function hexToBase64(hex: string): string | null {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0 || (clean.length > 0 && !/^[0-9a-f]+$/.test(clean))) return null;
  let base64 = '';
  let buffer = 0;
  let bits = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 2) bytes.push(parseInt(clean.slice(i, i + 2), 16));
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      base64 += ALPHABET[(buffer >> bits) & 0x3f];
    }
  }
  if (bits > 0) base64 += ALPHABET[(buffer << (6 - bits)) & 0x3f];
  while (base64.length % 4 !== 0) base64 += '=';
  return base64;
}

export function truncate(text: string, max = 300): string {
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text;
}

/** Valor exacto que se copia al portapapeles. */
export function cellCopyText(cell: Cell): string {
  switch (cell.kind) {
    case 'null':
      return 'NULL';
    case 'bool':
      return cell.value ? 'true' : 'false';
    case 'binary':
      return base64ToHex(cell.base64);
    case 'text':
    case 'number':
    case 'json':
    case 'date':
      return cell.value;
  }
}

export function cellPreview(cell: Cell, max = 300): string {
  switch (cell.kind) {
    case 'null':
      return 'NULL';
    case 'bool':
      return cell.value ? 'true' : 'false';
    case 'binary':
      return truncate(`0x${base64ToHex(cell.base64)}`, max);
    case 'date':
      return truncate(cell.value.replace('T', ' '), max);
    case 'json':
      return truncate(cell.value.replace(/\s+/g, ' ').trim(), max);
    case 'text':
    case 'number':
      return truncate(cell.value, max);
  }
}

export function cellTitle(cell: Cell): string {
  switch (cell.kind) {
    case 'null':
      return 'NULL';
    case 'bool':
      return cell.value ? 'true' : 'false';
    case 'binary':
      return `hex: ${base64ToHex(cell.base64)}\nbase64: ${cell.base64}\n${cell.length} B`;
    case 'date':
      return cell.value;
    case 'json':
      return cell.value;
    case 'text':
    case 'number':
      return cell.value;
  }
}
