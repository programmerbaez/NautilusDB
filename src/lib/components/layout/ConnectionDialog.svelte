<script lang="ts">
  import { open } from '@tauri-apps/plugin-dialog';
  import Select from '$lib/components/ui/Select.svelte';
  import { errorMessage, saveProfile, testConnection } from '$lib/services/tauri-bridge';
  import type { ConnectionProfile, Engine, SslMode } from '$lib/types/database';

  interface Props {
    profile: ConnectionProfile;
    onsaved: () => void;
    onclose: () => void;
  }
  let { profile, onsaved, onclose }: Props = $props();

  // svelte-ignore state_referenced_locally
  let form = $state({ ...profile, ssh: profile.ssh ? { ...profile.ssh } : null });
  let sshSecret = $state('');
  let password = $state('');
  let forget = $state(false);
  let busy = $state(false);
  let status = $state('');

  const sslOptions: { value: SslMode; label: string }[] = [
    { value: 'disable', label: 'Sin SSL' },
    { value: 'prefer', label: 'Preferir SSL' },
    { value: 'require', label: 'Exigir SSL' },
    { value: 'verify-full', label: 'Verificar certificado' }
  ];

  const engines: { value: Engine; label: string; port: number; user: string; database: string }[] = [
    { value: 'postgresql', label: 'PostgreSQL', port: 5432, user: 'postgres', database: 'postgres' },
    { value: 'mariadb', label: 'MariaDB / MySQL', port: 3306, user: 'root', database: '' },
    { value: 'mongodb', label: 'MongoDB', port: 27017, user: '', database: '' },
    { value: 'sqlite', label: 'SQLite', port: 0, user: '', database: '' },
    { value: 'redis', label: 'Redis', port: 6379, user: '', database: '0' }
  ];
  const sql = $derived(form.engine === 'postgresql' || form.engine === 'mariadb');

  function setEngine(value: Engine) {
    const { port, user, database } = engines.find((e) => e.value === value)!;
    Object.assign(form, { engine: value, port, user, database });
    form.sslMode = value === 'postgresql' || value === 'mariadb' ? 'prefer' : 'disable';
    if (value === 'sqlite') form.ssh = null;
  }

  async function pick() {
    const path = await open({ filters: [{ name: 'SQLite', extensions: ['sqlite', 'sqlite3', 'db'] }] });
    if (path) form.database = path;
  }

  const toggleSsh = (on: boolean) =>
    (form.ssh = on ? { host: '', port: 22, user: '', keyPath: '~/.ssh/id_ed25519' } : null);

  const secret = () => (forget ? '' : password || null);

  async function run(action: () => Promise<void>) {
    busy = true;
    status = '';
    try {
      await action();
    } catch (error) {
      status = errorMessage(error);
    } finally {
      busy = false;
    }
  }

  const test = () => run(async () => {
    await testConnection($state.snapshot(form), secret(), sshSecret || null);
    status = 'Conexión correcta.';
  });

  function save(event: SubmitEvent) {
    event.preventDefault();
    run(async () => {
      await saveProfile($state.snapshot(form), secret(), sshSecret || null);
      onsaved();
    });
  }

  const modal = (node: HTMLDialogElement) => node.showModal();
</script>

<dialog use:modal {onclose} class="m-auto max-h-[95vh] w-[420px] overflow-auto rounded-2xl border border-line bg-panel p-5 text-fg backdrop:bg-black/40">
  <form onsubmit={save} class="grid gap-3" autocomplete="off" autocapitalize="off" spellcheck="false">
    <h2 class="text-base font-semibold">{profile.id ? 'Editar conexión' : 'Nueva conexión'}</h2>
    <div class="flex items-center justify-between">
      <span>Motor</span>
      <Select label="Motor" value={form.engine} options={engines} onchange={setEngine} />
    </div>
    <label>Nombre<input class="field" bind:value={form.name} required /></label>
    {#if form.engine === 'sqlite'}
      <label>Archivo<input class="field" bind:value={form.database} required /></label>
      <button type="button" class="btn" onclick={pick}>Elegir archivo…</button>
    {:else}
    <div class="grid grid-cols-[1fr_96px] gap-2">
      <label>Host<input class="field" bind:value={form.host} required /></label>
      <label>Puerto<input class="field" type="number" min="1" max="65535" bind:value={form.port} required /></label>
    </div>
    <label>{form.engine === 'redis' ? 'Número de base' : 'Base de datos'}<input class="field" bind:value={form.database} /></label>
    <label>Usuario<input class="field" bind:value={form.user} required={sql} /></label>
    <label>Contraseña
      <input class="field" type="password" bind:value={password} disabled={forget}
        placeholder={profile.id ? 'Sin cambios' : ''} />
    </label>
    {#if profile.id}
      <label class="flex items-center gap-2"><input type="checkbox" bind:checked={forget} /> Borrar la contraseña guardada</label>
    {/if}
    <div class="flex items-center justify-between">
      <span>Cifrado</span>
      <Select label="Cifrado" value={form.sslMode} options={sslOptions.filter((o) => sql || o.value !== 'prefer')} onchange={(v) => (form.sslMode = v)} />
    </div>
    <label class="flex items-center gap-2">
      <input type="checkbox" checked={form.ssh !== null} onchange={(e) => toggleSsh(e.currentTarget.checked)} />
      Usar túnel SSH
    </label>
    {#if form.ssh}
      <div class="grid grid-cols-[1fr_96px] gap-2">
        <label>Servidor SSH<input class="field" bind:value={form.ssh.host} required /></label>
        <label>Puerto<input class="field" type="number" min="1" max="65535" bind:value={form.ssh.port} required /></label>
      </div>
      <label>Usuario SSH<input class="field" bind:value={form.ssh.user} required /></label>
      <label>Clave privada (vacío para usar contraseña)<input class="field" bind:value={form.ssh.keyPath} /></label>
      <label>{form.ssh.keyPath ? 'Passphrase de la clave' : 'Contraseña SSH'}
        <input class="field" type="password" bind:value={sshSecret} placeholder={profile.ssh ? 'Sin cambios' : ''} />
      </label>
      <p class="text-muted">El host de arriba se resuelve desde el servidor SSH.</p>
    {/if}
    {/if}
    <p role="status" class="min-h-5 break-words text-muted select-text">{busy ? 'Conectando…' : status}</p>
    <div class="flex justify-end gap-2">
      <button type="button" class="btn mr-auto" disabled={busy} onclick={test}>Probar</button>
      <button type="button" class="btn" onclick={onclose}>Cancelar</button>
      <button type="submit" class="btn bg-accent text-bg" disabled={busy}>Guardar</button>
    </div>
  </form>
</dialog>
