<script lang="ts">
  import { open as pickFile } from '@tauri-apps/plugin-dialog';
  import Upload from '@lucide/svelte/icons/upload';
  import Database from '@lucide/svelte/icons/database';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash from '@lucide/svelte/icons/trash-2';
  import Unplug from '@lucide/svelte/icons/unplug';
  import ConnectionDialog from './ConnectionDialog.svelte';
  import { errorMessage, t } from '$lib/i18n';
  import type { MessageKey } from '$lib/i18n/catalog';
  import { session } from '$lib/stores/session.svelte';
  import * as bridge from '$lib/services/tauri-bridge';
  import type { ConnectionProfile, DbObject } from '$lib/types/database';

  let profiles = $state<ConnectionProfile[]>([]);
  let objects = $state<Record<string, DbObject[]>>({});
  let editing = $state<ConnectionProfile | null>(null);
  let confirming = $state('');
  let busy = $state('');
  let error = $state<unknown>(null);
  let errorKey = $state<MessageKey | null>(null);
  let notice = $state<number | null>(null);

  const blank = (): ConnectionProfile => ({
    id: '', name: '', engine: 'postgresql', host: 'localhost', port: 5432,
    database: 'postgres', user: 'postgres', sslMode: 'prefer', ssh: null
  });

  async function run(id: string, action: () => Promise<void>) {
    busy = id;
    error = null;
    errorKey = null;
    try {
      await action();
    } catch (e) {
      error = e;
    } finally {
      busy = '';
    }
  }

  const reload = () => run('', async () => { profiles = await bridge.listProfiles(); });
  const open = (p: ConnectionProfile) => run(p.id, async () => {
    if (!objects[p.id]) objects[p.id] = await bridge.connect(p.id);
    session.select(p);
  });
  const refresh = (id: string) => run(id, async () => { objects[id] = await bridge.connect(id); });
  const shut = (id: string) => run(id, async () => {
    await bridge.disconnect(id);
    delete objects[id];
    session.forget(id);
  });
  const remove = (id: string) => run(id, async () => {
    await bridge.deleteProfile(id);
    delete objects[id];
    session.forget(id);
    confirming = '';
    await bridge.listProfiles().then((list) => (profiles = list));
  });

  let pending = $state<{ path: string; id: string; name: string } | null>(null);

  /** SQLite se añade como conexión; un .sql se ejecuta en la conexión activa. */
  async function importFile() {
    error = null;
    errorKey = null;
    notice = null;
    pending = null;
    const path = await pickFile({
      filters: [{ name: t('sidebar.importFilterName'), extensions: ['sql', 'sqlite', 'sqlite3', 'db'] }]
    });
    if (!path) return;
    if (!path.toLowerCase().endsWith('.sql')) {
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
    if (!target || !objects[target.id] || ['mongodb', 'redis'].includes(target.engine)) {
      errorKey = 'sidebar.openSqlFirst';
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
        notice = affected;
      } finally {
        objects[id] = await bridge.connect(id);
      }
    });
  }

  let filter = $state('');
  const visible = (list: DbObject[]) =>
    list.filter((o) => `${o.schema}.${o.name}`.toLowerCase().includes(filter.trim().toLowerCase()));

  reload();
</script>

<aside class="min-h-0 overflow-auto border-r border-line bg-panel p-3">
  <div class="mb-2 flex items-center justify-between">
    <h2 class="flex items-center gap-2 font-semibold"><Database size={14} /> {t('sidebar.connections')}</h2>
    <button class="ml-auto mr-2" aria-label={t('sidebar.importAria')} title={t('sidebar.importTitle')} disabled={busy !== ''} onclick={importFile}><Upload size={15} /></button>
    <button aria-label={t('sidebar.newConnection')} title={t('sidebar.newConnection')} onclick={() => (editing = blank())}><Plus size={16} /></button>
  </div>
  {#if errorKey || error}
    <p role="alert" class="mb-2 break-words text-accent select-text">{errorKey ? t(errorKey) : errorMessage(error)}</p>
  {/if}
  <input id="object-filter" class="field mb-2" type="search" placeholder={t('sidebar.filterPlaceholder')} aria-label={t('sidebar.filterAria')}
    autocomplete="off" autocapitalize="off" spellcheck="false" bind:value={filter} />
  {#if pending}
    <div class="mb-2 rounded-lg border border-line p-2 break-words">
      <p>{t('sidebar.importConfirm', { file: pending.path.split(/[\\/]/).pop()!, name: pending.name })}</p>
      <div class="mt-2 flex gap-2">
        <button class="btn" onclick={() => (pending = null)}>{t('sidebar.cancel')}</button>
        <button class="btn bg-accent text-bg" onclick={confirmImport}>{t('sidebar.run')}</button>
      </div>
    </div>
  {/if}
  {#if notice !== null}<p role="status" class="mb-2 text-muted">{t('sidebar.importDone', { count: notice })}</p>{/if}
  {#each profiles as p (p.id)}
    <div class="flex items-center gap-1.5 py-1">
      <button class="min-w-0 flex-1 truncate text-left" disabled={busy !== ''} title={t('sidebar.connect')} onclick={() => open(p)}>
        {p.name}{busy === p.id ? '…' : ''}
      </button>
      {#if objects[p.id]}
        <button title={t('sidebar.refresh')} aria-label={t('sidebar.refresh')} onclick={() => refresh(p.id)}>↻</button>
        <button aria-label={t('sidebar.disconnect')} title={t('sidebar.disconnect')} onclick={() => shut(p.id)}><Unplug size={13} /></button>
      {/if}
      <button aria-label={t('sidebar.edit')} title={t('sidebar.edit')} onclick={() => { delete objects[p.id]; session.forget(p.id); editing = p; }}><Pencil size={13} /></button>
      {#if confirming === p.id}
        <button class="text-accent" onclick={() => remove(p.id)} onblur={() => (confirming = '')}>{t('sidebar.deleteConfirm')}</button>
      {:else}
        <button aria-label={t('sidebar.delete')} title={t('sidebar.delete')} onclick={() => { confirming = p.id; }}><Trash size={13} /></button>
      {/if}
    </div>
    {#if objects[p.id]}
      <ul class="mb-2 border-l border-line pl-3 text-muted">
        {#each visible(objects[p.id]) as o (`${o.schema}.${o.name}`)}
          <li>
            <button class="w-full truncate text-left hover:text-fg" disabled={o.kind === 'notice'}
              onclick={() => session.openObject(p, o)}>
              {['main', 'public'].includes(o.schema) ? '' : `${o.schema}.`}{o.kind === 'notice' ? t('sidebar.moreKeys') : o.name}{o.kind === 'view' ? t('sidebar.viewSuffix') : ''}
            </button>
          </li>
        {:else}
          <li>{filter ? t('sidebar.noMatch') : t('sidebar.noObjects')}</li>
        {/each}
      </ul>
    {/if}
  {:else}
    <p class="text-muted">{t('sidebar.empty')}</p>
  {/each}
</aside>

{#if editing}
  <ConnectionDialog profile={editing} onclose={() => (editing = null)}
    onsaved={() => { editing = null; reload(); }} />
{/if}
