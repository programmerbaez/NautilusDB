<script lang="ts">
  import { i18n, t, type LocalePreference } from '$lib/i18n';
  import Select from '$lib/components/ui/Select.svelte';
  import { modal } from '$lib/attachments/modal';
  import { theme, type ThemePreference } from '$lib/stores/theme.svelte';
  import { PAGE_SIZES, workbench, type PageSize } from '$lib/stores/workbench.svelte';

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
  const pageSizes = $derived<{ value: PageSize; label: string }[]>(
    PAGE_SIZES.map((size) => ({ value: size, label: t('settings.pageSizeOption', { size }) }))
  );
</script>

<dialog aria-labelledby="settings-title" {@attach modal} {onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[420px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40">
  <div class="grid gap-3">
    <h2 id="settings-title" data-dialog-title tabindex="-1" class="text-base font-semibold">{t('settings.title')}</h2>
    <section class="grid gap-2">
      <h3 class="text-sm font-semibold">{t('settings.appearance')}</h3>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('app.themeLabel')}</span>
        <Select label={t('app.themeLabel')} value={theme.preference} options={themes}
          onchange={(value) => theme.set(value)} />
      </div>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('settings.language')}</h3>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('language.label')}</span>
        <Select label={t('language.label')} value={i18n.preference} options={languages}
          onchange={(value) => i18n.set(value)} />
      </div>
      <p class="text-muted">{t('language.hint')}</p>
    </section>
    <section class="grid gap-2 border-t border-line pt-3">
      <h3 class="text-sm font-semibold">{t('settings.results')}</h3>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span>{t('settings.pageSize')}</span>
        <Select label={t('settings.pageSize')} value={workbench.pageSize} options={pageSizes}
          onchange={(value) => workbench.setPageSize(value)} />
      </div>
      <p class="text-muted">{t('settings.pageSizeHint')}</p>
    </section>
    <div class="flex justify-end">
      <button type="button" class="btn" onclick={onclose}>{t('settings.close')}</button>
    </div>
  </div>
</dialog>
