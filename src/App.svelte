<script lang="ts">
  import Sidebar from '$lib/components/layout/Sidebar.svelte';
  import Workspace from '$lib/components/layout/Workspace.svelte';
  import { session } from '$lib/stores/session.svelte';
  import TabBar from '$lib/components/layout/TabBar.svelte';
  import { workbench } from '$lib/stores/workbench.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import AboutDialog from '$lib/components/layout/AboutDialog.svelte';
  import { getAppInfo } from '$lib/services/tauri-bridge';
  import { theme, type ThemePreference } from '$lib/stores/theme.svelte';
  import { updates } from '$lib/stores/updates.svelte';
  import { isTauri } from '@tauri-apps/api/core';
  import { onMount } from 'svelte';
  import logo from './lib/logo.png';

  const themes: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'Sistema' },
    { value: 'light', label: 'Claro' },
    { value: 'dark', label: 'Oscuro' }
  ];
  const info = getAppInfo();
  const isMac = navigator.userAgent.includes('Mac');
  let showAbout = $state(false);

  onMount(() => {
    if (!isTauri()) return;
    const timer = setTimeout(() => updates.check({ silent: true }), 2500);
    return () => clearTimeout(timer);
  });

  function shortcuts(e: KeyboardEvent) {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    const tab = session.current;
    if (key === 't' && tab) session.add(tab.profile);
    else if (key === 'w' && e.shiftKey && tab) session.close(tab);
    else if (key === 'k') document.getElementById('object-filter')?.focus();
    else if (/^[1-9]$/.test(key) && session.tabs[+key - 1]) session.current = session.tabs[+key - 1];
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
</script>

<svelte:window onkeydowncapture={shortcuts} />

<div class="grid h-full grid-rows-[40px_1fr_28px]">
  <header data-tauri-drag-region class="flex items-center justify-between border-b border-line bg-panel pr-3 {isMac ? 'pl-20' : 'pl-3'}">
    <strong class="pointer-events-none">NautilusDB</strong>
    <div class="flex items-center gap-2">
    {#if updates.update}
      <button class="btn border-accent py-0.5 text-accent" title="Hay una actualización disponible"
        onclick={() => (showAbout = true)}>Actualización v{updates.update.version}</button>
    {/if}
    <button class="btn py-0.5" title="Cambiar tamaño de letra del editor" onclick={() => workbench.cycleFont()}>Aa {workbench.fontSize}</button>
    <Select label="Tema" value={theme.preference} options={themes} onchange={(v) => theme.set(v)} />
    <button class="btn py-0.5" onclick={() => (showAbout = true)}>Acerca de</button>
    </div>
  </header>

  <div class="grid min-h-0 grid-cols-[240px_1fr]">
    <Sidebar />
    {#if session.current}
      <div class="flex min-h-0 min-w-0 flex-col">
        <TabBar />
        {#key session.current}<Workspace tab={session.current} />{/key}
      </div>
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

{#if showAbout}
  <AboutDialog onclose={() => (showAbout = false)} />
{/if}
