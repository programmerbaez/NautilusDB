import { defaultQuery, errorMessage, executeQuery } from '$lib/services/tauri-bridge';
import type { ConnectionProfile, DbObject, QueryResult } from '$lib/types/database';

export class Tab {
  text = $state('');
  result = $state.raw<QueryResult | null>(null);
  page = $state(0);
  error = $state('');
  busy = $state(false);
  private executed = '';

  constructor(readonly profile: ConnectionProfile) {}

  async run(query: string, page = 0) {
    if (this.busy || !query.trim()) return;
    this.busy = true;
    this.error = '';
    try {
      this.result = await executeQuery(this.profile.id, query, page);
      this.executed = query;
      this.page = page;
    } catch (e) {
      this.error = errorMessage(e);
      if (page === 0) this.result = null;
    } finally {
      this.busy = false;
    }
  }

  turn(step: number) {
    return this.run(this.executed, this.page + step);
  }
}

class Session {
  private tabs: Record<string, Tab> = {};
  current = $state.raw<Tab | null>(null);

  select(profile: ConnectionProfile) {
    this.current = this.tabs[profile.id] ??= new Tab(profile);
  }

  forget(id: string) {
    delete this.tabs[id];
    if (this.current?.profile.id === id) this.current = null;
  }

  async openObject(profile: ConnectionProfile, object: DbObject) {
    this.select(profile);
    const tab = this.current!;
    if (tab.busy) return;
    try {
      tab.text = await defaultQuery(profile.id, object.schema, object.name);
      await tab.run(tab.text);
    } catch (e) {
      tab.error = errorMessage(e);
    }
  }
}

export const session = new Session();
