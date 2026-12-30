<script lang="ts">
  import Select from '$lib/components/ui/Select.svelte';
  import { errorMessage, saveProfile, testConnection } from '$lib/services/tauri-bridge';
  import type { ConnectionProfile, SslMode } from '$lib/types/database';

  interface Props {
    profile: ConnectionProfile;
    onsaved: () => void;
    onclose: () => void;
  }
  let { profile, onsaved, onclose }: Props = $props();

  // svelte-ignore state_referenced_locally
  let form = $state({ ...profile });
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
    await testConnection($state.snapshot(form), secret());
    status = 'Conexión correcta.';
  });

  function save(event: SubmitEvent) {
    event.preventDefault();
    run(async () => {
      await saveProfile($state.snapshot(form), secret());
      onsaved();
    });
  }

  const modal = (node: HTMLDialogElement) => node.showModal();
</script>

<dialog use:modal {onclose} class="m-auto w-[420px] overflow-visible rounded-2xl border border-line bg-panel p-5 text-fg backdrop:bg-black/40">
  <form onsubmit={save} class="grid gap-3" autocomplete="off" autocapitalize="off" spellcheck="false">
    <h2 class="text-base font-semibold">{profile.id ? 'Editar conexión' : 'Nueva conexión'} PostgreSQL</h2>
    <label>Nombre<input class="field" bind:value={form.name} required /></label>
    <div class="grid grid-cols-[1fr_96px] gap-2">
      <label>Host<input class="field" bind:value={form.host} required /></label>
      <label>Puerto<input class="field" type="number" min="1" max="65535" bind:value={form.port} required /></label>
    </div>
    <label>Base de datos<input class="field" bind:value={form.database} /></label>
    <label>Usuario<input class="field" bind:value={form.user} required /></label>
    <label>Contraseña
      <input class="field" type="password" bind:value={password} disabled={forget}
        placeholder={profile.id ? 'Sin cambios' : ''} />
    </label>
    {#if profile.id}
      <label class="flex items-center gap-2"><input type="checkbox" bind:checked={forget} /> Borrar la contraseña guardada</label>
    {/if}
    <div class="flex items-center justify-between">
      <span>Cifrado</span>
      <Select label="Cifrado" value={form.sslMode} options={sslOptions} onchange={(v) => (form.sslMode = v)} />
    </div>
    <p role="status" class="min-h-5 break-words text-muted select-text">{busy ? 'Conectando…' : status}</p>
    <div class="flex justify-end gap-2">
      <button type="button" class="btn mr-auto" disabled={busy} onclick={test}>Probar</button>
      <button type="button" class="btn" onclick={onclose}>Cancelar</button>
      <button type="submit" class="btn bg-accent text-bg" disabled={busy}>Guardar</button>
    </div>
  </form>
</dialog>
