<script lang="ts">
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import { tick } from 'svelte';
  import { t } from '$lib/i18n';
  import { session, type Tab } from '$lib/stores/session.svelte';

  async function focusTab(tab: Tab | undefined) {
    await tick();
    const target = tab ? document.getElementById(tab.id) : document.getElementById('new-tab-button');
    (target ?? document.getElementById('main-content'))?.focus();
  }

  async function closeTab(tab: Tab, index: number) {
    session.close(tab);
    await tick();
    const next = session.tabs[Math.min(index, session.tabs.length - 1)];
    await focusTab(next);
  }

  function onTabKeydown(event: KeyboardEvent, tab: Tab, index: number) {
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
        closeTab(tab, index);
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
      <button id={tab.id} type="button" aria-current={tab === session.current ? 'page' : undefined}
        aria-controls={tab === session.current ? 'workspace-panel' : undefined}
        class="min-h-8 max-w-48 truncate rounded px-1.5 text-left"
        title={t('tabs.title', { title: tab.title, profile: tab.profile.name })}
        onclick={() => (session.current = tab)}
        onkeydown={(event) => onTabKeydown(event, tab, index)}>{tab.title}</button>
      <button type="button" class="icon-btn" aria-label={t('tabs.close', { title: tab.title })}
        title={t('tabs.close', { title: tab.title })}
        onclick={() => closeTab(tab, index)}>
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
