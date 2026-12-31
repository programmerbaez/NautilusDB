<script lang="ts">
  import { isTauri } from '@tauri-apps/api/core';
  import { save } from '@tauri-apps/plugin-dialog';
  import { errorMessage, exportDiagnostics, getAppInfo } from '$lib/services/tauri-bridge';
  import Select from '$lib/components/ui/Select.svelte';
  import { updates, type UpdateChannel } from '$lib/stores/updates.svelte';
  import type { AppInfo } from '$lib/types/database';

  let { onclose }: { onclose: () => void } = $props();
  let info = $state<AppInfo | null>(null);
  let busy = $state(false);
  let status = $state('');
  let failed = $state(false);
  const engines = ['PostgreSQL', 'MariaDB / MySQL', 'SQLite', 'MongoDB', 'Redis'];
  const channels: { value: UpdateChannel; label: string }[] = [
    { value: 'stable', label: 'Estable' },
    { value: 'beta', label: 'Beta' }
  ];
  const desktop = isTauri();

  function changeChannel(channel: UpdateChannel) {
    updates.setChannel(channel);
    if (desktop) updates.check();
  }

  getAppInfo()
    .then((data) => (info = data))
    .catch(() => {});

  async function exportDiagnostic() {
    busy = true;
    status = '';
    failed = false;
    try {
      const path = await save({
        title: 'Exportar diagnóstico',
        defaultPath: 'nautilus-diagnostico.json',
        filters: [{ name: 'Diagnóstico JSON', extensions: ['json'] }]
      });
      if (!path) return;
      const saved = await exportDiagnostics(path);
      status = `Diagnóstico guardado en ${saved}`;
    } catch (error) {
      failed = true;
      status = errorMessage(error);
    } finally {
      busy = false;
    }
  }

  const modal = (node: HTMLDialogElement) => node.showModal();
</script>

<dialog use:modal {onclose} aria-label="Acerca de NautilusDB"
  class="m-auto w-[440px] max-w-[92vw] rounded-2xl border border-line bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 class="text-base font-semibold">Acerca de NautilusDB</h2>
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      <dt class="text-muted">Versión</dt>
      <dd>{info ? `v${info.version}` : 'Vista previa en navegador'}</dd>
      <dt class="text-muted">Sistema</dt>
      <dd>{info?.os ?? '—'}</dd>
      <dt class="text-muted">Motores</dt>
      <dd>{engines.join(', ')}</dd>
    </dl>
    <div class="grid gap-2 border-t border-line pt-3">
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-sm font-semibold">Actualizaciones</h3>
        <Select label="Canal de actualizaciones" value={updates.channel} options={channels}
          onchange={changeChannel} />
      </div>
      {#if updates.update}
        <p class="text-sm">
          Nueva versión <strong>v{updates.update.version}</strong> disponible
          (tienes v{updates.update.currentVersion}).
        </p>
        {#if updates.update.body}
          <pre class="max-h-28 overflow-auto rounded-lg border border-line bg-bg/60 p-2 text-xs whitespace-pre-wrap text-muted select-text">{updates.update.body}</pre>
        {/if}
      {/if}
      <p role="status" class="min-h-5 text-xs break-words select-text {updates.error ? 'text-accent' : 'text-muted'}">
        {updates.error || updates.status || (desktop
          ? 'Las actualizaciones se verifican con la firma del canal seleccionado.'
          : 'Disponible solo en la app de escritorio')}
      </p>
      <div class="flex justify-end gap-2">
        {#if updates.update}
          <button type="button" class="btn bg-accent text-bg" disabled={updates.installing || !desktop}
            onclick={() => updates.install()}>
            {updates.installing ? 'Instalando…' : 'Instalar y reiniciar'}
          </button>
        {/if}
        <button type="button" class="btn" disabled={updates.checking || updates.installing || !desktop}
          onclick={() => updates.check()}>
          {updates.checking ? 'Buscando…' : 'Buscar actualizaciones'}
        </button>
      </div>
    </div>
    <p class="text-muted">
      El diagnóstico incluye la versión, el sistema, los motores, las conexiones recientes y los
      errores recientes redactados. Los registros locales se guardan en la carpeta de configuración.
    </p>
    <p role="status" class="min-h-5 break-words select-text {failed ? 'text-accent' : 'text-muted'}">
      {busy ? 'Exportando…' : status}
    </p>
    <div class="flex justify-end gap-2">
      <button type="button" class="btn" onclick={onclose}>Cerrar</button>
      <button type="button" class="btn bg-accent text-bg" disabled={busy || !desktop}
        title={desktop ? 'Guardar un archivo de diagnóstico' : 'Disponible solo en la app de escritorio'}
        onclick={exportDiagnostic}>Exportar diagnóstico</button>
    </div>
  </div>
</dialog>
