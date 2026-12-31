<script lang="ts">
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import { t } from '$lib/i18n';
  import { session } from '$lib/stores/session.svelte';
</script>

<nav aria-label={t('tabs.aria')} class="flex min-w-0 items-center overflow-x-auto border-b border-line bg-panel">
  {#each session.tabs as tab (tab)}
    <div class="flex shrink-0 items-center gap-1 border-r border-line px-3 py-1.5 {tab === session.current ? 'bg-bg shadow-[inset_0_2px_0_var(--accent)]' : 'text-muted'}">
      <button class="max-w-48 truncate" title={t('tabs.title', { title: tab.title, profile: tab.profile.name })} onclick={() => (session.current = tab)}>{tab.title}</button>
      <button aria-label={t('tabs.close', { title: tab.title })} onclick={() => session.close(tab)}><X size={12} /></button>
    </div>
  {/each}
  {#if session.current}
    <button class="px-2" aria-label={t('tabs.new')} title={t('tabs.new')} onclick={() => session.add(session.current!.profile)}><Plus size={14} /></button>
  {/if}
</nav>
