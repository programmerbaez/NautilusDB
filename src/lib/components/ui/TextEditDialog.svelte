<script lang="ts">
  import AlertMessage from '$lib/components/ui/AlertMessage.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, t } from '$lib/i18n';

  let {
    title,
    label,
    initial,
    saveLabel,
    multiline = true,
    mono = true,
    validate,
    onsave,
    onclose
  }: {
    title: string;
    label: string;
    initial: string;
    saveLabel: string;
    multiline?: boolean;
    mono?: boolean;
    validate?: (text: string) => { ok: true; value: string } | { ok: false; message: string };
    onsave: (text: string) => Promise<void> | void;
    onclose: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let text = $state(initial);
  let busy = $state(false);
  let error = $state('');
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const fieldId = `${uid}-field`;

  async function save() {
    if (busy) return;
    error = '';
    let value = text;
    if (validate) {
      const checked = validate(text);
      if (!checked.ok) {
        error = checked.message;
        return;
      }
      value = checked.value;
    }
    busy = true;
    try {
      await onsave(value);
      onclose();
    } catch (e) {
      error = errorMessage(e);
    } finally {
      busy = false;
    }
  }
</script>

<dialog aria-labelledby={titleId} {@attach modal} onclose={onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[620px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id={titleId} data-dialog-title tabindex="-1" class="text-base font-semibold">{title}</h2>
    <label for={fieldId} class="grid gap-1">
      <span>{label}</span>
      {#if multiline}
        <textarea id={fieldId} class="field min-h-40 font-mono text-xs" bind:value={text} spellcheck="false"></textarea>
      {:else}
        <input id={fieldId} class="field {mono ? 'font-mono' : ''}" bind:value={text} spellcheck="false" />
      {/if}
    </label>
    {#if error}<AlertMessage message={error} />{/if}
    <div class="flex flex-wrap justify-end gap-2">
      <button type="button" class="btn" disabled={busy} onclick={onclose}>
        {t('transfer.cancel')}
      </button>
      <button type="button" class="btn bg-accent text-bg" disabled={busy} onclick={save}>
        {#if busy}<Spinner />{/if}
        {busy ? t('grid.saving') : saveLabel}
      </button>
    </div>
  </div>
</dialog>
