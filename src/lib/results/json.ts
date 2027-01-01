export class JsonNumber {
  constructor(readonly text: string) {}
}

/** Parsea JSON conservando el texto exacto de los números (sin pasar por `number`). */
export function parseJsonLossless(input: string): unknown {
  let index = 0;
  const length = input.length;

  function fail(): never {
    throw new SyntaxError('JSON no válido');
  }

  function skipWhitespace() {
    while (index < length && /\s/.test(input[index])) index++;
  }

  function parseString(): string {
    if (input[index] !== '"') fail();
    const start = index++;
    while (index < length) {
      const char = input[index];
      if (char === '\\') {
        index += 2;
        continue;
      }
      if (char === '"') {
        index++;
        return JSON.parse(input.slice(start, index)) as string;
      }
      if (char < ' ') fail();
      index++;
    }
    return fail();
  }

  function parseNumber(): JsonNumber {
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(input.slice(index));
    if (!match) return fail();
    index += match[0].length;
    return new JsonNumber(match[0]);
  }

  function parseValue(): unknown {
    skipWhitespace();
    const char = input[index];
    if (char === '"') return parseString();
    if (char === '{') {
      index++;
      const object = Object.create(null) as Record<string, unknown>;
      skipWhitespace();
      if (input[index] === '}') {
        index++;
        return object;
      }
      while (true) {
        skipWhitespace();
        const key = parseString();
        skipWhitespace();
        if (input[index] !== ':') fail();
        index++;
        object[key] = parseValue();
        skipWhitespace();
        if (input[index] === ',') {
          index++;
          continue;
        }
        if (input[index] === '}') {
          index++;
          return object;
        }
        fail();
      }
    }
    if (char === '[') {
      index++;
      const array: unknown[] = [];
      skipWhitespace();
      if (input[index] === ']') {
        index++;
        return array;
      }
      while (true) {
        array.push(parseValue());
        skipWhitespace();
        if (input[index] === ',') {
          index++;
          continue;
        }
        if (input[index] === ']') {
          index++;
          return array;
        }
        fail();
      }
    }
    if (input.startsWith('true', index)) {
      index += 4;
      return true;
    }
    if (input.startsWith('false', index)) {
      index += 5;
      return false;
    }
    if (input.startsWith('null', index)) {
      index += 4;
      return null;
    }
    return parseNumber();
  }

  const value = parseValue();
  skipWhitespace();
  if (index !== length) fail();
  return value;
}

/** Serializa un valor de parseJsonLossless conservando el texto exacto de los números. */
export function stringifyJsonLossless(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (value instanceof JsonNumber) return value.text;
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null';
  if (Array.isArray(value)) return `[${value.map(stringifyJsonLossless).join(',')}]`;
  if (typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .map((key) => `${JSON.stringify(key)}:${stringifyJsonLossless(object[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}


/** Formatea JSON con sangría conservando el texto exacto de los números. */
export function prettyJsonLossless(value: unknown, indent = 2): string {
  const pad = (depth: number) => ' '.repeat(depth * indent);
  function format(item: unknown, depth: number): string {
    if (item === null || item === undefined) return 'null';
    if (item instanceof JsonNumber) return item.text;
    if (typeof item === 'string') return JSON.stringify(item);
    if (typeof item === 'boolean') return item ? 'true' : 'false';
    if (typeof item === 'number') return Number.isFinite(item) ? String(item) : 'null';
    if (Array.isArray(item)) {
      if (item.length === 0) return '[]';
      return `[\n${item
        .map((entry) => `${pad(depth + 1)}${format(entry, depth + 1)}`)
        .join(',\n')}\n${pad(depth)}]`;
    }
    if (typeof item === 'object') {
      const object = item as Record<string, unknown>;
      const keys = Object.keys(object);
      if (keys.length === 0) return '{}';
      return `{\n${keys
        .map((key) => `${pad(depth + 1)}${JSON.stringify(key)}: ${format(object[key], depth + 1)}`)
        .join(',\n')}\n${pad(depth)}}`;
    }
    return JSON.stringify(item);
  }
  return format(value, 0);
}
