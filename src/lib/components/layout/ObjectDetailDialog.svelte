<script lang="ts">
  import { onMount } from 'svelte';
  import AlertMessage from '$lib/components/ui/AlertMessage.svelte';
  import Spinner from '$lib/components/ui/Spinner.svelte';
  import { modal } from '$lib/attachments/modal';
  import { errorMessage, t } from '$lib/i18n';
  import * as bridge from '$lib/services/tauri-bridge';
  import type { ConnectionProfile, DbObject, ObjectDetail } from '$lib/types/database';

  let {
    profile,
    object,
    onclose
  }: {
    profile: ConnectionProfile;
    object: DbObject;
    onclose: () => void;
  } = $props();

  type DetailTab = 'columns' | 'indexes' | 'ddl';
  const tabIds: DetailTab[] = ['columns', 'indexes', 'ddl'];
  let tab = $state<DetailTab>('columns');
  let detail = $state<ObjectDetail | null>(null);
  let loading = $state(true);
  let error = $state('');
  const uid = $props.id();
  const titleId = `${uid}-title`;

  const title = $derived(t('explorer.detailTitle', { name: `${object.schema}.${object.name}` }));
  const kindLabel = $derived.by(() => {
    const kind = detail?.kind ?? object.kind;
    if (kind === 'table' || kind === 'view' || kind === 'collection' || kind === 'key') {
      return t(`explorer.kind.${kind}`);
    }
    return kind;
  });

  function tabLabel(id: DetailTab) {
    if (id === 'columns') return t('explorer.tabColumns');
    if (id === 'indexes') return t('explorer.tabIndexes');
    return t('explorer.tabDdl');
  }

  function tabId(id: DetailTab) {
    return `${uid}-tab-${id}`;
  }

  function panelId(id: DetailTab) {
    return `${uid}-panel-${id}`;
  }

  function selectTab(id: DetailTab) {
    tab = id;
  }

  function onTabKeydown(event: KeyboardEvent, index: number) {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabIds.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabIds.length) % tabIds.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabIds.length - 1;
    else return;
    event.preventDefault();
    const target = tabIds[next];
    selectTab(target);
    queueMicrotask(() => {
      document.getElementById(tabId(target))?.focus();
    });
  }

  function columnKeyLabel(column: ObjectDetail['columns'][number]) {
    const marks: string[] = [];
    if (column.primaryKey) marks.push('PK');
    if (column.references) marks.push('FK');
    if (column.identity) marks.push(t('explorer.identity'));
    return marks.length ? marks.join(', ') : '—';
  }

  async function load() {
    loading = true;
    error = '';
    try {
      detail = await bridge.describeObject(profile.id, object.schema, object.name);
    } catch (e) {
      error = errorMessage(e) || t('explorer.loadError');
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
  });
</script>

<dialog
  aria-labelledby={titleId}
  {@attach modal}
  onclose={onclose}
  class="m-auto max-h-[calc(100dvh-1rem)] w-[760px] max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-control bg-panel p-5 text-fg backdrop:bg-black/40"
