<script lang="ts">
  import { json } from '@codemirror/lang-json';
  import { MariaSQL, PostgreSQL, sql, SQLite } from '@codemirror/lang-sql';
  import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
  import { Prec } from '@codemirror/state';
  import { keymap } from '@codemirror/view';
  import { tags } from '@lezer/highlight';
  import { basicSetup, EditorView } from 'codemirror';
  import type { Tab } from '$lib/stores/session.svelte';

  let { tab, run }: { tab: Tab; run: () => void } = $props();
  let view: EditorView | undefined;

  const colors = HighlightStyle.define([
    { tag: tags.keyword, color: 'var(--accent)' },
    { tag: [tags.string, tags.number, tags.bool], color: 'var(--code-value)' },
    { tag: tags.comment, color: 'var(--muted)' }
  ]);
  const look = EditorView.theme({
    '&': { height: '100%', backgroundColor: 'var(--bg)', color: 'var(--fg)' },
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

  function mount(node: HTMLElement) {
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
        EditorView.updateListener.of((u) => {
          if (u.docChanged) tab.text = u.state.doc.toString();
        })
      ]
    });
    return { destroy: () => view?.destroy() };
  }

  $effect(() => {
    const text = tab.text;
    if (view && text !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    }
  });
</script>

<div use:mount class="h-full min-h-0 select-text"></div>
