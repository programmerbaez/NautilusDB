export const REDACTED = '[REDACTADO]';

interface SecretRule {
  pattern: RegExp;
  replace: string | ((match: string, ...groups: string[]) => string);
}

const secretRules: SecretRule[] = [
  // Claves privadas PEM completas o truncadas al final del texto.
  {
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/gi,
    replace: REDACTED
  },
  // Credenciales embebidas en cadenas de conexión (postgres://, mongodb+srv://, redis://, etc.).
  {
    pattern: /\b([a-z][a-z0-9+.-]*:\/\/)([^\s:@/?#]*):([^\s@/?#]+)@/gi,
    replace: (_match, scheme) => `${scheme}${REDACTED}@`
  },
  // Cabeceras HTTP de autenticación.
  {
    pattern: /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
    replace: (_match, scheme) => `${scheme} ${REDACTED}`
  },
  {
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g,
    replace: REDACTED
  },
  // Tokens con prefijos conocidos de proveedores.
  {
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
    replace: REDACTED
  },
  {
    pattern: /\bglpat-[A-Za-z0-9_-]{20,}\b/g,
    replace: REDACTED
  },
  {
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    replace: REDACTED
  },
  {
    pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
    replace: REDACTED
  },
  {
    pattern: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{10,}\b|\bsk-[A-Za-z0-9_-]{20,}\b/g,
    replace: REDACTED
  },
  {
    pattern: /\bAIza[0-9A-Za-z_-]{30,}\b/g,
    replace: REDACTED
  },
  // Claves API y secretos en formato clave=valor o JSON ("token": "...").
  {
    pattern:
      /((?:[A-Za-z_][A-Za-z0-9_]*)?(?:password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|credential|passphrase)[A-Za-z0-9_]*["']?\s*[:=]\s*)(?:'(?:[^']|'')*'|"(?:[^"]|"")*"|[^\s,;)\]}]+)/gi,
    replace: (_match, key) => `${key}${REDACTED}`
  },
  // Contraseñas SQL con literales entre comillas: PASSWORD 'x', PASSWORD = 'x'.
  {
    pattern: /\b(password|passwd|pwd)\b(\s*=\s*|\s+)(?:'(?:[^']|'')*'|"(?:[^"]|"")*")/gi,
    replace: (_match, keyword, separator) => `${keyword}${separator}${REDACTED}`
  },
  // Función PASSWORD('x') de MariaDB/MySQL.
  {
    pattern: /\b(password)\s*\(\s*(?:'(?:[^']|'')*'|"(?:[^"]|"")*")\s*\)/gi,
    replace: (_match, keyword) => `${keyword}(${REDACTED})`
  },
  // Sentencias SET PASSWORD (incluido SET PASSWORD FOR usuario = '...').
  {
    pattern: /\b(set\s+password)\b[^\n;]*/gi,
    replace: (_match, clause) => `${clause} ${REDACTED}`
  },
  // Cláusula IDENTIFIED BY (CREATE/ALTER USER/ROLE, GRANT).
  {
    pattern:
      /\b(identified\s+(?:with\s+[A-Za-z0-9_]+\s+)?by)\s+(?:'(?:[^']|'')*'|"(?:[^"]|"")*"|[^\s,;)]+)/gi,
    replace: (_match, clause) => `${clause} ${REDACTED}`
  },
  // Comandos de autenticación de Redis/Mongo al inicio de una línea.
  {
    pattern: /^[ \t]*(auth|hello|config\s+set)(?=\s|$)[^\n]*/gim,
    replace: (_match, command) => `${command} ${REDACTED}`
  },
  // Usuarios/contraseñas de Redis: ACL SETUSER usuario >clave.
  {
    pattern: /\b(acl\s+setuser)\b[^\n;]*/gi,
    replace: (_match, command) => `${command} ${REDACTED}`
  }
];

export function hasSecret(text: string): boolean {
  return secretRules.some(({ pattern }) => {
    pattern.lastIndex = 0;
    return pattern.test(text);
  });
}

export function redactSecrets(text: string): string {
  let result = text;
  for (const rule of secretRules) {
    result =
      typeof rule.replace === 'string'
        ? result.replace(rule.pattern, rule.replace)
        : result.replace(rule.pattern, rule.replace);
  }
  return result;
}
