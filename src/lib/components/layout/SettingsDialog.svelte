<script lang="ts">
  import { i18n, t, type LocalePreference } from '$lib/i18n';
  import Select from '$lib/components/ui/Select.svelte';
  import { theme, type ThemePreference } from '$lib/stores/theme.svelte';

  let { onclose }: { onclose: () => void } = $props();

  const themes = $derived<{ value: ThemePreference; label: string }[]>([
    { value: 'system', label: t('theme.system') },
    { value: 'light', label: t('theme.light') },
    { value: 'dark', label: t('theme.dark') }
  ]);
  const languages = $derived<{ value: LocalePreference; label: string }[]>([
    { value: 'system', label: t('language.system') },
    { value: 'es', label: t('language.es') },
    { value: 'en', label: t('language.en') }
  ]);

  const modal = (node: HTMLDialogElement) => node.showModal();
</script>

<dialog use:modal {onclose} aria-label={t('settings.title')}
  class="m-auto w-[420px] max-w-[92vw] rounded-2xl border border-line bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 class="text-base font-semibold">{t('settings.title')}</h2>
    <section class="grid gap-2">
      <h3 class="text-sm font-semibold">{t('settings.appearance')}</h3>
      <div class="flex items-center justify-between gap-2">
        <span>{t('app.themeLabel')}</span>
        <Select label={t('app.themeLabel')} value={theme.preference} options={themes}
          onchange={(value) => theme.set(value)} />
      </div>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('settings.language')}</h3>
      <div class="flex items-center justify-between gap-2">
        <span>{t('language.label')}</span>
        <Select label={t('language.label')} value={i18n.preference} options={languages}
          onchange={(value) => i18n.set(value)} />
      </div>
      <p class="text-xs text-muted">{t('language.hint')}</p>
    </section>
    <div class="flex justify-end">
      <button type="button" class="btn" onclick={onclose}>{t('settings.close')}</button>
    </div>
  </div>
</dialog>
