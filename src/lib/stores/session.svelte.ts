import { defaultQuery, executeQuery } from '$lib/services/tauri-bridge';
import { errorMessage } from '$lib/i18n';
import { toasts } from './toast.svelte';
import { workbench } from './workbench.svelte';
import type { ConnectionProfile, DbObject, QueryResult } from '$lib/types/database';

let nextTabId = 0;

export class Tab {
  readonly id = `tab-${++nextTabId}`;
  text = $state('');
  result = $state.raw<QueryResult | null>(null);
  page = $state(0);
  pageSize = $state(workbench.pageSize);
  error = $state<unknown>(null);
  busy = $state(false);
  private executed = '';
  title = $state('');

  constructor(readonly profile: ConnectionProfile, title = profile.name) {
    this.title = title;
  }

  async run(query: string, page = 0, record = true) {
    if (this.busy || !query.trim()) return;
    const pageSize = page === 0 ? workbench.pageSize : this.pageSize;
    this.busy = true;
    this.error = null;
    toasts.dismissKind('error');
    if (record && page === 0) workbench.record(this.profile.id, query);
    try {
      this.result = await executeQuery(
        this.profile.id,
        query,
        page,
        pageSize,
        workbench.queryTimeout
      );
      this.executed = query;
      this.page = page;
      this.pageSize = pageSize;
    } catch (e) {
      this.error = e;
      if (record && page === 0) this.result = null;
      toasts.errorText(errorMessage(e));
    } finally {
      this.busy = false;
    }
  }

  /** Re-ejecuta la consulta actual en la misma página sin registrarla en el historial. */
  async refresh() {
    if (this.busy || !this.executed.trim()) return;
    await this.run(this.executed, this.page, false);
    if (this.result?.type === 'table' && this.result.rows.length === 0 && this.page > 0) {
      await this.run(this.executed, this.page - 1, false);
    }
  }

  turn(step: number) {
    return this.run(this.executed, this.page + step);
  }
}

class Session {
  tabs = $state.raw<Tab[]>([]);
  current = $state.raw<Tab | null>(null);

  select(profile: ConnectionProfile) {
    this.current = this.tabs.find((t) => t.profile.id === profile.id) ?? this.add(profile);
  }

  add(profile: ConnectionProfile, title?: string) {
    const tab = new Tab(profile, title);
    this.tabs = [...this.tabs, tab];
    this.current = tab;
    return tab;
  }

  close(tab: Tab) {
    const index = this.tabs.indexOf(tab);
    this.tabs = this.tabs.filter((t) => t !== tab);
    if (this.current === tab) this.current = this.tabs[Math.max(0, index - 1)] ?? null;
  }

  forget(id: string) {
    this.tabs.filter((t) => t.profile.id === id).forEach((t) => this.close(t));
  }

  /** Cada objeto tiene su pestaña; si ya está abierta, solo se enfoca. */
  async openObject(profile: ConnectionProfile, object: DbObject) {
    const title = `${object.schema}.${object.name}`;
    const existing = this.tabs.find((t) => t.profile.id === profile.id && t.title === title);
    if (existing) {
      this.current = existing;
      return;
    }
    const tab = this.add(profile, title);
    try {
      tab.text = await defaultQuery(profile.id, object.schema, object.name);
      await tab.run(tab.text);
    } catch (e) {
      tab.error = e;
      toasts.errorText(errorMessage(e));
    }
  }
}

export const session = new Session();
