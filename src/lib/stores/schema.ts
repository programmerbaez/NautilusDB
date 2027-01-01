import * as bridge from '$lib/services/tauri-bridge';
import { isSqlEngine } from '$lib/sql/destructive';
import type { ConnectionProfile, DbObject, TableColumn } from '$lib/types/database';

interface CatalogEntry {
  objects: DbObject[];
  columns: Record<string, TableColumn[]>;
  inFlight: Set<string>;
  generation: number;
}

const PRELOAD_CONCURRENCY = 4;

function columnKey(schema: string, name: string): string {
  return `${schema}\u0000${name}`;
}

class SchemaCatalog {
  private entries = new Map<string, CatalogEntry>();

  setObjects(profile: ConnectionProfile, objects: readonly DbObject[]): CatalogEntry {
    const previous = this.entries.get(profile.id);
    const entry: CatalogEntry = {
      objects: [...objects],
      columns: {},
      inFlight: new Set(),
      generation: (previous?.generation ?? 0) + 1
    };
    this.entries.set(profile.id, entry);
    return entry;
  }

  async prepare(profile: ConnectionProfile, objects: readonly DbObject[]): Promise<void> {
    if (!isSqlEngine(profile.engine)) {
      this.entries.delete(profile.id);
      return;
    }
    const entry = this.setObjects(profile, objects);
    const targets = entry.objects.filter(
      (object) => object.kind === 'table' || object.kind === 'view'
    );
    let cursor = 0;
    const worker = async () => {
      while (cursor < targets.length) {
        const object = targets[cursor];
        cursor += 1;
        await this.load(profile, entry, object);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(PRELOAD_CONCURRENCY, targets.length) }, () => worker())
    );
  }

  private async load(profile: ConnectionProfile, entry: CatalogEntry, object: DbObject) {
    const key = columnKey(object.schema, object.name);
    if (entry.columns[key] || entry.inFlight.has(key)) return;
    entry.inFlight.add(key);
    try {
      const columns = await bridge.describeTable(profile.id, object.schema, object.name);
      if (this.entries.get(profile.id) === entry) entry.columns[key] = columns;
    } catch {
      /* el autocompletado sigue ofreciendo tablas aunque falle el detalle de columnas */
    } finally {
      entry.inFlight.delete(key);
    }
  }

  objectsFor(profileId: string): readonly DbObject[] {
    return this.entries.get(profileId)?.objects ?? [];
  }

  columnsFor(profileId: string, schema: string, name: string): readonly TableColumn[] | undefined {
    return this.entries.get(profileId)?.columns[columnKey(schema, name)];
  }

  clear(profileId: string) {
    this.entries.delete(profileId);
  }
}

export const schemaCatalog = new SchemaCatalog();
