<script lang="ts">
  import AlertMessage from '$lib/components/ui/AlertMessage.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, t } from '$lib/i18n';

  let {
    title,
    message,
    confirmLabel,
    onconfirm,
    onclose
  }: {
    title: string;
    message: string;
    confirmLabel: string;
    onconfirm: () => Promise<void> | void;
    onclose: () => void;
  } = $props();

  let busy = $state(false);
  let error = $state('');
  const uid = $props.id();
  const titleId = `${uid}-title`;

  async function confirm() {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await onconfirm();
      onclose();
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }
</script>

<dialog aria-labelledby={titleId} {@attach modal} onclose={onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[460px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id={titleId} data-dialog-title tabindex="-1" class="text-base font-semibold">{title}</h2>
    <p class="break-words text-muted select-text">{message}</p>
    {#if error}<AlertMessage message={error} />{/if}
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" disabled={busy} onclick={onclose}>
        {t('transfer.cancel')}
      </button>
      <button type="button" class="btn bg-accent text-bg" disabled={busy} onclick={confirm}>
        {#if busy}<Spinner />{/if}
        {busy ? t('grid.deleting') : confirmLabel}
      </button>
    </div>
  </div>
</dialog>
