<script lang="ts">
  import { open as pickFile, save as saveFile } from '@tauri-apps/plugin-dialog';
  import { isTauri } from '@tauri-apps/api/core';
  import Upload from '@lucide/svelte/icons/upload';
  import FileDown from '@lucide/svelte/icons/file-down';
  import FileUp from '@lucide/svelte/icons/file-up';
  import Database from '@lucide/svelte/icons/database';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Copy from '@lucide/svelte/icons/copy';
  import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical';
  import Lock from '@lucide/svelte/icons/lock';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import Trash from '@lucide/svelte/icons/trash-2';
  import Unplug from '@lucide/svelte/icons/unplug';
  import { tick } from 'svelte';
  import ConnectionDialog from './ConnectionDialog.svelte';
  import ExportDataDialog from './ExportDataDialog.svelte';
  import ImportDataDialog from './ImportDataDialog.svelte';
  import ProfileImportDialog from './ProfileImportDialog.svelte';
  import SshTrustDialog from './SshTrustDialog.svelte';
  import EmptyState from '$lib/components/ui/EmptyState.svelte';
  import Skeleton from '$lib/components/ui/Skeleton.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import { errorMessage, sshHostUnknown, t, type SshHostInfo } from '$lib/i18n';
  import { connections, type ConnectionStatus } from '$lib/stores/connection.svelte';
  import { session } from '$lib/stores/session.svelte';
  import { toasts } from '$lib/stores/toast.svelte';
  import { redisState } from '$lib/stores/redis.svelte';
  import { schemaCatalog } from '$lib/stores/schema';
  import {
    isDatabaseSwitchable,
    navigationState
  } from '$lib/stores/navigation.svelte';
  import * as bridge from '$lib/services/tauri-bridge';
  import type {
    ConnectionProfile,
    DbObject,
    ProfileColor,
    ProfileImportPreview,
    ProfileImportResult
  } from '$lib/types/database';

  interface RedisCatalog {
    keys: string[];
    cursor: string;
    hasMore: boolean;
    search: string;
    loading: boolean;
  }

  let profiles = $state<ConnectionProfile[]>([]);
  let objects = $state<Record<string, DbObject[]>>({});
  let redisCatalogs = $state<Record<string, RedisCatalog>>({});
  const redisTimers: Record<string, ReturnType<typeof setTimeout>> = {};
  const redisTokens: Record<string, number> = {};
  const redisSignatures: Record<string, string> = {};
  const REDIS_PAGE = 200;
  let editing = $state<ConnectionProfile | null>(null);
  let trustPrompt = $state<{ profile: ConnectionProfile; info: SshHostInfo } | null>(null);
  let confirming = $state('');
  let busy = $state('');
  let loading = $state(true);
  let filter = $state('');
  let pending = $state<{ path: string; id: string; name: string } | null>(null);
  let activeObject = $state<{ id: string; object: DbObject } | null>(null);
  let collapsed = $state<Record<string, boolean>>({});
  let importData = $state<{
    profile: ConnectionProfile;
    path: string | null;
    target: DbObject | null;
  } | null>(null);
  let exportData = $state<{ profile: ConnectionProfile; object: DbObject } | null>(null);
  let profileImport = $state<{ contents: string; preview: ProfileImportPreview } | null>(null);
  let menu = $state<{ profile: ConnectionProfile; x: number; y: number } | null>(null);
  let menuTrigger: HTMLElement | null = null;
  let root: HTMLElement;
  let confirmButton = $state<HTMLButtonElement>();
  let importRun = $state<HTMLButtonElement>();
  let importButton = $state<HTMLButtonElement>();

  const blank = (): ConnectionProfile => ({
    id: '', name: '', engine: 'postgresql', host: 'localhost', port: 5432,
    database: 'postgres', user: 'postgres', sslMode: 'prefer',
    tlsCaPath: '', tlsClientCertPath: '', tlsClientKeyPath: '', tlsVerifyHostname: true,
    ssh: null, readOnly: false, group: '', color: '', order: 0
  });

  const colorDots: Record<ProfileColor, string> = {
    red: 'bg-red-500',
    amber: 'bg-amber-500',
    green: 'bg-emerald-500',
    blue: 'bg-blue-500',
    purple: 'bg-purple-500',
    slate: 'bg-slate-500'
  };
  const statusDots: Record<ConnectionStatus, string> = {
    disconnected: 'bg-slate-400',
    connecting: 'bg-amber-500',
    connected: 'bg-emerald-500',
    reconnecting: 'bg-amber-500',
    error: 'bg-red-500'
  };
  const statusText = (status: ConnectionStatus) => t(`sidebar.status.${status}`);
  const profileColorDot = (color: ProfileColor | '' | undefined) =>
    color && color in colorDots ? colorDots[color] : '';
  const profileColorLabel = (color: ProfileColor | '' | undefined) =>
    color ? t(`connection.color.${color}`) : '';

  const orderedProfiles = $derived.by(() => {
    const entries = profiles.map((profile, index) => ({ profile, index }));
    entries.sort((a, b) => (a.profile.order ?? 0) - (b.profile.order ?? 0) || a.index - b.index);
    return entries;
  });
  const profileGroups = $derived.by(() => {
    const groups: { name: string; profiles: ConnectionProfile[] }[] = [];
    for (const { profile } of orderedProfiles) {
      const name = (profile.group ?? '').trim();
      let group = groups.find((item) => item.name === name);
      if (!group) {
        group = { name, profiles: [] };
        groups.push(group);
      }
      group.profiles.push(profile);
    }
    return groups.sort((a, b) => {
      if (!a.name) return -1;
      if (!b.name) return 1;
      return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
    });
  });

  function connectionMatches(a: ConnectionProfile, b: ConnectionProfile) {
    return (
      a.engine === b.engine &&
      a.host === b.host &&
      a.port === b.port &&
      a.database === b.database &&
      a.user === b.user &&
      a.sslMode === b.sslMode &&
      a.tlsCaPath === b.tlsCaPath &&
      a.tlsClientCertPath === b.tlsClientCertPath &&
      a.tlsClientKeyPath === b.tlsClientKeyPath &&
      a.tlsVerifyHostname === b.tlsVerifyHostname &&
      JSON.stringify(a.ssh ?? null) === JSON.stringify(b.ssh ?? null)
    );
  }

  function clearConnectionState(id: string) {
    delete objects[id];
    schemaCatalog.clear(id);
    navigationState.reset(id);
    clearRedis(id);
    if (activeObject?.id === id) activeObject = null;
    session.forget(id);
  }

  async function run(id: string, action: () => Promise<void>) {
    busy = id;
    toasts.dismissKind('error');
    try {
      await action();
    } catch (e) {
      toasts.errorText(errorMessage(e));
    } finally {
      busy = '';
    }
  }

  async function loadInitial() {
    try {
      profiles = await bridge.listProfiles();
      session.restore(profiles);
    } catch (e) {
      toasts.errorText(errorMessage(e));
    } finally {
      loading = false;
    }
  }

  const initialDb = (p: ConnectionProfile) => {
    const db = Number(p.database);
    return Number.isInteger(db) && db >= 0 ? db : 0;
  };

  function clearRedis(id: string) {
    clearTimeout(redisTimers[id]);
    delete redisTimers[id];
    redisTokens[id] = (redisTokens[id] ?? 0) + 1;
    delete redisSignatures[id];
    if (id in redisCatalogs) {
      const next = { ...redisCatalogs };
      delete next[id];
      redisCatalogs = next;
    }
    redisState.reset(id);
  }

  async function fetchRedis(p: ConnectionProfile, mode: 'reset' | 'more', term: string) {
    const search = term.trim();
    const current = redisCatalogs[p.id];
    if (mode === 'more' && (!current || current.loading || !current.hasMore || current.search !== search)) {
      return;
    }
    const token = (redisTokens[p.id] ?? 0) + 1;
    redisTokens[p.id] = token;
    const cursor = mode === 'more' ? (current?.cursor ?? '0') : '0';
    const base = mode === 'more' ? (current?.keys ?? []) : [];
    redisCatalogs = {
      ...redisCatalogs,
      [p.id]: {
        keys: base,
        cursor,
        hasMore: mode === 'more' ? (current?.hasMore ?? false) : true,
        search,
        loading: true
      }
    };
    try {
      const page = await bridge.redisScan(p.id, cursor, search || null, REDIS_PAGE);
      if (redisTokens[p.id] !== token) return;
      const seen = new Set(base);
      const keys = [...base, ...page.keys.filter((key) => !seen.has(key))];
      redisCatalogs = {
        ...redisCatalogs,
        [p.id]: { keys, cursor: page.cursor, hasMore: page.hasMore, search, loading: false }
      };
    } catch (e) {
      if (redisTokens[p.id] !== token) return;
      redisCatalogs = {
        ...redisCatalogs,
        [p.id]: {
          keys: base,
          cursor,
          hasMore: false,
          search,
          loading: false
        }
      };
      toasts.errorText(errorMessage(e));
    }
  }

  function scheduleRedis(p: ConnectionProfile, term: string, delay: number) {
    clearTimeout(redisTimers[p.id]);
    redisTimers[p.id] = setTimeout(() => {
      delete redisTimers[p.id];
      void fetchRedis(p, 'reset', term);
    }, delay);
  }

  $effect(() => {
    const term = filter.trim();
    const connected = profiles.filter((p) => p.engine === 'redis' && objects[p.id]);
    for (const p of connected) {
      const revision = redisState.revision(p.id);
      const signature = `${term}\u0000${revision}`;
      if (redisSignatures[p.id] === signature) continue;
      redisSignatures[p.id] = signature;
      const current = redisCatalogs[p.id];
      scheduleRedis(p, term, current && current.search !== term ? 200 : 0);
    }
  });

  const reload = () => run('load', async () => { profiles = await bridge.listProfiles(); });

  async function loadDatabases(p: ConnectionProfile, list: DbObject[]): Promise<string[]> {
    try {
      const databases = await bridge.listDatabases(p.id);
      if (databases.length) return databases;
    } catch {
      /* si el servidor no permite enumerar bases, queda la del perfil */
    }
    return p.database.trim() ? [p.database] : [...new Set(list.map((o) => o.schema).filter(Boolean))];
  }

  async function attach(p: ConnectionProfile, list: DbObject[]) {
    objects[p.id] = list;
    if (p.engine === 'redis') redisState.ensure(p.id, initialDb(p));
    if (isDatabaseSwitchable(p.engine)) {
      navigationState.setProfile(p, await loadDatabases(p, list), list);
    } else {
      navigationState.reset(p.id);
    }
    if (sqlEngine(p.engine)) void schemaCatalog.prepare(p, list);
    else schemaCatalog.clear(p.id);
  }

  async function connectWithTrust(
    p: ConnectionProfile,
    fingerprint: string | null = null
  ): Promise<DbObject[] | null> {
    try {
      return await bridge.connect(p.id, fingerprint);
    } catch (error) {
      const info = sshHostUnknown(error);
      if (!info) throw error;
      trustPrompt = { profile: p, info };
      return null;
    }
  }

  const open = (p: ConnectionProfile) => run(p.id, async () => {
    if (!objects[p.id]) {
      connections.markConnecting(p.id);
      try {
        const list = await connectWithTrust(p);
        if (!list) {
          connections.markDisconnected(p.id);
          return;
        }
        await attach(p, list);
        connections.markConnected(p.id);
      } catch (error) {
        connections.markError(p.id);
        throw error;
      }
    }
    session.select(p);
  });

  async function trustHost(fingerprint: string) {
    const prompt = trustPrompt;
    if (!prompt) return;
    const list = await bridge.connect(prompt.profile.id, fingerprint);
    await attach(prompt.profile, list);
    connections.markConnected(prompt.profile.id);
    session.select(prompt.profile);
    toasts.success('toast.sshHostTrusted');
  }

  async function loadObjects(p: ConnectionProfile): Promise<DbObject[]> {
    if (!isDatabaseSwitchable(p.engine)) return bridge.connect(p.id);
    const database = navigationState.database(p.id) || p.database.trim();
    return database ? bridge.selectDatabase(p.id, database) : bridge.connect(p.id);
  }

  async function applyObjects(p: ConnectionProfile, list: DbObject[]) {
    objects[p.id] = list;
    if (isDatabaseSwitchable(p.engine)) navigationState.setObjects(p, list);
    if (sqlEngine(p.engine)) void schemaCatalog.prepare(p, list);
    else schemaCatalog.clear(p.id);
  }

  async function changeDatabase(p: ConnectionProfile, database: string) {
    if (!database || database === navigationState.database(p.id)) return;
    await run(p.id, async () => {
      const list = await bridge.selectDatabase(p.id, database);
      objects[p.id] = list;
      navigationState.setDatabase(p, database, list);
      if (sqlEngine(p.engine)) void schemaCatalog.prepare(p, list);
      else schemaCatalog.clear(p.id);
      if (activeObject?.id === p.id) activeObject = null;
      toasts.success('sidebar.databaseChanged', { database });
    });
  }

  const refresh = (id: string) => run(id, async () => {
    const p = profiles.find((item) => item.id === id);
    if (p?.engine === 'redis') {
      redisState.bump(id);
    } else if (p) {
      await applyObjects(p, await loadObjects(p));
    }
  });
  const shut = (id: string) => run(id, async () => {
    await bridge.disconnect(id);
    connections.markDisconnected(id);
    clearConnectionState(id);
  });

  async function startDelete(id: string) {
    confirming = id;
    await tick();
    confirmButton?.focus();
  }

  async function cancelDelete(id: string) {
    confirming = '';
    await tick();
    root?.querySelector<HTMLButtonElement>(`[data-delete="${id}"]`)?.focus();
  }

  const remove = (id: string) => run(id, async () => {
    await bridge.deleteProfile(id);
    connections.clear(id);
    clearConnectionState(id);
    confirming = '';
    profiles = await bridge.listProfiles();
    toasts.success('toast.connectionDeleted');
    await tick();
    document.getElementById('object-filter')?.focus();
  });

  async function exportProfiles() {
    await run('export-profiles', async () => {
      const contents = await bridge.exportProfiles();
      let path: string;
      if (isTauri()) {
        const chosen = await saveFile({
          title: t('sidebar.exportProfilesDialogTitle'),
          defaultPath: t('sidebar.exportProfilesFileName'),
          filters: [{ name: t('sidebar.exportProfilesFilter'), extensions: ['json'] }]
        });
        if (!chosen) return;
        path = await bridge.saveExportFile(chosen, contents);
      } else {
        const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = t('sidebar.exportProfilesFileName');
        link.click();
        URL.revokeObjectURL(url);
        path = link.download;
      }
      toasts.success('toast.profilesExported', { path });
    });
  }

  async function importProfilesFile() {
    await run('import-profiles', async () => {
      const path = await pickFile({
        filters: [{ name: t('sidebar.importProfilesFilter'), extensions: ['json'] }]
      });
      if (typeof path !== 'string' || !path) return;
      const contents = await bridge.readImportFile(path);
      const preview = await bridge.previewProfileImport(contents);
      profileImport = { contents, preview };
    });
  }

  async function applyProfileImport(result: ProfileImportResult) {
    const previous = profiles;
    const next = await bridge.listProfiles();
    const byId = new Map(next.map((profile) => [profile.id, profile]));
    for (const old of previous) {
      const updated = byId.get(old.id);
      if (!updated) {
        connections.clear(old.id);
        clearConnectionState(old.id);
        continue;
      }
      const connectionChanged = !connectionMatches(old, updated);
      const behaviorChanged = old.name !== updated.name || old.readOnly !== updated.readOnly;
      if (connectionChanged || behaviorChanged) {
        if (!connectionChanged) {
          try {
            await bridge.disconnect(old.id);
          } catch {
            /* la conexión ya no estaba activa */
          }
        }
        connections.markDisconnected(old.id);
        clearConnectionState(old.id);
      }
    }
    profiles = next;
    toasts.success('toast.profilesImported', {
      added: result.added,
      replaced: result.replaced,
      renamed: result.renamed,
      skipped: result.skipped
    });
  }

  function closeMenu(restoreFocus = false) {
    const trigger = menuTrigger;
    menu = null;
    menuTrigger = null;
    if (restoreFocus && trigger) queueMicrotask(() => trigger.focus());
  }

  async function openMenu(profile: ConnectionProfile, x: number, y: number, trigger: HTMLElement | null) {
    menuTrigger = trigger;
    const left = Math.max(4, Math.min(x, window.innerWidth - 188));
    const top = Math.max(4, Math.min(y, window.innerHeight - 48));
    menu = { profile, x: left, y: top };
    await tick();
    document.querySelector<HTMLButtonElement>('[data-profile-menu] [role="menuitem"]')?.focus();
  }

  function toggleMenu(event: MouseEvent, profile: ConnectionProfile) {
    event.stopPropagation();
    if (menu?.profile.id === profile.id) {
      closeMenu(false);
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    void openMenu(profile, rect.right, rect.bottom + 4, event.currentTarget as HTMLElement);
  }

  function openContextMenu(event: MouseEvent, profile: ConnectionProfile) {
    event.preventDefault();
    void openMenu(
      profile,
      event.clientX,
      event.clientY,
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    );
  }

  function onWindowPointerDown(event: PointerEvent) {
    if (!menu) return;
    const target = event.target as Element | null;
    if (target?.closest('[data-profile-menu]') || target?.closest('[data-menu-trigger]')) return;
    closeMenu(false);
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (menu && event.key === 'Escape') {
      event.preventDefault();
      closeMenu(true);
    }
  }

  async function duplicateProfile(p: ConnectionProfile) {
    closeMenu(true);
    await run('duplicate-profile', async () => {
      const copy = await bridge.duplicateProfile(p.id);
      profiles = await bridge.listProfiles();
      toasts.success('toast.connectionDuplicated', { name: copy.name });
    });
  }

  $effect(() => {
    if (!pending) return;
    tick().then(() => importRun?.focus());
  });

  async function cancelImport() {
    pending = null;
    await tick();
    importButton?.focus();
  }

  const sqlEngine = (engine: string) => ['sqlite', 'postgresql', 'mariadb'].includes(engine);

  /** SQLite se añade como conexión; .sql se ejecuta; CSV/JSON abre la importación con mapeo. */
  async function importFile() {
    pending = null;
    const path = await pickFile({
      filters: [
        {
          name: t('sidebar.importFilterName'),
          extensions: ['sql', 'sqlite', 'sqlite3', 'db', 'csv', 'json']
        }
      ]
    });
    if (!path) return;
    const lower = path.toLowerCase();
    if (lower.endsWith('.csv') || lower.endsWith('.json')) {
      const target = session.current?.profile;
      if (!target || !objects[target.id] || !sqlEngine(target.engine)) {
        toasts.warning('sidebar.openSqlFirst');
        return;
      }
      importData = { profile: target, path, target: null };
      return;
    }
    if (!lower.endsWith('.sql')) {
      await run('import', async () => {
        const saved = await bridge.saveProfile(
          { ...blank(), engine: 'sqlite', name: path.split(/[\\/]/).pop()!, host: '', port: 0,
            user: '', database: path, sslMode: 'disable' },
          null, null
        );
        profiles = await bridge.listProfiles();
        await open(saved);
      });
      return;
    }
    const target = session.current?.profile;
    if (!target || !objects[target.id] || !sqlEngine(target.engine)) {
      toasts.warning('sidebar.openSqlFirst');
      return;
    }
    pending = { path, id: target.id, name: target.name };
  }

  function confirmImport() {
    const { path, id } = pending!;
    pending = null;
    run(id, async () => {
      try {
        const affected = await bridge.importSql(id, path);
        toasts.success('sidebar.importDone', { count: affected });
      } finally {
        const profile = profiles.find((item) => item.id === id);
        if (profile) await applyObjects(profile, await loadObjects(profile));
        else {
          objects[id] = await bridge.connect(id);
          schemaCatalog.clear(id);
        }
        await tick();
        importButton?.focus();
      }
    });
  }

  const objectLabel = (o: DbObject) =>
    o.kind === 'key'
      ? o.name
      : `${['main', 'public'].includes(o.schema) ? '' : `${o.schema}.`}${o.name}${o.kind === 'view' ? t('sidebar.viewSuffix') : ''}`;

  const leafLabel = (o: DbObject) =>
    `${o.name}${o.kind === 'view' ? t('sidebar.viewSuffix') : ''}`;

  const visible = (list: DbObject[]) =>
    list.filter((o) => `${o.schema}.${o.name}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const visibleTree = (list: DbObject[]) => visible(list).filter((o) => o.kind !== 'notice');

  const hierarchical = (engine: string) => engine === 'postgresql';

  function schemaGroups(list: DbObject[]) {
    const groups: { schema: string; objects: DbObject[] }[] = [];
    for (const object of visibleTree(list)) {
      let group = groups.find((item) => item.schema === object.schema);
      if (!group) {
        group = { schema: object.schema, objects: [] };
        groups.push(group);
      }
      group.objects.push(object);
    }
    return groups;
  }

  const schemaKey = (id: string, schema: string) => `${id}\u0000${schema}`;
  const isCollapsed = (id: string, schema: string) => !!collapsed[schemaKey(id, schema)];

  function toggleSchema(p: ConnectionProfile, schema: string) {
    navigationState.setSchema(p.id, schema);
    const key = schemaKey(p.id, schema);
    collapsed = { ...collapsed, [key]: !collapsed[key] };
  }

  function openObject(p: ConnectionProfile, object: DbObject) {
    if (isDatabaseSwitchable(p.engine)) navigationState.setSchema(p.id, object.schema);
    activeObject = { id: p.id, object };
    void session.openObject(p, object);
  }

  function databaseOptions(p: ConnectionProfile) {
    const names = [...navigationState.databases(p.id)];
    const active = navigationState.database(p.id);
    if (active && !names.includes(active)) names.push(active);
    if (!names.length && p.database) names.push(p.database);
    return names.map((name) => ({ value: name, label: name }));
  }

  function openRedisKey(p: ConnectionProfile, key: string) {
    const object: DbObject = {
      schema: `db${redisState.database(p.id, initialDb(p))}`,
      name: key,
      kind: 'key'
    };
    activeObject = { id: p.id, object };
    void session.openObject(p, object);
  }

  function onTreeKeydown(event: KeyboardEvent) {
    const items = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="treeitem"]')];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    const current = items[index];
    const schema = current.dataset.schema;
    const key = current.dataset.collapseKey;
    if (event.key === 'ArrowRight' && schema && key) {
      event.preventDefault();
      if (collapsed[key]) collapsed = { ...collapsed, [key]: false };
      else if (current.getAttribute('aria-level') === '1' && items[index + 1]?.getAttribute('aria-level') === '2') {
        items[index + 1]?.focus();
      }
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (schema && key) {
        if (!collapsed[key]) collapsed = { ...collapsed, [key]: true };
      } else if (current.dataset.parentSchema) {
        items.find((item) => item.dataset.schema === current.dataset.parentSchema)?.focus();
      }
      return;
    }
    let next = index;
    if (event.key === 'ArrowDown') next = Math.min(items.length - 1, index + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, index - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;
    event.preventDefault();
    items[next]?.focus();
  }

  connections.setReconnectHandler(async (profile) => {
    const current = profiles.find((item) => item.id === profile.id) ?? profile;
    const list = await bridge.connect(current.id);
    await attach(current, list);
  });
  loadInitial();
</script>

<aside bind:this={root} aria-label={t('sidebar.connections')}
  class="min-h-0 min-w-0 overflow-auto border-r border-line bg-panel p-2.5">
  <div class="mb-2 flex items-center justify-between gap-1">
    <h2 class="flex min-w-0 items-center gap-2 font-semibold">
      <Database size={14} aria-hidden="true" />
      <span class="truncate">{t('sidebar.connections')}</span>
    </h2>
    <div class="flex shrink-0 items-center gap-0.5">
      <button type="button" class="icon-btn" aria-label={t('sidebar.exportProfiles')}
        title={t('sidebar.exportProfilesTitle')} disabled={busy !== '' || loading} onclick={exportProfiles}>
        <FileDown size={15} aria-hidden="true" />
      </button>
      <button type="button" class="icon-btn" aria-label={t('sidebar.importProfiles')}
        title={t('sidebar.importProfilesTitle')} disabled={busy !== '' || loading} onclick={importProfilesFile}>
        <FileUp size={15} aria-hidden="true" />
      </button>
      <button bind:this={importButton} type="button" class="icon-btn" aria-label={t('sidebar.importAria')}
        title={t('sidebar.importTitle')} disabled={busy !== '' || loading} onclick={importFile}>
        <Upload size={15} aria-hidden="true" />
      </button>
      <button type="button" class="icon-btn" aria-label={t('sidebar.newConnection')}
        title={t('sidebar.newConnection')} onclick={() => (editing = blank())}>
        <Plus size={16} aria-hidden="true" />
      </button>
    </div>
  </div>
  <input id="object-filter" class="field mb-2" type="search" placeholder={t('sidebar.filterPlaceholder')}
    aria-label={t('sidebar.filterAria')} autocomplete="off" autocapitalize="off" spellcheck="false" bind:value={filter} />
  {#if pending}
    <div role="group" aria-label={t('sidebar.importConfirmLabel')} class="mb-2 rounded-lg border border-control p-2 break-words">
      <p>{t('sidebar.importConfirm', { file: pending.path.split(/[\\/]/).pop()!, name: pending.name })}</p>
      <div class="mt-2 flex flex-wrap gap-2">
        <button type="button" class="btn" onclick={cancelImport}>{t('sidebar.cancel')}</button>
        <button bind:this={importRun} type="button" class="btn bg-accent text-bg" onclick={confirmImport}>{t('sidebar.run')}</button>
      </div>
    </div>
  {/if}
  {#if loading}
    <div role="status" class="grid gap-2.5">
      <span class="sr-only">{t('sidebar.loading')}</span>
      {#each [0, 1, 2] as i (i)}
        <div class="grid gap-1.5">
          <Skeleton class="h-8 w-full" />
          <Skeleton class="h-3 w-2/3" />
        </div>
      {/each}
    </div>
  {:else}
    {#each profileGroups as group (group.name)}
      <section aria-label={group.name ? t('sidebar.groupAria', { group: group.name }) : undefined}
        class={group.name ? 'mb-1' : ''}>
        {#if group.name}
          <h3 class="px-1.5 pb-0.5 pt-1 text-xs font-semibold uppercase tracking-wide text-muted">{group.name}</h3>
        {/if}
        {#each group.profiles as p (p.id)}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div data-profile-row={p.id} data-profile-group={group.name || undefined}
            class="flex flex-wrap items-center gap-1 py-1"
            oncontextmenu={(event) => openContextMenu(event, p)}>
            <div class="flex min-w-28 flex-1 flex-col">
              <button type="button"
                class="flex min-h-8 w-full items-center gap-1.5 rounded-lg px-1.5 text-left hover:bg-bg disabled:opacity-60 {session.current?.profile.id === p.id ? 'font-medium text-fg' : ''}"
                disabled={busy !== ''} title={t('sidebar.connect')}
                aria-label={busy === p.id ? t('sidebar.connecting', { name: p.name }) : t('sidebar.connectTo', { name: p.name })}
                aria-current={session.current?.profile.id === p.id ? 'true' : undefined}
                onclick={() => open(p)}>
                {#if busy === p.id}<Spinner />{/if}
                <span class="flex min-w-0 flex-1 items-center gap-1.5">
                  {#if p.color}
                    <span class="inline-block size-2 shrink-0 rounded-full {profileColorDot(p.color)}"
                      data-color={p.color} title={profileColorLabel(p.color)}></span>
                  {/if}
                  <span class="truncate">{p.name}</span>
                  {#if p.readOnly}
                    <span class="inline-flex shrink-0 text-muted" title={t('sidebar.readOnlyBadge')} data-readonly="true">
                      <Lock size={12} aria-hidden="true" />
                    </span>
                  {/if}
                </span>
              </button>
              <span class="flex min-w-0 items-center gap-1 px-1.5 text-xs text-muted"
                data-profile-status={p.id} data-status={connections.status(p.id)}>
                <span class="inline-block size-1.5 shrink-0 rounded-full {statusDots[connections.status(p.id)]}" aria-hidden="true"></span>
                <span class="truncate">{statusText(connections.status(p.id))}</span>
              </span>
            </div>
        <div class="flex shrink-0 flex-wrap items-center gap-0.5">
          {#if objects[p.id]}
            <button type="button" class="icon-btn" title={t('sidebar.refresh')}
              aria-label={t('sidebar.refreshNamed', { name: p.name })} disabled={busy !== ''} onclick={() => refresh(p.id)}>
              <RefreshCw size={14} aria-hidden="true" />
            </button>
            <button type="button" class="icon-btn" title={t('sidebar.disconnect')}
              aria-label={t('sidebar.disconnectNamed', { name: p.name })} disabled={busy !== ''} onclick={() => shut(p.id)}>
              <Unplug size={14} aria-hidden="true" />
            </button>
          {/if}
          <button type="button" class="icon-btn" data-menu-trigger="true"
            aria-label={t('sidebar.actionsNamed', { name: p.name })} title={t('sidebar.menuAria', { name: p.name })}
            aria-haspopup="menu" aria-expanded={menu?.profile.id === p.id} disabled={busy !== ''}
            onclick={(event) => toggleMenu(event, p)}>
            <EllipsisVertical size={14} aria-hidden="true" />
          </button>
          <button type="button" class="icon-btn" title={t('sidebar.edit')}
            aria-label={t('sidebar.editNamed', { name: p.name })} disabled={busy !== ''}
            onclick={() => { clearConnectionState(p.id); connections.markDisconnected(p.id); editing = p; }}>
            <Pencil size={14} aria-hidden="true" />
          </button>
          {#if confirming === p.id}
            <button bind:this={confirmButton} type="button" class="btn min-h-8 border-accent px-2 text-accent"
              aria-label={t('sidebar.deleteConfirmNamed', { name: p.name })}
              onclick={() => remove(p.id)}
              onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); cancelDelete(p.id); } }}
              onblur={() => (confirming = '')}>{t('sidebar.deleteConfirm')}</button>
          {:else}
            <button type="button" data-delete={p.id} class="icon-btn" title={t('sidebar.delete')}
              aria-label={t('sidebar.deleteNamed', { name: p.name })} disabled={busy !== ''}
              onclick={() => startDelete(p.id)}>
              <Trash size={14} aria-hidden="true" />
            </button>
          {/if}
        </div>
      </div>
      {#if objects[p.id] && isDatabaseSwitchable(p.engine)}
        <div class="mb-2 max-w-64">
          <Select label={t('sidebar.database')} value={navigationState.database(p.id)}
            options={databaseOptions(p)} onchange={(value) => void changeDatabase(p, String(value))} />
        </div>
      {/if}
      {#if objects[p.id]}
        {#if p.engine === 'redis'}
          {#if redisCatalogs[p.id]?.keys.length}
            <ul role="tree" aria-label={t('sidebar.treeAria', { name: p.name })} class="mb-1 border-l border-line pl-2"
              onkeydown={onTreeKeydown}>
              {#each redisCatalogs[p.id]?.keys ?? [] as key, index (key)}
                <li role="none">
                  <button type="button" role="treeitem" aria-level={1}
                    aria-selected={activeObject?.id === p.id && activeObject.object.name === key ? 'true' : 'false'}
                    aria-posinset={index + 1} aria-setsize={redisCatalogs[p.id]?.keys.length ?? 0}
                    class="flex min-h-8 w-full items-center truncate rounded px-1.5 text-left text-muted hover:bg-bg hover:text-fg"
                    title={key} onclick={() => openRedisKey(p, key)}>{key}</button>
                </li>
              {/each}
            </ul>
            <div class="mb-2 flex flex-wrap items-center gap-2 border-l border-line pl-2 px-1.5">
              <span class="text-xs text-muted">{t('sidebar.redisLoaded', { count: redisCatalogs[p.id]?.keys.length ?? 0 })}</span>
              {#if redisCatalogs[p.id]?.hasMore}
                <button type="button" class="btn text-xs" disabled={redisCatalogs[p.id]?.loading}
                  onclick={() => void fetchRedis(p, 'more', filter)}>
                  {redisCatalogs[p.id]?.loading ? t('sidebar.loadingKeys') : t('sidebar.loadMore')}
                </button>
              {/if}
            </div>
          {:else if redisCatalogs[p.id]?.loading}
            <div role="status" class="mb-2 border-l border-line pl-2 px-1.5 py-1 text-muted">{t('sidebar.loadingKeys')}</div>
          {:else}
            <div class="mb-2 border-l border-line pl-2">
              <EmptyState text={filter.trim() ? t('sidebar.noMatch') : t('sidebar.noKeys')} class="px-1.5 py-1" />
            </div>
          {/if}
        {:else if hierarchical(p.engine) && schemaGroups(objects[p.id]).length}
          <ul role="tree" aria-label={t('sidebar.treeAria', { name: p.name })} class="mb-2 border-l border-line pl-2"
            onkeydown={onTreeKeydown}>
            {#each schemaGroups(objects[p.id]) as group, index (`${group.schema}`)}
              <li role="none">
                <button type="button" role="treeitem" aria-level={1} aria-expanded={!isCollapsed(p.id, group.schema)}
                  aria-selected={navigationState.schema(p.id) === group.schema ? 'true' : 'false'}
                  aria-posinset={index + 1} aria-setsize={schemaGroups(objects[p.id]).length}
                  data-schema={group.schema} data-collapse-key={schemaKey(p.id, group.schema)}
                  class="flex min-h-8 w-full items-center gap-1 truncate rounded px-1.5 text-left font-medium text-fg hover:bg-bg"
                  title={group.schema} onclick={() => toggleSchema(p, group.schema)}>
                  <ChevronRight size={13} aria-hidden="true" class={isCollapsed(p.id, group.schema) ? '' : 'rotate-90'} />
                  <span class="truncate">{group.schema}</span>
                </button>
                {#if !isCollapsed(p.id, group.schema)}
                  <ul role="group" class="border-l border-line pl-1">
                    {#each group.objects as o, objectIndex (`${o.schema}.${o.name}`)}
                      <li role="none">
                        <button type="button" role="treeitem" aria-level={2}
                          aria-selected={activeObject?.id === p.id && activeObject.object.schema === o.schema && activeObject.object.name === o.name ? 'true' : 'false'}
                          aria-posinset={objectIndex + 1} aria-setsize={group.objects.length}
                          data-parent-schema={group.schema}
                          class="flex min-h-8 w-full items-center truncate rounded px-1.5 pl-4 text-left text-muted hover:bg-bg hover:text-fg"
                          title={leafLabel(o)} onclick={() => openObject(p, o)}>{leafLabel(o)}</button>
                      </li>
                    {/each}
                  </ul>
                {/if}
              </li>
            {/each}
          </ul>
        {:else if visibleTree(objects[p.id]).length}
          <ul role="tree" aria-label={t('sidebar.treeAria', { name: p.name })} class="mb-2 border-l border-line pl-2"
            onkeydown={onTreeKeydown}>
            {#each visibleTree(objects[p.id]) as o, index (`${o.schema}.${o.name}`)}
              <li role="none">
                <button type="button" role="treeitem" aria-level={1} aria-selected="false"
                  aria-posinset={index + 1} aria-setsize={visibleTree(objects[p.id]).length}
                  class="flex min-h-8 w-full items-center truncate rounded px-1.5 text-left text-muted hover:bg-bg hover:text-fg"
                  title={objectLabel(o)} onclick={() => openObject(p, o)}>{objectLabel(o)}</button>
              </li>
            {/each}
          </ul>
        {:else}
          <div class="mb-2 border-l border-line pl-2">
            <EmptyState text={filter ? t('sidebar.noMatch') : t('sidebar.noObjects')} class="px-1.5 py-1" />
          </div>
        {/if}
        {#if activeObject?.id === p.id && sqlEngine(p.engine)}
          <div role="group" aria-label={t('transfer.objectActions', { name: activeObject.object.name })}
            class="mb-2 flex flex-wrap gap-1 border-l border-line pl-2">
            {#if activeObject.object.kind === 'table'}
              <button type="button" class="btn text-xs" disabled={busy !== ''}
                onclick={() => (importData = { profile: p, path: null, target: activeObject!.object })}>
                {t('transfer.importNamed', { name: activeObject.object.name })}
              </button>
            {/if}
            <button type="button" class="btn text-xs" disabled={busy !== ''}
              onclick={() => (exportData = { profile: p, object: activeObject!.object })}>
              {t('transfer.exportNamed', { name: activeObject.object.name })}
            </button>
          </div>
        {/if}
      {/if}
        {/each}
      </section>
    {:else}
      <EmptyState text={t('sidebar.empty')} class="px-1 py-2" />
    {/each}
  {/if}
</aside>

{#if editing}
  <ConnectionDialog profile={editing} onclose={() => (editing = null)}
    onsaved={() => { editing = null; reload(); }} />
{/if}

{#if trustPrompt}
  <SshTrustDialog info={trustPrompt.info} profileName={trustPrompt.profile.name}
    onconfirm={trustHost} onclose={() => (trustPrompt = null)} />
{/if}

{#if importData}
  <ImportDataDialog profile={importData.profile} target={importData.target} path={importData.path}
    tables={(objects[importData.profile.id] ?? []).filter((object) => object.kind === 'table')}
    onclose={() => (importData = null)} />
{/if}

{#if exportData}
  <ExportDataDialog profile={exportData.profile} object={exportData.object}
    onclose={() => (exportData = null)} />
{/if}

<svelte:window onpointerdown={onWindowPointerDown} onkeydown={onWindowKeydown} />

{#if menu}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div data-profile-menu role="menu" tabindex="-1" aria-label={t('sidebar.menuAria', { name: menu.profile.name })}
    class="fixed z-50 min-w-44 rounded-xl border border-control bg-panel p-1 shadow-lg"
    style="left: {menu.x}px; top: {menu.y}px"
    onkeydown={(event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
      }
    }}>
    <button type="button" role="menuitem"
      class="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-bg"
      onclick={() => void duplicateProfile(menu!.profile)}>
      <Copy size={14} aria-hidden="true" />
      {t('sidebar.duplicate')}
    </button>
  </div>
{/if}

{#if profileImport}
  <ProfileImportDialog contents={profileImport.contents} preview={profileImport.preview}
    onimported={applyProfileImport} onclose={() => (profileImport = null)} />
{/if}
