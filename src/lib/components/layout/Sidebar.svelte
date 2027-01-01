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
  import ObjectDetailDialog from './ObjectDetailDialog.svelte';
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
  import { writeClipboard } from '$lib/utils/clipboard';
  import type {
    ConnectionProfile,
    DbObject,
    ObjectColumn,
    ObjectDetail,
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

  type CategoryKind = 'tables' | 'views' | 'collections' | 'keys';

  interface TreeCategoryNode {
    category: CategoryKind;
    objects: DbObject[];
  }

  interface TreeSchemaNode {
    schema: string;
    categories: TreeCategoryNode[];
    total: number;
    loaded: boolean;
    loading: boolean;
    error: string;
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
  let treeSchemas = $state<Record<string, string[]>>({});
  let schemaObjects = $state<Record<string, Record<string, DbObject[]>>>({});
  let schemaLoaded = $state<Record<string, Record<string, boolean>>>({});
  let schemaLoading = $state<Record<string, Record<string, boolean>>>({});
  let schemaErrors = $state<Record<string, Record<string, string>>>({});
  let expandedNodes = $state<Record<string, boolean>>({});
  let objectDetails = $state<Record<string, ObjectDetail>>({});
  let detailLoading = $state<Record<string, boolean>>({});
  let detailErrors = $state<Record<string, string>>({});
  let detailDialog = $state<{ profile: ConnectionProfile; object: DbObject } | null>(null);
  let objectMenu = $state<{ profile: ConnectionProfile; object: DbObject; x: number; y: number } | null>(
    null
  );
  let objectMenuTrigger: HTMLElement | null = null;
  const filterLoadedFor: Record<string, string> = {};
  const filterTokens: Record<string, number> = {};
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
    ssh: null, readOnly: false, group: '', color: '', order: 0, timeoutSecs: 60
  });

  function setProfiles(next: ConnectionProfile[]) {
    profiles = next;
    session.syncProfiles(next);
  }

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

  function clearTree(id: string) {
    const withoutProfile = <T>(record: Record<string, T>) => {
      if (!(id in record)) return record;
      const next = { ...record };
      delete next[id];
      return next;
    };
    const prefix = `${id}\u0000`;
    const withoutNodes = <T>(record: Record<string, T>) =>
      Object.fromEntries(
        Object.entries(record).filter(([key]) => !key.startsWith(prefix))
      ) as Record<string, T>;
    treeSchemas = withoutProfile(treeSchemas);
    schemaObjects = withoutProfile(schemaObjects);
    schemaLoaded = withoutProfile(schemaLoaded);
    schemaLoading = withoutProfile(schemaLoading);
    schemaErrors = withoutProfile(schemaErrors);
    expandedNodes = withoutNodes(expandedNodes);
    objectDetails = withoutNodes(objectDetails);
    detailLoading = withoutNodes(detailLoading);
    detailErrors = withoutNodes(detailErrors);
    filterLoadedFor[id] = '';
    filterTokens[id] = (filterTokens[id] ?? 0) + 1;
    if (detailDialog?.profile.id === id) detailDialog = null;
    if (objectMenu?.profile.id === id) {
      objectMenu = null;
      objectMenuTrigger = null;
    }
  }

  function clearConnectionState(id: string) {
    delete objects[id];
    clearTree(id);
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
      setProfiles(await bridge.listProfiles());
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
      const activeSchema = `db${redisState.database(p.id, initialDb(p))}`;
      if ((treeSchemas[p.id] ?? []).length !== 1 || treeSchemas[p.id]?.[0] !== activeSchema) {
        treeSchemas = { ...treeSchemas, [p.id]: [activeSchema] };
        expandedNodes = { ...expandedNodes, [schemaKey(p.id, activeSchema)]: true };
      }
      const signature = `${term}\u0000${revision}`;
      if (redisSignatures[p.id] === signature) continue;
      redisSignatures[p.id] = signature;
      const current = redisCatalogs[p.id];
      scheduleRedis(p, term, current && current.search !== term ? 200 : 0);
    }
  });

  $effect(() => {
    const term = filter.trim();
    for (const p of profiles) {
      if (p.engine === 'redis' || !objects[p.id] || !(p.id in treeSchemas)) continue;
      if (!term) {
        if (filterLoadedFor[p.id]) filterLoadedFor[p.id] = '';
        continue;
      }
      if (filterLoadedFor[p.id] === term) continue;
      filterLoadedFor[p.id] = term;
      void loadAllObjectsForFilter(p);
    }
  });

  const reload = () => run('load', async () => { setProfiles(await bridge.listProfiles()); });

  async function loadDatabases(p: ConnectionProfile, list: DbObject[]): Promise<string[]> {
    try {
      const databases = await bridge.listDatabases(p.id);
      if (databases.length) return databases;
    } catch {
      /* si el servidor no permite enumerar bases, queda la del perfil */
    }
    return p.database.trim() ? [p.database] : [...new Set(list.map((o) => o.schema).filter(Boolean))];
  }

  const schemaKey = (id: string, schema: string) => `${id}\u0000s\u0000${schema}`;
  const categoryKey = (id: string, schema: string, category: CategoryKind) =>
    `${id}\u0000c\u0000${schema}\u0000${category}`;
  const objectKey = (id: string, schema: string, name: string) =>
    `${id}\u0000o\u0000${schema}\u0000${name}`;

  function categoriesFor(engine: string): CategoryKind[] {
    if (engine === 'mongodb') return ['collections'];
    if (engine === 'redis') return ['keys'];
    return ['tables', 'views'];
  }

  function categoryForKind(kind: string): CategoryKind | null {
    if (kind === 'table') return 'tables';
    if (kind === 'view') return 'views';
    if (kind === 'collection') return 'collections';
    if (kind === 'key') return 'keys';
    return null;
  }

  function redisSchema(p: ConnectionProfile) {
    return `db${redisState.database(p.id, initialDb(p))}`;
  }

  function schemaObjectList(p: ConnectionProfile, schema: string): DbObject[] {
    if (p.engine === 'redis') {
      if (schema !== redisSchema(p)) return [];
      return (redisCatalogs[p.id]?.keys ?? []).map((name) => ({
        schema,
        name,
        kind: 'key' as const
      }));
    }
    return (schemaObjects[p.id]?.[schema] ?? []).filter((object) => object.kind !== 'notice');
  }

  function preferredSchemaFor(p: ConnectionProfile, schemas: string[]): string {
    if (isDatabaseSwitchable(p.engine)) {
      const active = navigationState.schema(p.id);
      if (active && schemas.includes(active)) return active;
      if (schemas.includes('public')) return 'public';
    }
    return schemas[0] ?? '';
  }

  async function loadSchemaObjects(p: ConnectionProfile, schema: string) {
    if (!schema || p.engine === 'redis') return;
    if (schemaLoaded[p.id]?.[schema] || schemaLoading[p.id]?.[schema]) return;
    schemaLoading = {
      ...schemaLoading,
      [p.id]: { ...(schemaLoading[p.id] ?? {}), [schema]: true }
    };
    schemaErrors = {
      ...schemaErrors,
      [p.id]: { ...(schemaErrors[p.id] ?? {}), [schema]: '' }
    };
    try {
      const list = (await bridge.listObjects(p.id, schema)).filter(
        (object) => object.kind !== 'notice'
      );
      schemaObjects = {
        ...schemaObjects,
        [p.id]: { ...(schemaObjects[p.id] ?? {}), [schema]: list }
      };
      schemaLoaded = {
        ...schemaLoaded,
        [p.id]: { ...(schemaLoaded[p.id] ?? {}), [schema]: true }
      };
      const existing = objects[p.id] ?? [];
      const schemaIndex = existing.findIndex((object) => object.schema === schema);
      const other = existing.filter((object) => object.schema !== schema);
      const merged =
        schemaIndex >= 0
          ? [...other.slice(0, schemaIndex), ...list, ...other.slice(schemaIndex)]
          : [...other, ...list];
      objects = { ...objects, [p.id]: merged };
      if (sqlEngine(p.engine)) void schemaCatalog.prepare(p, objects[p.id] ?? []);
    } catch (e) {
      schemaErrors = {
        ...schemaErrors,
        [p.id]: {
          ...(schemaErrors[p.id] ?? {}),
          [schema]: errorMessage(e) || t('sidebar.metadataError')
        }
      };
    } finally {
      schemaLoading = {
        ...schemaLoading,
        [p.id]: { ...(schemaLoading[p.id] ?? {}), [schema]: false }
      };
    }
  }

  async function loadAllObjectsForFilter(p: ConnectionProfile) {
    const token = (filterTokens[p.id] ?? 0) + 1;
    filterTokens[p.id] = token;
    try {
      const list = (await bridge.listObjects(p.id, null)).filter(
        (object) => object.kind !== 'notice'
      );
      if (filterTokens[p.id] !== token) return;
      const grouped: Record<string, DbObject[]> = {};
      for (const object of list) (grouped[object.schema] ??= []).push(object);
      const schemas = [...(treeSchemas[p.id] ?? [])];
      for (const schema of Object.keys(grouped).sort()) {
        if (!schemas.includes(schema)) schemas.push(schema);
      }
      const loaded: Record<string, boolean> = {};
      for (const schema of new Set([...schemas, ...Object.keys(grouped)])) loaded[schema] = true;
      schemaObjects = { ...schemaObjects, [p.id]: grouped };
      schemaLoaded = { ...schemaLoaded, [p.id]: loaded };
      schemaErrors = { ...schemaErrors, [p.id]: {} };
      treeSchemas = { ...treeSchemas, [p.id]: schemas };
      const ordered = schemas.flatMap((schema) => grouped[schema] ?? []);
      objects = { ...objects, [p.id]: ordered };
      if (sqlEngine(p.engine)) void schemaCatalog.prepare(p, ordered);
    } catch (e) {
      if (filterTokens[p.id] !== token) return;
      filterLoadedFor[p.id] = '';
      toasts.errorText(errorMessage(e) || t('sidebar.metadataError'));
    }
  }

  async function initTree(p: ConnectionProfile, list: DbObject[]) {
    clearTree(p.id);
    if (p.engine === 'redis') {
      const active = redisSchema(p);
      let schemas: string[] = [];
      try {
        schemas = await bridge.listSchemas(p.id);
      } catch {
        /* respaldo con la base activa */
      }
      if (!schemas.includes(active)) schemas = [active, ...schemas.filter((item) => item !== active)];
      treeSchemas = { ...treeSchemas, [p.id]: schemas };
      expandedNodes = { ...expandedNodes, [schemaKey(p.id, active)]: true };
      delete redisSignatures[p.id];
      return;
    }
    let schemas: string[] = [];
    try {
      schemas = await bridge.listSchemas(p.id);
    } catch {
      /* respaldo con los esquemas de los objetos */
    }
    if (!schemas.length) {
      schemas = [...new Set(list.map((object) => object.schema).filter(Boolean))].sort();
    }
    const preferred = preferredSchemaFor(p, schemas);
    if (preferred) schemas = [preferred, ...schemas.filter((schema) => schema !== preferred)];
    treeSchemas = { ...treeSchemas, [p.id]: schemas };
    if (!preferred) return;
    if (isDatabaseSwitchable(p.engine)) navigationState.setSchema(p.id, preferred);
    expandedNodes = { ...expandedNodes, [schemaKey(p.id, preferred)]: true };
    await loadSchemaObjects(p, preferred);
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
    await initTree(p, list);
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
    await initTree(p, list);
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
      await initTree(p, list);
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
    setProfiles(await bridge.listProfiles());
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
    setProfiles(next);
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

  function closeObjectMenu(restoreFocus = false) {
    const trigger = objectMenuTrigger;
    objectMenu = null;
    objectMenuTrigger = null;
    if (restoreFocus && trigger) queueMicrotask(() => trigger.focus());
  }

  async function openMenu(profile: ConnectionProfile, x: number, y: number, trigger: HTMLElement | null) {
    closeObjectMenu(false);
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
    const target = event.target as Element | null;
    if (menu) {
      if (!target?.closest('[data-profile-menu]') && !target?.closest('[data-menu-trigger]')) {
        closeMenu(false);
      }
    }
    if (objectMenu) {
      if (!target?.closest('[data-object-menu]') && !target?.closest('[data-object-actions]')) {
        closeObjectMenu(false);
      }
    }
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    if (objectMenu) {
      event.preventDefault();
      closeObjectMenu(true);
    } else if (menu) {
      event.preventDefault();
      closeMenu(true);
    }
  }

  async function duplicateProfile(p: ConnectionProfile) {
    closeMenu(true);
    await run('duplicate-profile', async () => {
      const copy = await bridge.duplicateProfile(p.id);
      setProfiles(await bridge.listProfiles());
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
        setProfiles(await bridge.listProfiles());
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
    void run(id, async () => {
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
      }
    }).then(async () => {
      await tick();
      importButton?.focus();
    });
  }

  const leafLabel = (o: DbObject) =>
    `${o.name}${o.kind === 'view' ? t('sidebar.viewSuffix') : ''}`;

  function detailMatchesTerm(detail: ObjectDetail, term: string) {
    return (
      detail.columns.some(
        (column) =>
          column.name.toLowerCase().includes(term) || column.typeName.toLowerCase().includes(term)
      ) ||
      detail.indexes.some(
        (index) =>
          index.name.toLowerCase().includes(term) ||
          index.columns.some((column) => column.toLowerCase().includes(term))
      )
    );
  }

  function objectMatchesTerm(p: ConnectionProfile, object: DbObject, term: string) {
    const haystacks = [object.name, `${object.schema}.${object.name}`, object.kind, leafLabel(object)];
    const detail = objectDetails[objectKey(p.id, object.schema, object.name)];
    if (detail && detailMatchesTerm(detail, term)) return true;
    return haystacks.some((value) => value.toLowerCase().includes(term));
  }

  function treeGroups(p: ConnectionProfile): TreeSchemaNode[] {
    const term = filter.trim().toLowerCase();
    const schemas = p.engine === 'redis' ? [redisSchema(p)] : (treeSchemas[p.id] ?? []);
    const categories = categoriesFor(p.engine);
    const groups: TreeSchemaNode[] = [];
    for (const schema of schemas) {
      const schemaMatch = term !== '' && schema.toLowerCase().includes(term);
      const loaded =
        p.engine === 'redis' ? !!redisCatalogs[p.id] : !!schemaLoaded[p.id]?.[schema];
      const loading =
        p.engine === 'redis' ? !!redisCatalogs[p.id]?.loading : !!schemaLoading[p.id]?.[schema];
      const error = schemaErrors[p.id]?.[schema] ?? '';
      const all = schemaObjectList(p, schema);
      const visibleCategories: TreeCategoryNode[] = [];
      for (const category of categories) {
        const categoryObjects = all.filter((object) => categoryForKind(object.kind) === category);
        const categoryMatch =
          term !== '' && t(`sidebar.category.${category}`).toLowerCase().includes(term);
        let objects = categoryObjects;
        if (term && !schemaMatch && !categoryMatch) {
          objects = categoryObjects.filter((object) => objectMatchesTerm(p, object, term));
        }
        if (!objects.length) continue;
        visibleCategories.push({ category, objects });
      }
      const fallbackCount =
        p.engine === 'redis'
          ? all.length
          : (objects[p.id] ?? []).filter(
              (object) => object.schema === schema && object.kind !== 'notice'
            ).length;
      const total = term
        ? visibleCategories.reduce((count, category) => count + category.objects.length, 0)
        : loaded
          ? all.length
          : fallbackCount;
      if (term && !schemaMatch && !visibleCategories.length && p.engine !== 'redis') continue;
      groups.push({
        schema,
        categories: visibleCategories,
        total,
        loaded: loaded || p.engine === 'redis',
        loading,
        error
      });
    }
    return groups;
  }

  function isSchemaExpanded(p: ConnectionProfile, schema: string) {
    if (filter.trim()) return true;
    const key = schemaKey(p.id, schema);
    if (key in expandedNodes) return !!expandedNodes[key];
    return (treeSchemas[p.id]?.length ?? 0) <= 1;
  }

  function isCategoryExpanded(p: ConnectionProfile, schema: string, category: CategoryKind) {
    if (filter.trim()) return true;
    const key = categoryKey(p.id, schema, category);
    if (key in expandedNodes) return !!expandedNodes[key];
    return true;
  }

  function isObjectExpanded(p: ConnectionProfile, object: DbObject) {
    const key = objectKey(p.id, object.schema, object.name);
    if (key in expandedNodes) return !!expandedNodes[key];
    const term = filter.trim().toLowerCase();
    if (term) {
      const detail = objectDetails[key];
      if (detail && detailMatchesTerm(detail, term)) return true;
    }
    return false;
  }

  function setExpanded(key: string, value: boolean) {
    expandedNodes = { ...expandedNodes, [key]: value };
  }

  function expandSchemaNode(p: ConnectionProfile, schema: string) {
    if (isDatabaseSwitchable(p.engine)) navigationState.setSchema(p.id, schema);
    setExpanded(schemaKey(p.id, schema), true);
    if (p.engine !== 'redis') void loadSchemaObjects(p, schema);
  }

  function toggleSchemaNode(p: ConnectionProfile, schema: string) {
    if (isDatabaseSwitchable(p.engine)) navigationState.setSchema(p.id, schema);
    if (isSchemaExpanded(p, schema)) setExpanded(schemaKey(p.id, schema), false);
    else expandSchemaNode(p, schema);
  }

  function toggleCategoryNode(p: ConnectionProfile, schema: string, category: CategoryKind) {
    const key = categoryKey(p.id, schema, category);
    setExpanded(key, !isCategoryExpanded(p, schema, category));
  }

  async function loadObjectDetail(p: ConnectionProfile, object: DbObject, force = false) {
    const key = objectKey(p.id, object.schema, object.name);
    if (!force && (objectDetails[key] || detailLoading[key])) return objectDetails[key] ?? null;
    detailLoading = { ...detailLoading, [key]: true };
    if (key in detailErrors) {
      const next = { ...detailErrors };
      delete next[key];
      detailErrors = next;
    }
    try {
      const detail = await bridge.describeObject(p.id, object.schema, object.name);
      objectDetails = { ...objectDetails, [key]: detail };
      return detail;
    } catch (e) {
      detailErrors = {
        ...detailErrors,
        [key]: errorMessage(e) || t('sidebar.metadataError')
      };
      return null;
    } finally {
      detailLoading = { ...detailLoading, [key]: false };
    }
  }

  function expandObjectNode(p: ConnectionProfile, object: DbObject) {
    setExpanded(objectKey(p.id, object.schema, object.name), true);
    void loadObjectDetail(p, object);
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
      schema: redisSchema(p),
      name: key,
      kind: 'key'
    };
    activeObject = { id: p.id, object };
    void session.openObject(p, object);
  }

  function openObjectQuery(p: ConnectionProfile, object: DbObject) {
    if (object.kind === 'key') openRedisKey(p, object.name);
    else openObject(p, object);
  }

  function toggleObjectNode(p: ConnectionProfile, object: DbObject) {
    const next = !isObjectExpanded(p, object);
    setExpanded(objectKey(p.id, object.schema, object.name), next);
    openObjectQuery(p, object);
    if (next) void loadObjectDetail(p, object);
  }

  function resolveObject(p: ConnectionProfile, schema: string, name: string): DbObject | null {
    if (p.engine === 'redis') return { schema, name, kind: 'key' };
    const loaded = schemaLoaded[p.id]?.[schema] ? (schemaObjects[p.id]?.[schema] ?? []) : [];
    return (
      loaded.find((object) => object.name === name) ??
      (objects[p.id] ?? []).find((object) => object.schema === schema && object.name === name) ??
      null
    );
  }

  function columnLabel(column: ObjectColumn) {
    const parts = [`${column.name} ${column.typeName}`];
    if (column.primaryKey) parts.push('PK');
    else if (column.references) parts.push('FK');
    else if (column.identity) parts.push(t('explorer.identity'));
    if (!column.nullable) parts.push('NOT NULL');
    return parts.join(' · ');
  }

  function sameObject(
    entry: { profile: ConnectionProfile; object: DbObject } | null,
    p: ConnectionProfile,
    object: DbObject
  ) {
    return (
      !!entry &&
      entry.profile.id === p.id &&
      entry.object.schema === object.schema &&
      entry.object.name === object.name
    );
  }

  async function openObjectMenu(
    p: ConnectionProfile,
    object: DbObject,
    x: number,
    y: number,
    trigger: HTMLElement | null
  ) {
    closeMenu(false);
    objectMenuTrigger = trigger;
    const left = Math.max(4, Math.min(x, window.innerWidth - 236));
    const top = Math.max(4, Math.min(y, window.innerHeight - 176));
    objectMenu = { profile: p, object, x: left, y: top };
    await tick();
    document.querySelector<HTMLButtonElement>('[data-object-menu] [role="menuitem"]')?.focus();
  }

  function toggleObjectMenu(event: MouseEvent, p: ConnectionProfile, object: DbObject) {
    event.stopPropagation();
    if (sameObject(objectMenu, p, object)) {
      closeObjectMenu(false);
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    void openObjectMenu(p, object, rect.right, rect.bottom + 4, event.currentTarget as HTMLElement);
  }

  function openObjectContextMenu(event: MouseEvent, p: ConnectionProfile, object: DbObject) {
    event.preventDefault();
    event.stopPropagation();
    void openObjectMenu(p, object, event.clientX, event.clientY, event.currentTarget as HTMLElement);
  }

  function onObjectMenuKeydown(event: KeyboardEvent) {
    const items = [
      ...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
    ];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeObjectMenu(true);
      return;
    }
    let next = index;
    if (event.key === 'ArrowDown') next = (index + 1) % items.length;
    else if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;
    event.preventDefault();
    items[next]?.focus();
  }

  function qualifiedName(p: ConnectionProfile, object: DbObject) {
    const doubleQuote = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const backtickQuote = (value: string) => '`' + value.replace(/`/g, '``') + '`';
    if (p.engine === 'postgresql') return `${doubleQuote(object.schema)}.${doubleQuote(object.name)}`;
    if (p.engine === 'mariadb') return `${backtickQuote(object.schema)}.${backtickQuote(object.name)}`;
    if (p.engine === 'sqlite') {
      return object.schema && object.schema !== 'main'
        ? `${doubleQuote(object.schema)}.${doubleQuote(object.name)}`
        : doubleQuote(object.name);
    }
    if (p.engine === 'mongodb') return `${object.schema}.${object.name}`;
    return object.name;
  }

  function openQueryAction(p: ConnectionProfile, object: DbObject) {
    closeObjectMenu(true);
    openObjectQuery(p, object);
  }

  function openStructureAction(p: ConnectionProfile, object: DbObject) {
    closeObjectMenu(false);
    detailDialog = { profile: p, object };
  }

  async function copyQualifiedAction(p: ConnectionProfile, object: DbObject) {
    const qualified = qualifiedName(p, object);
    closeObjectMenu(true);
    try {
      await writeClipboard(qualified);
      toasts.success('sidebar.qualifiedCopied', { name: qualified });
    } catch {
      toasts.errorText(t('sidebar.copyError'));
    }
  }

  async function refreshObjectAction(p: ConnectionProfile, object: DbObject) {
    closeObjectMenu(true);
    const key = objectKey(p.id, object.schema, object.name);
    const detail = await loadObjectDetail(p, object, true);
    if (!detail) {
      toasts.errorText(detailErrors[key] || t('sidebar.metadataError'));
      return;
    }
    setExpanded(key, true);
    toasts.success('sidebar.objectRefreshed', { name: object.name });
  }

  function onTreeKeydown(event: KeyboardEvent) {
    const tree = event.currentTarget as HTMLElement;
    const items = [...tree.querySelectorAll<HTMLElement>('[role="treeitem"]')];
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    const current = items[index];
    const type = current.dataset.nodeType;
    const key = current.dataset.nodeKey ?? '';
    const expanded = current.getAttribute('aria-expanded') === 'true';
    const schema = current.dataset.schema ?? '';
    const profile = profiles.find((item) => item.id === tree.dataset.treeProfile);
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      if (type === 'object' && profile) {
        event.preventDefault();
        const object = resolveObject(profile, schema, current.dataset.name ?? '');
        if (object) {
          const rect = current.getBoundingClientRect();
          void openObjectMenu(profile, object, rect.right, rect.bottom + 4, current);
        }
      }
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (type === 'schema' && profile) {
        if (!expanded) expandSchemaNode(profile, schema);
        else items.find((item) => item.dataset.parentKey === key)?.focus();
      } else if (type === 'category') {
        if (!expanded) setExpanded(key, true);
        else items.find((item) => item.dataset.parentKey === key)?.focus();
      } else if (type === 'object' && profile) {
        if (!expanded) {
          const object = resolveObject(profile, schema, current.dataset.name ?? '');
          if (object) expandObjectNode(profile, object);
        } else {
          items.find((item) => item.dataset.parentKey === key)?.focus();
        }
      }
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if ((type === 'schema' || type === 'category' || type === 'object') && expanded) {
        setExpanded(key, false);
      } else if (current.dataset.parentKey) {
        items.find((item) => item.dataset.nodeKey === current.dataset.parentKey)?.focus();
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

{#snippet treeForProfile(p: ConnectionProfile)}
  {const groups = $derived(treeGroups(p))}
  {#if groups.length || p.engine === 'redis'}
    <ul role="tree" aria-label={t('sidebar.treeAria', { name: p.name })} data-tree-profile={p.id}
      class="mb-1 border-l border-line pl-2" onkeydown={onTreeKeydown}>
      {#each groups as schemaNode, schemaIndex (schemaNode.schema)}
        {const sKey = $derived(schemaKey(p.id, schemaNode.schema))}
        {const sExpanded = $derived(isSchemaExpanded(p, schemaNode.schema))}
        {const sSelected = $derived(navigationState.schema(p.id) === schemaNode.schema)}
        <li role="none">
          <button type="button" role="treeitem" aria-level={1}
            aria-expanded={sExpanded ? 'true' : 'false'}
            aria-selected={sSelected ? 'true' : 'false'}
            aria-posinset={schemaIndex + 1} aria-setsize={groups.length}
            data-node-type="schema" data-node-key={sKey} data-schema={schemaNode.schema}
            class="flex min-h-8 w-full items-center gap-1 truncate rounded px-1.5 text-left font-medium text-fg hover:bg-bg"
            title={schemaNode.schema}
            onclick={() => toggleSchemaNode(p, schemaNode.schema)}>
            <ChevronRight size={13} aria-hidden="true" class={sExpanded ? 'rotate-90' : ''} />
            <span class="truncate">{schemaNode.schema}</span>
            <span class="ml-auto shrink-0 text-xs font-normal text-muted" aria-hidden="true">{schemaNode.total}</span>
          </button>
          {#if sExpanded}
            {#if schemaNode.error}
              <div role="alert" class="mx-1.5 mb-1 rounded-lg border border-line px-2 py-1 text-xs text-muted">
                {schemaNode.error}
              </div>
            {:else if schemaNode.loading && !schemaNode.categories.length}
              <div role="status" class="flex items-center gap-1.5 px-2 py-1 pl-4 text-xs text-muted">
                <Spinner /><span>{t('sidebar.loadingMetadata')}</span>
              </div>
            {:else if schemaNode.categories.length}
              <ul role="group" class="border-l border-line pl-1">
                {#each schemaNode.categories as category, categoryIndex (category.category)}
                  {const cKey = $derived(categoryKey(p.id, schemaNode.schema, category.category))}
                  {const cExpanded = $derived(isCategoryExpanded(p, schemaNode.schema, category.category))}
                  <li role="none">
                    <button type="button" role="treeitem" aria-level={2}
                      aria-expanded={cExpanded ? 'true' : 'false'}
                      aria-selected="false"
                      aria-posinset={categoryIndex + 1} aria-setsize={schemaNode.categories.length}
                      data-node-type="category" data-node-key={cKey} data-parent-key={sKey}
                      data-schema={schemaNode.schema} data-category={category.category}
                      class="flex min-h-8 w-full items-center gap-1 truncate rounded px-1.5 text-left text-muted hover:bg-bg hover:text-fg"
                      onclick={() => toggleCategoryNode(p, schemaNode.schema, category.category)}>
                      <ChevronRight size={12} aria-hidden="true" class={cExpanded ? 'rotate-90' : ''} />
                      <span class="truncate">{t(`sidebar.category.${category.category}`)}</span>
                      <span class="ml-auto shrink-0 text-xs text-muted" aria-hidden="true">{category.objects.length}</span>
                    </button>
                    {#if cExpanded}
                      <ul role="group" class="border-l border-line pl-1">
                        {#each category.objects as o, objectIndex (`${o.schema}.${o.name}`)}
                          {const oKey = $derived(objectKey(p.id, o.schema, o.name))}
                          {const oExpanded = $derived(isObjectExpanded(p, o))}
                          {const oSelected = $derived(activeObject?.id === p.id && activeObject.object.schema === o.schema && activeObject.object.name === o.name)}
                          {const detail = $derived(objectDetails[oKey])}
                          {const loadingDetail = $derived(!!detailLoading[oKey])}
                          {const detailError = $derived(detailErrors[oKey])}
                          <li role="none">
                            <div class="group flex items-center gap-0.5">
                              <button type="button" role="treeitem" aria-level={3}
                                aria-expanded={oExpanded ? 'true' : 'false'}
                                aria-selected={oSelected ? 'true' : 'false'}
                                aria-posinset={objectIndex + 1} aria-setsize={category.objects.length}
                                data-node-type="object" data-node-key={oKey} data-parent-key={cKey}
                                data-schema={o.schema} data-name={o.name} data-kind={o.kind}
                                class="flex min-h-8 min-w-0 flex-1 items-center gap-1 truncate rounded px-1.5 text-left text-muted hover:bg-bg hover:text-fg {oSelected ? 'font-medium text-fg' : ''}"
                                title={leafLabel(o)}
                                onclick={() => toggleObjectNode(p, o)}
                                oncontextmenu={(event) => openObjectContextMenu(event, p, o)}>
                                <ChevronRight size={12} aria-hidden="true" class={oExpanded ? 'rotate-90' : ''} />
                                <span class="truncate">{leafLabel(o)}</span>
                              </button>
                              <!-- Indicador de acciones solo para puntero; el teclado usa Menú/Mayús+F10. -->
                              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
                              <span class="icon-btn shrink-0 cursor-pointer"
                                data-object-actions="true"
                                aria-hidden="true"
                                title={t('sidebar.objectMenuAria', { name: leafLabel(o) })}
                                onclick={(event) => toggleObjectMenu(event, p, o)}>
                                <EllipsisVertical size={13} aria-hidden="true" />
                              </span>
                            </div>
                            {#if oExpanded}
                              <ul role="group" class="border-l border-line pl-1">
                                {#if loadingDetail && !detail}
                                  <li role="none">
                                    <div role="treeitem" aria-level={4} aria-disabled="true" aria-selected="false" tabindex="-1"
                                      class="flex min-h-8 items-center gap-1.5 px-1.5 pl-4 text-xs text-muted">
                                      <Spinner /><span>{t('sidebar.loadingMetadata')}</span>
                                    </div>
                                  </li>
                                {:else if detailError && !detail}
                                  <li role="none">
                                    <div role="treeitem" aria-level={4} aria-disabled="true" aria-selected="false" tabindex="-1"
                                      class="flex min-h-8 items-center px-1.5 pl-4 text-xs text-muted">{detailError}</div>
                                  </li>
                                {:else if detail?.columns.length}
                                  {#each detail.columns as column, columnIndex (column.name)}
                                    {const label = $derived(columnLabel(column))}
                                    <li role="none">
                                      <div role="treeitem" aria-level={4}
                                        aria-selected="false"
                                        aria-posinset={columnIndex + 1} aria-setsize={detail.columns.length}
                                        data-node-type="column" data-parent-key={oKey}
                                        tabindex="-1" title={label}
                                        class="flex min-h-8 items-center truncate rounded px-1.5 pl-5 text-left text-xs font-mono text-muted hover:bg-bg hover:text-fg">
                                        {label}
                                      </div>
                                    </li>
                                  {/each}
                                {:else if detail}
                                  <li role="none">
                                    <div role="treeitem" aria-level={4} aria-disabled="true" aria-selected="false" tabindex="-1"
                                      class="flex min-h-8 items-center px-1.5 pl-4 text-xs text-muted">{t('sidebar.noColumns')}</div>
                                  </li>
                                {/if}
                              </ul>
                            {/if}
                          </li>
                        {/each}
                      </ul>
                    {/if}
                  </li>
                {/each}
              </ul>
            {:else if !schemaNode.loading}
              <div class="px-1.5 py-1 pl-4 text-xs text-muted">{t('sidebar.noObjects')}</div>
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <div class="mb-2 border-l border-line pl-2">
      <EmptyState text={filter.trim() ? t('sidebar.noMatch') : t('sidebar.noObjects')} class="px-1.5 py-1" />
    </div>
  {/if}
{/snippet}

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
        {@render treeForProfile(p)}
        {#if p.engine === 'redis'}
          {#if redisCatalogs[p.id]?.keys.length}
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

{#if objectMenu}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div data-object-menu role="menu" tabindex="-1"
    aria-label={t('sidebar.objectMenuAria', { name: leafLabel(objectMenu.object) })}
    class="fixed z-50 min-w-52 rounded-xl border border-control bg-panel p-1 shadow-lg"
    style="left: {objectMenu.x}px; top: {objectMenu.y}px"
    onkeydown={onObjectMenuKeydown}>
    <button type="button" role="menuitem"
      class="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-bg"
      onclick={() => openStructureAction(objectMenu!.profile, objectMenu!.object)}>
      {t('sidebar.viewStructure')}
    </button>
    <button type="button" role="menuitem"
      class="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-bg"
      onclick={() => openQueryAction(objectMenu!.profile, objectMenu!.object)}>
      {t('sidebar.openQuery')}
    </button>
    <button type="button" role="menuitem"
      class="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-bg"
      onclick={() => void copyQualifiedAction(objectMenu!.profile, objectMenu!.object)}>
      <Copy size={14} aria-hidden="true" />
      {t('sidebar.copyQualified')}
    </button>
    <button type="button" role="menuitem"
      class="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-bg"
      onclick={() => void refreshObjectAction(objectMenu!.profile, objectMenu!.object)}>
      {t('sidebar.refreshObject')}
    </button>
  </div>
{/if}

{#if detailDialog}
  <ObjectDetailDialog profile={detailDialog.profile} object={detailDialog.object}
    onclose={() => (detailDialog = null)} />
{/if}

{#if profileImport}
  <ProfileImportDialog contents={profileImport.contents} preview={profileImport.preview}
    onimported={applyProfileImport} onclose={() => (profileImport = null)} />
{/if}
