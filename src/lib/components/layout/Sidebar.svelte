<script lang="ts">
  import { open as pickFile } from '@tauri-apps/plugin-dialog';
  import Upload from '@lucide/svelte/icons/upload';
  import Database from '@lucide/svelte/icons/database';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import Trash from '@lucide/svelte/icons/trash-2';
  import Unplug from '@lucide/svelte/icons/unplug';
  import { tick } from 'svelte';
  import ConnectionDialog from './ConnectionDialog.svelte';
  import ExportDataDialog from './ExportDataDialog.svelte';
  import ImportDataDialog from './ImportDataDialog.svelte';
  import EmptyState from '$lib/components/ui/EmptyState.svelte';
  import Skeleton from '$lib/components/ui/Skeleton.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { errorMessage, t } from '$lib/i18n';
  import { session } from '$lib/stores/session.svelte';
  import { toasts } from '$lib/stores/toast.svelte';
  import { redisState } from '$lib/stores/redis.svelte';
  import { schemaCatalog } from '$lib/stores/schema';
  import * as bridge from '$lib/services/tauri-bridge';
  import type { ConnectionProfile, DbObject } from '$lib/types/database';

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
  let confirming = $state('');
  let busy = $state('');
  let loading = $state(true);
  let filter = $state('');
  let pending = $state<{ path: string; id: string; name: string } | null>(null);
  let activeObject = $state<{ id: string; object: DbObject } | null>(null);
  let importData = $state<{
    profile: ConnectionProfile;
    path: string | null;
    target: DbObject | null;
  } | null>(null);
  let exportData = $state<{ profile: ConnectionProfile; object: DbObject } | null>(null);
  let root: HTMLElement;
  let confirmButton = $state<HTMLButtonElement>();
  let importRun = $state<HTMLButtonElement>();
  let importButton = $state<HTMLButtonElement>();

  const blank = (): ConnectionProfile => ({
    id: '', name: '', engine: 'postgresql', host: 'localhost', port: 5432,
    database: 'postgres', user: 'postgres', sslMode: 'prefer',
    tlsCaPath: '', tlsClientCertPath: '', tlsClientKeyPath: '', tlsVerifyHostname: true,
    ssh: null, readOnly: false
  });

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
  const open = (p: ConnectionProfile) => run(p.id, async () => {
    if (!objects[p.id]) {
      const list = await bridge.connect(p.id);
      objects[p.id] = list;
      if (p.engine === 'redis') redisState.ensure(p.id, initialDb(p));
      if (sqlEngine(p.engine)) void schemaCatalog.prepare(p, list);
      else schemaCatalog.clear(p.id);
    }
    session.select(p);
  });
  const refresh = (id: string) => run(id, async () => {
    const p = profiles.find((item) => item.id === id);
    if (p?.engine === 'redis') {
      redisState.bump(id);
    } else {
      const list = await bridge.connect(id);
      objects[id] = list;
      if (p && sqlEngine(p.engine)) void schemaCatalog.prepare(p, list);
      else schemaCatalog.clear(id);
    }
  });
  const shut = (id: string) => run(id, async () => {
    await bridge.disconnect(id);
    delete objects[id];
    schemaCatalog.clear(id);
    clearRedis(id);
    if (activeObject?.id === id) activeObject = null;
    session.forget(id);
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
    delete objects[id];
    schemaCatalog.clear(id);
    clearRedis(id);
    session.forget(id);
    confirming = '';
    profiles = await bridge.listProfiles();
    toasts.success('toast.connectionDeleted');
    await tick();
    document.getElementById('object-filter')?.focus();
  });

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
        const list = await bridge.connect(id);
        objects[id] = list;
        const profile = profiles.find((item) => item.id === id);
        if (profile && sqlEngine(profile.engine)) {
          void schemaCatalog.prepare(profile, list);
        } else {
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

  const visible = (list: DbObject[]) =>
    list.filter((o) => `${o.schema}.${o.name}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const visibleTree = (list: DbObject[]) => visible(list).filter((o) => o.kind !== 'notice');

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
    let next = index;
    if (event.key === 'ArrowDown') next = Math.min(items.length - 1, index + 1);
    else if (event.key === 'ArrowUp') next = Math.max(0, index - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;
    event.preventDefault();
    items[next]?.focus();
  }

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
    {#each profiles as p (p.id)}
      <div class="flex flex-wrap items-center gap-1 py-1">
        <button type="button"
          class="flex min-h-8 min-w-28 flex-1 items-center gap-1.5 truncate rounded-lg px-1.5 text-left hover:bg-bg disabled:opacity-60 {session.current?.profile.id === p.id ? 'font-medium text-fg' : ''}"
          disabled={busy !== ''} title={t('sidebar.connect')}
          aria-label={busy === p.id ? t('sidebar.connecting', { name: p.name }) : t('sidebar.connectTo', { name: p.name })}
          aria-current={session.current?.profile.id === p.id ? 'true' : undefined}
          onclick={() => open(p)}>
          {#if busy === p.id}<Spinner />{/if}
          <span class="truncate">{p.name}</span>
        </button>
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
          <button type="button" class="icon-btn" title={t('sidebar.edit')}
            aria-label={t('sidebar.editNamed', { name: p.name })} disabled={busy !== ''}
            onclick={() => { clearRedis(p.id); delete objects[p.id]; schemaCatalog.clear(p.id); session.forget(p.id); editing = p; }}>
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
        {:else if visibleTree(objects[p.id]).length}
          <ul role="tree" aria-label={t('sidebar.treeAria', { name: p.name })} class="mb-2 border-l border-line pl-2"
            onkeydown={onTreeKeydown}>
            {#each visibleTree(objects[p.id]) as o, index (`${o.schema}.${o.name}`)}
              <li role="none">
                <button type="button" role="treeitem" aria-level={1} aria-selected="false"
                  aria-posinset={index + 1} aria-setsize={visibleTree(objects[p.id]).length}
                  class="flex min-h-8 w-full items-center truncate rounded px-1.5 text-left text-muted hover:bg-bg hover:text-fg"
                  title={objectLabel(o)} onclick={() => {
                    activeObject = { id: p.id, object: o };
                    session.openObject(p, o);
                  }}>{objectLabel(o)}</button>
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
    {:else}
      <EmptyState text={t('sidebar.empty')} class="px-1 py-2" />
    {/each}
  {/if}
</aside>

{#if editing}
  <ConnectionDialog profile={editing} onclose={() => (editing = null)}
    onsaved={() => { editing = null; reload(); }} />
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
