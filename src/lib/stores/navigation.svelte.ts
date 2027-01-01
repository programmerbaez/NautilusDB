import type { ConnectionProfile, DbObject } from '$lib/types/database';

export interface ActiveContext {
  database: string;
  schema: string;
}

interface NavigationEntry extends ActiveContext {
  databases: string[];
}

export const isDatabaseSwitchable = (engine: string) =>
  engine === 'postgresql' || engine === 'mariadb';

export function fallbackSchema(engine: string, database: string): string {
  if (engine === 'postgresql') return 'public';
  if (engine === 'mariadb') return database;
  if (engine === 'sqlite') return 'main';
  return '';
}

export function initialSchema(
  engine: string,
  database: string,
  objects: readonly DbObject[]
): string {
  const schemas = [...new Set(objects.map((object) => object.schema).filter(Boolean))];
  if (engine === 'postgresql') {
    if (schemas.includes('public')) return 'public';
    return schemas[0] ?? fallbackSchema(engine, database);
  }
  if (engine === 'mariadb') {
    return schemas.includes(database) ? database : (schemas[0] ?? fallbackSchema(engine, database));
  }
  return fallbackSchema(engine, database);
}

class NavigationState {
  private entries = $state<Record<string, NavigationEntry>>({});

  private write(id: string, entry: NavigationEntry) {
    this.entries = { ...this.entries, [id]: entry };
  }

  setProfile(
    profile: ConnectionProfile,
    databases: readonly string[],
    objects: readonly DbObject[]
  ) {
    if (!isDatabaseSwitchable(profile.engine)) {
      this.reset(profile.id);
      return;
    }
    const available = [...new Set(databases.filter((name) => name.trim() !== ''))];
    const preferred = profile.database.trim();
    const database =
      preferred && available.includes(preferred)
        ? preferred
        : (available[0] ?? preferred);
    this.write(profile.id, {
      databases: available,
      database,
      schema: initialSchema(profile.engine, database, objects)
    });
  }

  setObjects(profile: ConnectionProfile, objects: readonly DbObject[]) {
    if (!isDatabaseSwitchable(profile.engine)) return;
    const entry = this.entries[profile.id];
    if (!entry) return;
    const schemas = new Set(objects.map((object) => object.schema));
    const schema = schemas.has(entry.schema)
      ? entry.schema
      : initialSchema(profile.engine, entry.database, objects);
    this.write(profile.id, { ...entry, schema });
  }

  setDatabase(
    profile: ConnectionProfile,
    database: string,
    objects: readonly DbObject[]
  ) {
    if (!isDatabaseSwitchable(profile.engine)) return;
    const entry = this.entries[profile.id];
    const databases = entry?.databases ?? [];
    const next = databases.includes(database) ? databases : [...databases, database];
    this.write(profile.id, {
      databases: next,
      database,
      schema: initialSchema(profile.engine, database, objects)
    });
  }

  setSchema(id: string, schema: string) {
    const entry = this.entries[id];
    if (!entry || !schema || entry.schema === schema) return;
    this.write(id, { ...entry, schema });
  }

  databases(id: string): readonly string[] {
    return this.entries[id]?.databases ?? [];
  }

  database(id: string): string {
    return this.entries[id]?.database ?? '';
  }

  schema(id: string): string {
    return this.entries[id]?.schema ?? '';
  }

  context(profile: ConnectionProfile): ActiveContext | null {
    if (!isDatabaseSwitchable(profile.engine)) return null;
    const entry = this.entries[profile.id];
    if (!entry || !entry.database) return null;
    return { database: entry.database, schema: entry.schema || fallbackSchema(profile.engine, entry.database) };
  }

  reset(id: string) {
    if (!(id in this.entries)) return;
    const next = { ...this.entries };
    delete next[id];
    this.entries = next;
  }
}

export const navigationState = new NavigationState();
