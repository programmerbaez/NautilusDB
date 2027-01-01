import { cancelQuery, defaultQuery, executeQuery } from '$lib/services/tauri-bridge';
import { errorMessage, parseError } from '$lib/i18n';
import { connections } from './connection.svelte';
import { toasts } from './toast.svelte';
import { workbench } from './workbench.svelte';
import { resultAt, resultsOf } from '$lib/results/result';
import { isReadOnlySql, isSqlEngine } from '$lib/sql/destructive';
import {
  isTabDirty,
  loadSessionSnapshot,
  saveSessionSnapshot,
  SESSION_FORMAT,
  SESSION_VERSION,
  sanitizeSessionSnapshot,
  tabSelectionAfterClose,
  type SessionSnapshot,
  type TabSnapshot
} from '$lib/session/persist';
import type {
  ConnectionProfile,
  DbObject,
  QueryResult,
  SingleQueryResult
} from '$lib/types/database';

let nextTabId = 0;
let nextQueryId = 0;

function newQueryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `query-${Date.now()}-${++nextQueryId}`;
}

export class Tab {
  readonly id = `tab-${++nextTabId}`;
  text = $state('');
  result = $state.raw<QueryResult | null>(null);
  page = $state(0);
  pageSize = $state(workbench.pageSize);
  error = $state<unknown>(null);
  busy = $state(false);
  activeQueryId = $state<string | null>(null);
  resultIndex = $state(0);
  /** Marca una pestaña reconstruida tras reiniciar, aún sin resultado. */
  restored = $state(false);
  columnWidths = $state<Record<string, number>>({});
  private executed = $state('');
  private applied = $state('');
  title = $state('');
  profile = $state() as ConnectionProfile;

  constructor(profile: ConnectionProfile, title = profile.name) {
    this.profile = profile;
    this.title = title;
  }

  get dirty(): boolean {
    return isTabDirty(this.text, this.executed);
  }

  get lastExecuted(): string {
    return this.executed;
  }

  get appliedQuery(): string {
    return this.applied;
  }

  get results(): SingleQueryResult[] {
    return resultsOf(this.result);
  }

  get activeResult(): SingleQueryResult | null {
    return resultAt(this.result, this.resultIndex);
  }

  snapshot(): TabSnapshot {
    const snapshot: TabSnapshot = {
      profileId: this.profile.id,
      title: this.title,
      text: this.text,
      page: this.page,
      executed: this.executed,
      resultIndex: this.resultIndex
    };
    if (Object.keys(this.columnWidths).length) {
      snapshot.columnWidths = { ...this.columnWidths };
    }
    return snapshot;
  }

  hydrate(snapshot: TabSnapshot) {
    this.title = snapshot.title || this.profile.name;
    this.text = snapshot.text;
    this.page = snapshot.page;
    this.executed = snapshot.executed;
    this.applied = snapshot.executed;
    this.resultIndex = snapshot.resultIndex;
    this.columnWidths = { ...(snapshot.columnWidths ?? {}) };
    this.restored = true;
  }

  selectResult(index: number) {
    const results = this.results;
    if (!results.length) return;
    this.resultIndex = Math.min(Math.max(0, index), results.length - 1);
  }

  async run(query: string, page = 0, record = true, preserveExecuted = false) {
    if (this.busy || !query.trim()) return;
    const pageSize = page === 0 ? workbench.pageSize : this.pageSize;
    const queryId = newQueryId();
    const timeoutSecs = this.profile.timeoutSecs ?? workbench.queryTimeout;
    this.activeQueryId = queryId;
    this.busy = true;
    this.restored = false;
    this.error = null;
    toasts.dismissKind('error');
    if (record && page === 0) workbench.record(this.profile.id, query);
    try {
      this.result = await executeQuery(
        this.profile.id,
        query,
        page,
        pageSize,
        timeoutSecs,
        queryId
      );
      this.resultIndex = 0;
      if (!preserveExecuted) this.executed = query;
      this.applied = query;
      this.page = page;
      this.pageSize = pageSize;
    } catch (e) {
      this.error = e;
      const code = parseError(e).code;
      const interrupted = code === 'cancelled' || code === 'timeout';
      if (record && page === 0 && !interrupted) {
        this.result = null;
        this.resultIndex = 0;
      }
      if (code === 'network') connections.reportNetworkFailure(this.profile);
      toasts.errorText(errorMessage(e));
    } finally {
      if (this.activeQueryId === queryId) this.activeQueryId = null;
      this.busy = false;
    }
  }

