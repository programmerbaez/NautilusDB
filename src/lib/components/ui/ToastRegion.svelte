<script lang="ts">
  import Check from '@lucide/svelte/icons/circle-check';
  import Alert from '@lucide/svelte/icons/triangle-alert';
  import X from '@lucide/svelte/icons/x';
  import { t } from '$lib/i18n';
  import { toasts } from '$lib/stores/toast.svelte';
</script>

{#if toasts.items.length}
  <section class="toast-region" aria-label={t('toast.region')}>
    {#each toasts.items as toast (toast.id)}
      <div class="toast {toast.kind === 'error' ? 'toast-error' : ''}" role={toast.kind === 'error' ? 'alert' : 'status'}>
        <span class="flex min-w-0 items-center gap-2">
          {#if toast.kind === 'error'}
            <Alert size={15} class="shrink-0" aria-hidden="true" />
          {:else}
            <Check size={15} class="shrink-0 text-[var(--code-value)]" aria-hidden="true" />
          {/if}
          <span class="min-w-0 break-words">{t(toast.key, toast.params)}</span>
        </span>
        <button type="button" class="icon-btn" aria-label={t('toast.dismiss')} title={t('toast.dismiss')}
          onclick={() => toasts.dismiss(toast.id)}>
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    {/each}
  </section>
{/if}
