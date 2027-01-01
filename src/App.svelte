<script lang="ts">
  import Sidebar from '$lib/components/layout/Sidebar.svelte';
  import Workspace from '$lib/components/layout/Workspace.svelte';
  import { session } from '$lib/stores/session.svelte';
  import TabBar from '$lib/components/layout/TabBar.svelte';
  import { workbench } from '$lib/stores/workbench.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import ToastRegion from '$lib/components/ui/ToastRegion.svelte';
  import AboutDialog from '$lib/components/layout/AboutDialog.svelte';
  import SettingsDialog from '$lib/components/layout/SettingsDialog.svelte';
  import HelpDialog from '$lib/components/layout/HelpDialog.svelte';
  import ShortcutsDialog from '$lib/components/layout/ShortcutsDialog.svelte';
  import CloseTabDialog from '$lib/components/layout/CloseTabDialog.svelte';
  import { t } from '$lib/i18n';
  import { getAppInfo } from '$lib/services/tauri-bridge';
  import { theme, type ThemePreference } from '$lib/stores/theme.svelte';
  import { updates } from '$lib/stores/updates.svelte';
  import { isTauri } from '@tauri-apps/api/core';
  import { onMount } from 'svelte';
  import logo from './lib/logo.png';

  const themes = $derived<{ value: ThemePreference; label: string }[]>([
    { value: 'system', label: t('theme.system') },
    { value: 'light', label: t('theme.light') },
    { value: 'dark', label: t('theme.dark') }
  ]);
  const info = getAppInfo();
  const isMac = navigator.userAgent.includes('Mac');
  let showAbout = $state(false);
  let showSettings = $state(false);
  let showHelp = $state(false);
  let showShortcuts = $state(false);

  onMount(() => {
    if (!isTauri()) return;
    const timer = setTimeout(() => updates.check({ silent: true }), 2500);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    session.persist();
  });

  function skipToContent(event: MouseEvent) {
    event.preventDefault();
    document.getElementById('main-content')?.focus();
  }

  function shortcuts(e: KeyboardEvent) {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'F1') {
      e.preventDefault();
      showHelp = true;
      return;
    }
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    const tab = session.current;
    if (key === ',') showSettings = true;
    else if (key === 't' && tab) session.add(tab.profile);
    else if (key === 'w' && e.shiftKey && tab) session.requestClose(tab);
    else if (key === 'k') document.getElementById('object-filter')?.focus();
    else if (/^[1-9]$/.test(key) && session.tabs[+key - 1]) session.current = session.tabs[+key - 1];
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
</script>

<svelte:window onkeydowncapture={shortcuts} />

<div class="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)_auto]">
  <a href="#main-content" class="skip-link" onclick={skipToContent}>{t('app.skipToContent')}</a>
  <header data-tauri-drag-region
    class="flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line bg-panel py-1 pr-3 {isMac ? 'pl-20' : 'pl-3'}">
    <strong class="pointer-events-none shrink-0">NautilusDB</strong>
    <div class="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
      {#if updates.update}
        <button type="button" class="btn border-accent py-0.5 text-accent" title={t('app.updateAvailableTitle')}
          onclick={() => (showAbout = true)}>{t('app.updateButton', { version: updates.update.version })}</button>
      {/if}
      <button type="button" class="btn py-0.5" title={t('app.fontSizeTitle')}
        onclick={() => workbench.cycleFont()}>{t('app.fontSizeButton', { size: workbench.fontSize })}</button>
      <Select label={t('app.themeLabel')} value={theme.preference} options={themes} onchange={(v) => theme.set(v)} />
      <button type="button" class="btn py-0.5" aria-label={t('help.shortcutsTitle')}
        onclick={() => (showShortcuts = true)}>{t('app.shortcuts')}</button>
      <button type="button" class="btn py-0.5" onclick={() => (showHelp = true)}>{t('app.help')}</button>
      <button type="button" class="btn py-0.5" onclick={() => (showSettings = true)}>{t('app.settings')}</button>
      <button type="button" class="btn py-0.5" onclick={() => (showAbout = true)}>{t('app.about')}</button>
    </div>
  </header>

  <div class="grid min-h-0 min-w-0 grid-cols-[clamp(150px,30vw,240px)_minmax(0,1fr)]">
    <Sidebar />
    {#if session.current}
      <div id="main-content" tabindex="-1" class="flex min-h-0 min-w-0 flex-col">
        <TabBar />
        {#key session.current}<Workspace tab={session.current} />{/key}
      </div>
    {:else}
      <main id="main-content" tabindex="-1" class="grid min-w-0 place-content-center justify-items-center gap-3 p-6 text-center">
        <img src={logo} alt={t('app.logoAlt')} class="size-32 max-w-full" />
        <h1 class="text-lg font-semibold">NautilusDB</h1>
        <p class="text-muted">{t('app.emptyHint')}</p>
      </main>
    {/if}
  </div>

  <footer class="flex min-w-0 items-center border-t border-line bg-panel px-3 py-0.5 text-muted">
    {#await info then data}
      <span class="min-w-0 break-words">{data ? t('app.footerVersion', { version: data.version, os: data.os }) : t('app.browserPreview')}</span>
    {:catch}
      <span class="text-accent">{t('app.backendError')}</span>
    {/await}
  </footer>
</div>

{#if showAbout}
  <AboutDialog onclose={() => (showAbout = false)} />
{/if}

{#if showSettings}
  <SettingsDialog onclose={() => (showSettings = false)} />
{/if}

{#if showHelp}
  <HelpDialog onclose={() => (showHelp = false)}
    onshortcuts={() => { showHelp = false; showShortcuts = true; }} />
{/if}

{#if showShortcuts}
  <ShortcutsDialog onclose={() => (showShortcuts = false)} />
{/if}

{#if session.pendingClose}
  <CloseTabDialog onclose={() => session.cancelClose()} />
{/if}

<ToastRegion />