  async cancel() {
    const queryId = this.activeQueryId;
    if (!this.busy || !queryId) return false;
    try {
      for (let attempt = 0; attempt < 20; attempt += 1) {
        if (!this.busy || this.activeQueryId !== queryId) return false;
        if (await cancelQuery(queryId)) return true;
        if (attempt < 19) await new Promise<void>((resolve) => setTimeout(resolve, 50));
      }
      return false;
    } catch (e) {
      toasts.errorText(errorMessage(e));
      return false;
    }
  }

  /** Re-ejecuta la consulta actual en la misma página sin registrarla en el historial. */
  async refresh() {
    const query = this.applied || this.executed;
    if (this.busy || !query.trim()) return;
    const previous = this.resultIndex;
    await this.run(query, this.page, false, true);
    if (this.result?.type === 'multi') {
      this.selectResult(previous);
      return;
    }
    if (this.result?.type === 'table' && this.result.rows.length === 0 && this.page > 0) {
      await this.run(query, this.page - 1, false, true);
    }
  }

  turn(step: number) {
    if (this.result?.type === 'multi') return;
    return this.run(this.applied || this.executed, Math.max(0, this.page + step), false, true);
  }
}

class Session {
  tabs = $state.raw<Tab[]>([]);
  current = $state.raw<Tab | null>(null);
  pendingClose = $state.raw<Tab | null>(null);
  private ready = $state(false);

  restore(profiles: ConnectionProfile[]) {
    if (this.ready) return;
    this.ready = true;
    const allowed = new Set(profiles.map((profile) => profile.id));
    const snapshot = sanitizeSessionSnapshot(loadSessionSnapshot(), allowed);
    const byId = new Map(profiles.map((profile) => [profile.id, profile]));
    const restored = snapshot.tabs.flatMap((item) => {
      const profile = byId.get(item.profileId);
      if (!profile) return [];
      const tab = new Tab(profile);
      tab.hydrate(item);
      return [tab];
    });
    this.tabs = restored;
    this.current = restored[snapshot.currentIndex] ?? null;
  }

  snapshot(): SessionSnapshot {
    return {
      format: SESSION_FORMAT,
      version: SESSION_VERSION,
      tabs: this.tabs.map((tab) => tab.snapshot()),
      currentIndex: Math.max(0, this.current ? this.tabs.indexOf(this.current) : 0)
    };
  }

  persist() {
    if (!this.ready) return;
    saveSessionSnapshot(localStorage, this.snapshot());
  }

  syncProfiles(profiles: ConnectionProfile[]) {
    const byId = new Map(profiles.map((profile) => [profile.id, profile]));
    for (const tab of this.tabs) {
      const updated = byId.get(tab.profile.id);
      if (updated && updated !== tab.profile) tab.profile = updated;
    }
  }

  select(profile: ConnectionProfile) {
    const existing = this.tabs.find((t) => t.profile.id === profile.id);
    if (existing) {
      existing.profile = profile;
      this.current = existing;
      return;
    }
    this.current = this.add(profile);
  }

  add(profile: ConnectionProfile, title?: string) {
    const tab = new Tab(profile, title);
    this.tabs = [...this.tabs, tab];
    this.current = tab;
    return tab;
  }

  rename(tab: Tab, title: string) {
    const next = title.trim().slice(0, 120);
    if (!next) return false;
    tab.title = next;
    return true;
  }

  close(tab: Tab) {
    const index = this.tabs.indexOf(tab);
    if (index < 0) return;
    const nextId = tabSelectionAfterClose(
      this.tabs.map((item) => item.id),
      this.current?.id ?? null,
      tab.id
    );
    this.tabs = this.tabs.filter((t) => t !== tab);
    this.current = this.tabs.find((t) => t.id === nextId) ?? null;
    if (this.pendingClose === tab) this.pendingClose = null;
  }

  requestClose(tab: Tab): boolean {
    if (tab.dirty) {
      this.pendingClose = tab;
      return false;
    }
    this.close(tab);
    return true;
  }

  confirmClose() {
    const tab = this.pendingClose;
    this.pendingClose = null;
    if (tab) this.close(tab);
  }

  cancelClose() {
    this.pendingClose = null;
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
      if (
        existing.restored &&
        !existing.result &&
        existing.text === existing.lastExecuted &&
        isSqlEngine(profile.engine) &&
        isReadOnlySql(existing.lastExecuted)
      ) {
        await existing.run(existing.lastExecuted, existing.page, false);
      }
      return;
    }
    const tab = this.add(profile, title);
    try {
      tab.text = await defaultQuery(profile.id, object.schema, object.name);
      await tab.run(tab.text);
    } catch (e) {
      tab.error = e;
      if (parseError(e).code === 'network') connections.reportNetworkFailure(profile);
      toasts.errorText(errorMessage(e));
    }
  }
}

export const session = new Session();
