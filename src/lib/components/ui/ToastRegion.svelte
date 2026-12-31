<script lang="ts">
  import { onDestroy } from 'svelte';
  import Check from '@lucide/svelte/icons/circle-check';
  import Alert from '@lucide/svelte/icons/triangle-alert';
  import Copy from '@lucide/svelte/icons/copy';
  import X from '@lucide/svelte/icons/x';
  import { t } from '$lib/i18n';
  import { toasts, type ToastItem } from '$lib/stores/toast.svelte';
  import { writeClipboard } from '$lib/utils/clipboard';

  let copied = $state<number | null>(null);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;

  const toastText = (toast: ToastItem) =>
    toast.message ?? (toast.key ? t(toast.key, toast.params) : '');

  async function copyToast(toast: ToastItem) {
    try {
      await writeClipboard(toastText(toast));
      copied = toast.id;
      if (copiedTimer) clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => {
        if (copied === toast.id) copied = null;
      }, 2000);
    } catch {
      /* si el portapapeles no está disponible, el mensaje sigue visible */
    }
  }

  onDestroy(() => {
    if (copiedTimer) clearTimeout(copiedTimer);
  });
</script>

{#if toasts.items.length}
  <section class="toast-region" aria-label={t('toast.region')}>
    {#each toasts.items as toast (toast.id)}
      <div class="toast toast-{toast.kind}" role={toast.kind === 'error' ? 'alert' : 'status'}>
        <span class="flex min-w-0 items-center gap-2">
          {#if toast.kind === 'success'}
            <Check size={15} class="shrink-0 text-[var(--code-value)]" aria-hidden="true" />
          {:else}
            <Alert size={15} class="shrink-0 {toast.kind === 'warning' ? 'text-accent' : ''}" aria-hidden="true" />
          {/if}
          <span class="min-w-0 break-words select-text">{toastText(toast)}</span>
        </span>
        <span class="flex shrink-0 items-center">
          <button type="button" class="icon-btn"
            aria-label={copied === toast.id ? t('toast.copied') : t('toast.copy')}
            title={copied === toast.id ? t('toast.copied') : t('toast.copy')}
            onclick={() => copyToast(toast)}>
            {#if copied === toast.id}
              <Check size={14} aria-hidden="true" />
            {:else}
              <Copy size={14} aria-hidden="true" />
            {/if}
          </button>
          <button type="button" class="icon-btn" aria-label={t('toast.dismiss')} title={t('toast.dismiss')}
            onclick={() => toasts.dismiss(toast.id)}>
            <X size={14} aria-hidden="true" />
          </button>
        </span>
      </div>
    {/each}
  </section>
{/if}
