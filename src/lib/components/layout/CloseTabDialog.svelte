<script lang="ts">
  import { tick } from 'svelte';
  import { modal } from '$lib/attachments/modal';
  import { t } from '$lib/i18n';
  import { session } from '$lib/stores/session.svelte';

  let { onclose }: { onclose: () => void } = $props();

  async function confirm() {
    const tab = session.pendingClose;
    if (!tab) {
      onclose();
      return;
    }
    session.confirmClose();
    onclose();
    await tick();
    const current = session.current;
    const target = current
      ? document.getElementById(current.id)
      : (document.getElementById('new-tab-button') ?? document.getElementById('main-content'));
    target?.focus();
  }
</script>

<dialog aria-labelledby="close-tab-title" {@attach modal} onclose={onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[460px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id="close-tab-title" data-dialog-title tabindex="-1" class="text-base font-semibold">
      {t('tabs.closeDirtyTitle')}
    </h2>
    <p class="break-words text-muted select-text">
      {t('tabs.closeDirtyMessage', { title: session.pendingClose?.title ?? '' })}
    </p>
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" onclick={onclose}>{t('confirm.cancel')}</button>
      <button type="button" class="btn bg-accent text-bg" onclick={confirm}>
        {t('tabs.closeDirtyConfirm')}
      </button>
    </div>
  </div>
</dialog>
