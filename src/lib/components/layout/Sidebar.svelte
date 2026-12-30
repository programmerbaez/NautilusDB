<script lang="ts">
  import Database from '@lucide/svelte/icons/database';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash from '@lucide/svelte/icons/trash-2';
  import Unplug from '@lucide/svelte/icons/unplug';
  import ConnectionDialog from './ConnectionDialog.svelte';
  import { session } from '$lib/stores/session.svelte';
  import * as bridge from '$lib/services/tauri-bridge';
  import type { ConnectionProfile, DbObject } from '$lib/types/database';

  let profiles = $state<ConnectionProfile[]>([]);
  let objects = $state<Record<string, DbObject[]>>({});
  let editing = $state<ConnectionProfile | null>(null);
  let confirming = $state('');
  let busy = $state('');
  let error = $state('');

  const blank = (): ConnectionProfile => ({
    id: '', name: '', engine: 'postgresql', host: 'localhost', port: 5432,
    database: 'postgres', user: 'postgres', sslMode: 'prefer', ssh: null
  });

  async function run(id: string, action: () => Promise<void>) {
    busy = id;
    error = '';
    try {
      await action();
    } catch (e) {
      error = bridge.errorMessage(e);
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

  reload();
</script>

<aside class="min-h-0 overflow-auto border-r border-line bg-panel p-3">
  <div class="mb-2 flex items-center justify-between">
    <h2 class="flex items-center gap-2 font-semibold"><Database size={14} /> Conexiones</h2>
    <button aria-label="Nueva conexión" title="Nueva conexión" onclick={() => (editing = blank())}><Plus size={16} /></button>
  </div>
  {#if error}<p role="alert" class="mb-2 break-words text-accent select-text">{error}</p>{/if}
  {#each profiles as p (p.id)}
    <div class="flex items-center gap-1.5 py-1">
      <button class="min-w-0 flex-1 truncate text-left" disabled={busy !== ''} title="Conectar" onclick={() => open(p)}>
        {p.name}{busy === p.id ? '…' : ''}
      </button>
      {#if objects[p.id]}
        <button title="Actualizar" aria-label="Actualizar" onclick={() => refresh(p.id)}>↻</button>
        <button aria-label="Desconectar" title="Desconectar" onclick={() => shut(p.id)}><Unplug size={13} /></button>
      {/if}
      <button aria-label="Editar" title="Editar" onclick={() => { delete objects[p.id]; session.forget(p.id); editing = p; }}><Pencil size={13} /></button>
      {#if confirming === p.id}
        <button class="text-accent" onclick={() => remove(p.id)} onblur={() => (confirming = '')}>¿Eliminar?</button>
      {:else}
        <button aria-label="Eliminar" title="Eliminar" onclick={() => { confirming = p.id; }}><Trash size={13} /></button>
      {/if}
    </div>
    {#if objects[p.id]}
      <ul class="mb-2 border-l border-line pl-3 text-muted">
        {#each objects[p.id] as o (`${o.schema}.${o.name}`)}
          <li>
            <button class="w-full truncate text-left hover:text-fg" disabled={o.kind === 'notice'}
              onclick={() => session.openObject(p, o)}>
              {o.schema}.{o.name}{o.kind === 'view' ? ' (vista)' : ''}
            </button>
          </li>
        {:else}
          <li>Sin tablas ni vistas.</li>
        {/each}
      </ul>
    {/if}
  {:else}
    <p class="text-muted">Aún no hay conexiones.</p>
  {/each}
</aside>

{#if editing}
  <ConnectionDialog profile={editing} onclose={() => (editing = null)}
    onsaved={() => { editing = null; reload(); }} />
{/if}
