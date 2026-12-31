<script lang="ts">
  import EmptyState from '$lib/components/ui/EmptyState.svelte';
  import JsonTree from '$lib/components/viewers/JsonTree.svelte';
  import { t } from '$lib/i18n';
  import {
    redisHashPairs,
    redisListValues,
    redisScalarString,
    redisSetMembers,
    redisStreamEntries,
    redisZsetRows
  } from '$lib/edit/documents';

  let {
    documents,
    kind,
    keyName
  }: {
    documents: unknown[];
    kind: string;
    keyName: string;
  } = $props();

  const mode = $derived.by(() => {
    if (kind === 'string') {
      return redisScalarString(documents) === null ? 'json' : 'string';
    }
    if (kind === 'hash') return 'hash';
    if (kind === 'list') return 'list';
    if (kind === 'set') return 'set';
    if (kind === 'zset') return 'zset';
    if (kind === 'stream') return 'stream';
    return 'json';
  });
  const stringValue = $derived(kind === 'string' ? redisScalarString(documents) : null);
  const hashRows = $derived(mode === 'hash' ? redisHashPairs(documents) : []);
  const listRows = $derived(mode === 'list' ? redisListValues(documents) : []);
  const setRows = $derived(mode === 'set' ? redisSetMembers(documents) : []);
  const zsetRows = $derived(mode === 'zset' ? redisZsetRows(documents) : []);
  const streamRows = $derived(mode === 'stream' ? redisStreamEntries(documents) : []);
</script>

{#if !documents.length}
  <EmptyState text={t('redis.empty')} />
{:else if mode === 'string'}
  <div class="grid gap-1">
    <span class="text-xs text-muted">{t('redis.stringValue')}</span>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <pre tabindex="0" class="max-h-[60vh] overflow-auto rounded-lg border border-line bg-panel p-3 font-mono text-xs break-words whitespace-pre-wrap select-text">{JSON.stringify(stringValue)}</pre>
  </div>
{:else if mode === 'json'}
  {#each documents as document, i (i)}
    <div class="mb-3">
      <JsonTree name={String(i + 1)} value={document} open={documents.length === 1} />
    </div>
  {/each}
{:else}
  <div class="min-w-0 overflow-auto">
    <table class="w-full border-collapse text-left font-mono text-xs">
      <caption class="sr-only">{t('redis.valueCaption', { key: keyName })}</caption>
      {#if mode === 'hash'}
        <thead>
          <tr>
            <th scope="col" class="border-b border-line px-2 py-1 font-semibold text-muted">{t('redis.hashField')}</th>
            <th scope="col" class="border-b border-line px-2 py-1 font-semibold text-muted">{t('redis.hashValue')}</th>
          </tr>
        </thead>
        <tbody>
          {#each hashRows as row (row.field)}
            <tr class="border-b border-line/60">
              <td class="px-2 py-1 align-top break-all whitespace-pre-wrap select-text">{row.field}</td>
              <td class="px-2 py-1 align-top break-all whitespace-pre-wrap select-text">{row.value}</td>
            </tr>
          {/each}
        </tbody>
      {:else if mode === 'list'}
        <thead>
          <tr>
            <th scope="col" class="border-b border-line px-2 py-1 font-semibold text-muted">{t('redis.listIndex')}</th>
            <th scope="col" class="border-b border-line px-2 py-1 font-semibold text-muted">{t('redis.listValue')}</th>
          </tr>
        </thead>
        <tbody>
          {#each listRows as value, index (index)}
            <tr class="border-b border-line/60">
              <td class="px-2 py-1 align-top text-muted select-text">{index}</td>
              <td class="px-2 py-1 align-top break-all whitespace-pre-wrap select-text">{value}</td>
            </tr>
          {/each}
        </tbody>
      {:else if mode === 'set'}
        <thead>
          <tr>
            <th scope="col" class="border-b border-line px-2 py-1 font-semibold text-muted">{t('redis.setMember')}</th>
          </tr>
        </thead>
        <tbody>
          {#each setRows as member, index (index)}
            <tr class="border-b border-line/60">
              <td class="px-2 py-1 align-top break-all whitespace-pre-wrap select-text">{member}</td>
            </tr>
          {/each}
        </tbody>
      {:else if mode === 'zset'}
        <thead>
          <tr>
            <th scope="col" class="border-b border-line px-2 py-1 font-semibold text-muted">{t('redis.zsetMember')}</th>
            <th scope="col" class="border-b border-line px-2 py-1 font-semibold text-muted">{t('redis.zsetScore')}</th>
          </tr>
        </thead>
        <tbody>
          {#each zsetRows as row, index (index)}
            <tr class="border-b border-line/60">
              <td class="px-2 py-1 align-top break-all whitespace-pre-wrap select-text">{row.member}</td>
              <td class="px-2 py-1 align-top select-text">{row.score ?? '—'}</td>
            </tr>
          {/each}
        </tbody>
      {:else if mode === 'stream'}
        <thead>
          <tr>
            <th scope="col" class="border-b border-line px-2 py-1 font-semibold text-muted">{t('redis.streamId')}</th>
            <th scope="col" class="border-b border-line px-2 py-1 font-semibold text-muted">{t('redis.streamFields')}</th>
          </tr>
        </thead>
        <tbody>
          {#each streamRows as entry (entry.id)}
            <tr class="border-b border-line/60">
              <td class="px-2 py-1 align-top whitespace-nowrap select-text">{entry.id}</td>
              <td class="px-2 py-1 align-top select-text">
                {#each entry.fields as field (field.field)}
                  <div class="break-all whitespace-pre-wrap"><span class="text-muted">{field.field}</span> = {field.value}</div>
                {:else}
                  <span class="text-muted">{t('redis.streamEmpty')}</span>
                {/each}
              </td>
            </tr>
          {/each}
        </tbody>
      {/if}
    </table>
  </div>
{/if}
