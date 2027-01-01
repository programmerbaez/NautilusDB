<script lang="ts">
  import AlertMessage from '$lib/components/ui/AlertMessage.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, t, type SshHostInfo } from '$lib/i18n';

  let {
    info,
    profileName,
    onconfirm,
    onclose
  }: {
    info: SshHostInfo;
    profileName: string;
    onconfirm: (fingerprint: string) => Promise<void>;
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
      await onconfirm(info.fingerprint);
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
    <h2 id={titleId} data-dialog-title tabindex="-1" class="text-base font-semibold">
      {t('sshTrust.title')}
    </h2>
    <p class="break-words text-muted">
      {t('sshTrust.body', { host: info.host, port: info.port, name: profileName })}
    </p>
    <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
      <dt class="text-muted">{t('sshTrust.host')}</dt>
      <dd class="break-all font-mono select-text">{info.host}:{info.port}</dd>
      <dt class="text-muted">{t('sshTrust.fingerprint')}</dt>
      <dd class="break-all font-mono select-text">{info.fingerprint}</dd>
      {#if info.algorithm}
        <dt class="text-muted">{t('sshTrust.algorithm')}</dt>
        <dd class="break-all font-mono select-text">{info.algorithm}</dd>
      {/if}
    </dl>
    <p class="text-muted">{t('sshTrust.hint')}</p>
    {#if error}<AlertMessage message={error} />{/if}
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" disabled={busy} onclick={onclose}>
        {t('sshTrust.cancel')}
      </button>
      <button type="button" class="btn bg-accent text-bg" disabled={busy} onclick={confirm}>
        {#if busy}<Spinner />{/if}
        {busy ? t('sshTrust.busy') : t('sshTrust.confirm')}
      </button>
    </div>
  </div>
</dialog>
