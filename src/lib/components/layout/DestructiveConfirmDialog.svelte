<script lang="ts">
  import { t } from '$lib/i18n';
  import { modal } from '$lib/attachments/modal';
  import type { DestructiveKind } from '$lib/sql/destructive';

  let {
    query,
    kind,
    onconfirm,
    oncancel
  }: {
    query: string;
    kind: DestructiveKind;
    onconfirm: () => void;
    oncancel: () => void;
  } = $props();
</script>

<dialog aria-labelledby="confirm-title" {@attach modal} onclose={oncancel}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[440px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id="confirm-title" data-dialog-title tabindex="-1" class="text-base font-semibold">
      {t('confirm.title')}
    </h2>
    <p>{t('confirm.detected', { kind: kind.toUpperCase() })}</p>
    <p class="text-accent">{t(`confirm.detail.${kind}`)}</p>
    <div class="grid gap-1">
      <span class="text-muted">{t('confirm.queryLabel')}</span>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <pre tabindex="0" class="max-h-40 overflow-auto rounded-lg border border-line bg-bg/60 p-2 font-mono text-xs whitespace-pre-wrap break-words select-text">{query}</pre>
    </div>
    <p class="text-muted">{t('confirm.hint')}</p>
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" onclick={oncancel}>{t('confirm.cancel')}</button>
      <button type="button" class="btn bg-accent text-bg" onclick={onconfirm}>{t('confirm.execute')}</button>
    </div>
  </div>
</dialog>