>
  <div class="grid gap-3">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div class="grid gap-1">
        <h2 id={titleId} data-dialog-title tabindex="-1" class="text-base font-semibold">{title}</h2>
        <span class="text-xs text-muted">
          {kindLabel}{#if detail?.objectType && detail.objectType !== detail.kind}
            {t('sidebar.type.badge', { type: detail.objectType })}
          {/if}
        </span>
      </div>
      <button type="button" class="btn" onclick={onclose}>{t('explorer.close')}</button>
    </div>

    {#if loading}
      <div role="status" class="flex items-center gap-2 py-4 text-muted">
        <Spinner />
        <span>{t('explorer.loading')}</span>
      </div>
    {:else if error}
      <AlertMessage message={error} />
    {:else if detail}
      <div role="tablist" aria-label={t('explorer.tabsAria')} class="flex flex-wrap gap-1 border-b border-line pb-1">
        {#each tabIds as id, index (id)}
          <button
            type="button"
            role="tab"
            id={tabId(id)}
            aria-selected={tab === id ? 'true' : 'false'}
            aria-controls={panelId(id)}
            tabindex={tab === id ? 0 : -1}
            class="min-h-8 rounded-lg px-3 text-sm {tab === id
              ? 'bg-bg font-medium text-fg'
              : 'text-muted hover:bg-bg hover:text-fg'}"
            onclick={() => selectTab(id)}
            onkeydown={(event) => onTabKeydown(event, index)}
          >
            {tabLabel(id)}
          </button>
        {/each}
      </div>

      {#if tab === 'columns'}
        <div role="tabpanel" id={panelId('columns')} aria-labelledby={tabId('columns')} class="grid gap-3">
          {#if detail.columns.length}
            <div class="overflow-auto">
              <table class="w-full text-left text-sm">
                <thead>
                  <tr class="text-xs uppercase tracking-wide text-muted">
                    <th scope="col" class="px-2 py-1">{t('explorer.columns.name')}</th>
                    <th scope="col" class="px-2 py-1">{t('explorer.columns.type')}</th>
                    <th scope="col" class="px-2 py-1">{t('explorer.columns.nullable')}</th>
                    <th scope="col" class="px-2 py-1">{t('explorer.columns.key')}</th>
                    <th scope="col" class="px-2 py-1">{t('explorer.columns.default')}</th>
                    <th scope="col" class="px-2 py-1">{t('explorer.columns.references')}</th>
                  </tr>
                </thead>
                <tbody>
                  {#each detail.columns as column (column.name)}
                    <tr class="border-t border-line">
                      <td class="px-2 py-1 font-mono">{column.name}</td>
                      <td class="px-2 py-1 font-mono text-muted">{column.typeName}</td>
                      <td class="px-2 py-1">{column.nullable ? t('explorer.yes') : t('explorer.no')}</td>
                      <td class="px-2 py-1">{columnKeyLabel(column)}</td>
                      <td class="px-2 py-1 font-mono text-muted">{column.defaultValue ?? '—'}</td>
                      <td class="px-2 py-1 font-mono text-muted">{column.references ?? '—'}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {:else}
            <p class="text-muted">{t('explorer.noColumns')}</p>
          {/if}

          {#if detail.foreignKeys.length}
            <div class="grid gap-1">
              <h3 class="text-xs font-semibold uppercase tracking-wide text-muted">{t('explorer.foreignKeys')}</h3>
              <ul class="grid gap-1 text-sm">
                {#each detail.foreignKeys as fk (fk.name)}
                  <li class="rounded-lg border border-line px-2 py-1">
                    <span class="font-mono">{fk.name}</span>
                    <span class="text-muted">
                      ({fk.columns.join(', ')}) → {fk.referencedSchema}.{fk.referencedTable}({fk.referencedColumns.join(', ')})
                    </span>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}
        </div>
      {:else if tab === 'indexes'}
        <div role="tabpanel" id={panelId('indexes')} aria-labelledby={tabId('indexes')} class="grid gap-2">
          {#if detail.indexes.length}
            <div class="overflow-auto">
              <table class="w-full text-left text-sm">
                <thead>
                  <tr class="text-xs uppercase tracking-wide text-muted">
                    <th scope="col" class="px-2 py-1">{t('explorer.indexes.name')}</th>
                    <th scope="col" class="px-2 py-1">{t('explorer.indexes.columns')}</th>
                    <th scope="col" class="px-2 py-1">{t('explorer.indexes.unique')}</th>
                    <th scope="col" class="px-2 py-1">{t('explorer.indexes.primary')}</th>
                    <th scope="col" class="px-2 py-1">{t('explorer.indexes.definition')}</th>
                  </tr>
                </thead>
                <tbody>
                  {#each detail.indexes as index (index.name)}
                    <tr class="border-t border-line">
                      <td class="px-2 py-1 font-mono">{index.name}</td>
                      <td class="px-2 py-1 font-mono">{index.columns.join(', ')}</td>
                      <td class="px-2 py-1">{index.unique ? t('explorer.yes') : t('explorer.no')}</td>
                      <td class="px-2 py-1">{index.primary ? t('explorer.yes') : t('explorer.no')}</td>
                      <td class="px-2 py-1 font-mono text-xs text-muted">{index.definition ?? '—'}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {:else}
            <p class="text-muted">{t('explorer.noIndexes')}</p>
          {/if}
        </div>
      {:else}
        <div role="tabpanel" id={panelId('ddl')} aria-labelledby={tabId('ddl')} class="grid gap-2">
          {#if detail.ddl.trim()}
            <pre class="max-h-96 overflow-auto rounded-xl border border-line bg-bg p-3 text-xs whitespace-pre-wrap">{detail.ddl}</pre>
          {:else}
            <p class="text-muted">{t('explorer.ddlEmpty')}</p>
          {/if}
        </div>
      {/if}
    {/if}
  </div>
</dialog>
