<script lang="ts">
  import Sidebar from '$lib/components/layout/Sidebar.svelte';
  import Workspace from '$lib/components/layout/Workspace.svelte';
  import { session } from '$lib/stores/session.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import { getAppInfo } from '$lib/services/tauri-bridge';
  import { theme, type ThemePreference } from '$lib/stores/theme.svelte';
  import logo from './lib/logo.png';

  const themes: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'Sistema' },
    { value: 'light', label: 'Claro' },
    { value: 'dark', label: 'Oscuro' }
  ];
  const info = getAppInfo();
  const isMac = navigator.userAgent.includes('Mac');
</script>

<div class="grid h-full grid-rows-[40px_1fr_28px]">
  <header data-tauri-drag-region class="flex items-center justify-between border-b border-line bg-panel pr-3 {isMac ? 'pl-20' : 'pl-3'}">
    <strong class="pointer-events-none">NautilusDB</strong>
    <Select label="Tema" value={theme.preference} options={themes} onchange={(v) => theme.set(v)} />
  </header>

  <div class="grid min-h-0 grid-cols-[240px_1fr]">
    <Sidebar />
    {#if session.current}
      {#key session.current}<Workspace tab={session.current} />{/key}
    {:else}
      <main class="grid place-content-center justify-items-center gap-3 p-6 text-center">
      <img src={logo} alt="Logo de NautilusDB" class="size-32" />
      <h1 class="text-lg font-semibold">NautilusDB</h1>
      <p class="text-muted">Crea una conexión o abre una existente.</p>
    </main>
    {/if}
  </div>

  <footer class="flex items-center border-t border-line bg-panel px-3 text-muted">
    {#await info then data}
      {data ? `v${data.version} en ${data.os}` : 'Vista previa en navegador'}
    {:catch}
      <span class="text-accent">No se pudo contactar con el backend. Reinicia la app.</span>
    {/await}
  </footer>
</div>
