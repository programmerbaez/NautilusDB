<script lang="ts">
  import Database from '@lucide/svelte/icons/database';
  import { getAppInfo } from '$lib/services/tauri-bridge';
  import { theme, type ThemePreference } from '$lib/stores/theme.svelte';
  import logo from './lib/logo.png';

  const info = getAppInfo();
  const isMac = navigator.userAgent.includes('Mac');
</script>

<div class="grid h-full grid-rows-[40px_1fr_28px]">
  <header data-tauri-drag-region class="flex items-center justify-between border-b border-line bg-panel pr-3 {isMac ? 'pl-20' : 'pl-3'}">
    <strong class="pointer-events-none">NautilusDB</strong>
    <select aria-label="Tema" class="rounded border border-line bg-bg px-2 py-0.5"
      value={theme.preference}
      onchange={(e) => theme.set(e.currentTarget.value as ThemePreference)}>
      <option value="system">Sistema</option>
      <option value="light">Claro</option>
      <option value="dark">Oscuro</option>
    </select>
  </header>

  <div class="grid min-h-0 grid-cols-[240px_1fr]">
    <aside class="border-r border-line bg-panel p-3">
      <h2 class="mb-2 flex items-center gap-2 font-semibold"><Database size={14} /> Conexiones</h2>
      <p class="text-muted">Aún no hay conexiones.</p>
    </aside>
    <main class="grid place-content-center justify-items-center gap-3 p-6 text-center">
      <img src={logo} alt="Logo de NautilusDB" class="size-32" />
      <h1 class="text-lg font-semibold">NautilusDB</h1>
      <p class="text-muted">El gestor de conexiones llega en la Fase 1.</p>
    </main>
  </div>

  <footer class="flex items-center border-t border-line bg-panel px-3 text-muted">
    {#await info then data}
      {data ? `v${data.version} en ${data.os}` : 'Vista previa en navegador'}
    {:catch}
      <span class="text-accent">No se pudo contactar con el backend. Reinicia la app.</span>
    {/await}
  </footer>
</div>
