<script lang="ts">
  import { untrack } from 'svelte';
  import { json } from '@codemirror/lang-json';
  import { MariaSQL, PostgreSQL, sql, SQLite } from '@codemirror/lang-sql';
  import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
  import { Compartment, EditorState, Prec } from '@codemirror/state';
  import { keymap } from '@codemirror/view';
  import { tags } from '@lezer/highlight';
  import { basicSetup, EditorView } from 'codemirror';
  import { t } from '$lib/i18n';
  import { MONGO_HELP } from '$lib/mongo/commands';
  import { REDIS_HELP } from '$lib/redis/commands';
  import type { Tab } from '$lib/stores/session.svelte';
  import { workbench } from '$lib/stores/workbench.svelte';

  let { tab, run }: { tab: Tab; run: () => void } = $props();
  let view: EditorView | undefined;
  let helpOpen = $state(
    untrack(() => tab.profile.engine === 'mongodb' && tab.title.includes('.'))
  );
  const aria = new Compartment();
  const wrap = new Compartment();
  const indent = new Compartment();
  const label = () => t('workspace.editorAria', { title: tab.title });
  const indentExtensions = (size: number) => [
    indentUnit.of(' '.repeat(size)),
    EditorState.tabSize.of(size)
  ];

  const colors = HighlightStyle.define([
    { tag: tags.keyword, color: 'var(--accent)' },
    { tag: [tags.string, tags.number, tags.bool], color: 'var(--code-value)' },
    { tag: tags.comment, color: 'var(--muted)' }
  ]);
  const look = EditorView.theme({
    '&': { height: '100%', backgroundColor: 'var(--bg)', color: 'var(--fg)' },
    '&.cm-focused': { outline: '2px solid var(--accent)', outlineOffset: '-2px' },
    '.cm-content': { caretColor: 'var(--fg)' },
    '.cm-cursor': { borderLeftColor: 'var(--fg)' },
    '.cm-gutters': { backgroundColor: 'var(--panel)', color: 'var(--muted)', border: 'none' },
    '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' }
  });

  /** Ejecuta la selección si la hay; si no, todo el texto. */
  export function current() {
    if (!view) return '';
    const { from, to } = view.state.selection.main;
    return from === to ? view.state.doc.toString() : view.state.sliceDoc(from, to);
  }

  export function focus() {
    view?.focus();
  }

  function useExample(example: string) {
    if (view) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: example } });
      view.focus();
    } else {
      tab.text = example;
    }
  }

  function mount(node: HTMLElement) {
    return untrack(() => {
      const engine = tab.profile.engine;
      const language =
        engine === 'mongodb' ? [json()]
        : engine === 'redis' ? []
        : [sql({ dialect: engine === 'postgresql' ? PostgreSQL : engine === 'sqlite' ? SQLite : MariaSQL })];
      view = new EditorView({
        parent: node,
        doc: tab.text,
        extensions: [
          Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => (run(), true) }])),
          basicSetup, language, look, syntaxHighlighting(colors),
          wrap.of(workbench.editorWordWrap ? EditorView.lineWrapping : []),
          indent.of(indentExtensions(workbench.editorTabSize)),
          aria.of(EditorView.contentAttributes.of({ 'aria-label': label() })),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) tab.text = u.state.doc.toString();
          })
        ]
      });
      // CodeMirror fija tabindex=-1 en el scroller; con contenido desbordado debe ser enfocable por teclado.
      view.scrollDOM.tabIndex = 0;
      return () => {
        view?.destroy();
        view = undefined;
      };
    });
  }

  $effect(() => {
    const text = tab.text;
    if (view && text !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    }
  });

  $effect(() => {
    const next = label();
    view?.dispatch({ effects: aria.reconfigure(EditorView.contentAttributes.of({ 'aria-label': next })) });
  });

  $effect(() => {
    const wordWrap = workbench.editorWordWrap;
    const tabSize = workbench.editorTabSize;
    view?.dispatch({
      effects: [
        wrap.reconfigure(wordWrap ? EditorView.lineWrapping : []),
        indent.reconfigure(indentExtensions(tabSize))
      ]
    });
  });
</script>

<div class="flex h-full min-h-0 flex-col">
  {#if tab.profile.engine === 'redis'}
    <details bind:open={helpOpen} class="shrink-0 border-b border-line bg-panel px-2 py-1 text-xs">
      <summary class="min-h-8 cursor-pointer py-1 select-none">
        <span class="font-medium">{t('redis.helpTitle')}</span>
        <span class="text-muted"> · {t('redis.helpCommands')}</span>
      </summary>
      <div class="grid max-h-48 gap-1 overflow-auto py-1">
        <p class="text-muted">{t('redis.helpHint')}</p>
        {#each REDIS_HELP as item (item.example)}
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="btn font-mono text-xs" onclick={() => useExample(item.example)}>
              {item.example}
            </button>
            <span class="min-w-0 text-muted">{t(item.summaryKey)}</span>
          </div>
        {/each}
      </div>
    </details>
  {:else if tab.profile.engine === 'mongodb'}
    <details bind:open={helpOpen} class="shrink-0 border-b border-line bg-panel px-2 py-1 text-xs">
      <summary class="min-h-8 cursor-pointer py-1 select-none">
        <span class="font-medium">{t('mongo.helpTitle')}</span>
        <span class="text-muted"> · {t('mongo.helpCommands')}</span>
      </summary>
      <div class="grid max-h-48 gap-1 overflow-auto py-1">
        <p class="text-muted">{t('mongo.helpHint')}</p>
        {#each MONGO_HELP as item (item.operation)}
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="btn font-mono text-xs" title={item.template}
              onclick={() => useExample(item.template)}>
              {item.operation}
            </button>
            <span class="min-w-0 text-muted">{t(item.summaryKey)}</span>
          </div>
        {/each}
      </div>
    </details>
  {/if}
  <div {@attach mount} class="min-h-0 flex-1 select-text {workbench.editorLineNumbers ? '' : 'editor-no-gutters'}"></div>
</div>
