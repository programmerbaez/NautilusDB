<script lang="ts">
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import { tick } from 'svelte';
  import { t } from '$lib/i18n';
  import { session, type Tab } from '$lib/stores/session.svelte';
  import { navigationState } from '$lib/stores/navigation.svelte';

  let editingId = $state<string | null>(null);
  let draft = $state('');

  async function focusTab(tab: Tab | undefined) {
    await tick();
    const target = tab ? document.getElementById(tab.id) : document.getElementById('new-tab-button');
    (target ?? document.getElementById('main-content'))?.focus();
  }

  async function closeTab(tab: Tab) {
    if (!session.requestClose(tab)) return;
    await focusTab(session.current ?? undefined);
  }

  async function startRename(tab: Tab) {
    editingId = tab.id;
    draft = tab.title;
    await tick();
    const input = document.getElementById(`rename-${tab.id}`) as HTMLInputElement | null;
    input?.focus();
    input?.select();
  }

  async function commitRename(tab: Tab, restoreFocus = true) {
    if (editingId !== tab.id) return;
    editingId = null;
    session.rename(tab, draft);
    if (restoreFocus) await focusTab(tab);
  }

  async function cancelRename(tab: Tab) {
    if (editingId !== tab.id) return;
    editingId = null;
    await focusTab(tab);
  }

  function onRenameKeydown(event: KeyboardEvent, tab: Tab) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commitRename(tab);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      void cancelRename(tab);
    }
  }

  const contextLabel = (tab: Tab) => {
    const context = navigationState.context(tab.profile);
    return context ? t('tabs.context', { database: context.database, schema: context.schema }) : '';
  };
  const contextTitle = (tab: Tab) => {
    const context = navigationState.context(tab.profile);
    return context ? t('tabs.contextTitle', { database: context.database, schema: context.schema }) : '';
  };

  function onTabKeydown(event: KeyboardEvent, tab: Tab, index: number) {
    if (event.key === 'F2') {
      event.preventDefault();
      void startRename(tab);
      return;
    }
    const tabs = session.tabs;
    let target: Tab | undefined;
    switch (event.key) {
      case 'ArrowRight':
        target = tabs[(index + 1) % tabs.length];
        break;
      case 'ArrowLeft':
        target = tabs[(index - 1 + tabs.length) % tabs.length];
        break;
      case 'Home':
        target = tabs[0];
        break;
      case 'End':
        target = tabs[tabs.length - 1];
        break;
      case 'Delete':
      case 'Backspace':
        event.preventDefault();
        void closeTab(tab);
        return;
      default:
        return;
    }
    event.preventDefault();
    if (!target) return;
    session.current = target;
    focusTab(target);
  }
</script>

<nav aria-label={t('tabs.aria')} class="flex min-w-0 items-center overflow-x-auto border-b border-line bg-panel">
  {#each session.tabs as tab, index (tab)}
    <div class="flex shrink-0 items-center gap-0.5 border-r border-line px-2 py-1 {tab === session.current ? 'bg-bg text-fg shadow-[inset_0_2px_0_var(--accent)]' : 'text-muted'}">
      {#if editingId === tab.id}
        <input id={`rename-${tab.id}`} class="field min-h-8 w-36 max-w-48" type="text"
          aria-label={t('tabs.renameInput')} maxlength="120" autocomplete="off"
          bind:value={draft}
          onkeydown={(event) => onRenameKeydown(event, tab)}
          onblur={() => void commitRename(tab, false)} />
      {:else}
        <button id={tab.id} type="button" aria-current={tab === session.current ? 'page' : undefined}
          aria-controls={tab === session.current ? 'workspace-panel' : undefined}
          class="min-h-8 max-w-48 truncate rounded px-1.5 text-left"
          title={t('tabs.title', { title: tab.title, profile: tab.profile.name })}
          onclick={() => (session.current = tab)}
          ondblclick={(event) => {
            event.preventDefault();
            void startRename(tab);
          }}
          onkeydown={(event) => onTabKeydown(event, tab, index)}>{tab.title}</button>
        {#if contextLabel(tab)}
          <span data-tab-context={tab.id}
            class="max-w-40 truncate rounded bg-panel px-1.5 py-0.5 text-[0.7rem] text-muted"
            title={contextTitle(tab)}>{contextLabel(tab)}</span>
        {/if}
      {/if}
      <button type="button" class="icon-btn" aria-label={t('tabs.rename', { title: tab.title })}
        title={t('tabs.rename', { title: tab.title })}
        onclick={() => void startRename(tab)}>
        <Pencil size={13} aria-hidden="true" />
      </button>
      <button type="button" class="icon-btn" aria-label={t('tabs.close', { title: tab.title })}
        title={t('tabs.close', { title: tab.title })}
        onclick={() => void closeTab(tab)}>
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  {/each}
  {#if session.current}
    <button id="new-tab-button" type="button" class="icon-btn ml-1" aria-label={t('tabs.new')} title={t('tabs.new')}
      onclick={() => session.add(session.current!.profile)}>
      <Plus size={15} aria-hidden="true" />
    </button>
  {/if}
</nav>
