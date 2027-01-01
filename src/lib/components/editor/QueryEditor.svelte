<script lang="ts">
  import { untrack } from 'svelte';
  import { autocompletion } from '@codemirror/autocomplete';
  import { toggleLineComment } from '@codemirror/commands';
  import { json } from '@codemirror/lang-json';
  import { MariaSQL, PostgreSQL, sql, SQLite } from '@codemirror/lang-sql';
  import {
    HighlightStyle,
    ensureSyntaxTree,
    indentUnit,
    syntaxHighlighting,
    syntaxTree
  } from '@codemirror/language';
  import { linter, type Diagnostic } from '@codemirror/lint';
  import { Compartment, EditorState, Prec, StateField, type Extension } from '@codemirror/state';
  import { Decoration, EditorView, keymap, type DecorationSet } from '@codemirror/view';
  import { tags } from '@lezer/highlight';
  import { basicSetup } from 'codemirror';
  import { t } from '$lib/i18n';
  import { buildSqlCatalog, sqlCompletionSource } from '$lib/editor/sql-completion';
  import { formatSql, supportsSqlFormatting } from '$lib/editor/sql-format';
  import { MONGO_HELP } from '$lib/mongo/commands';
  import { REDIS_HELP } from '$lib/redis/commands';
  import { isSqlEngine } from '$lib/sql/destructive';
  import {
    lineColumn,
    resolveStatement,
    scanSql,
    type ResolvedStatement,
    type SqlIssueCode
  } from '$lib/sql/statements';
  import type { Tab } from '$lib/stores/session.svelte';
  import { schemaCatalog } from '$lib/stores/schema';
  import { navigationState } from '$lib/stores/navigation.svelte';
  import { workbench } from '$lib/stores/workbench.svelte';

  type ProblemCode = SqlIssueCode | 'syntax';

  interface EditorProblem {
    from: number;
    to: number;
    line: number;
    column: number;
    code: ProblemCode;
    message: string;
  }

  let { tab, run }: { tab: Tab; run: () => void } = $props();
  let view: EditorView | undefined;
  let helpOpen = $state(
    untrack(() => tab.profile.engine === 'mongodb' && tab.title.includes('.'))
  );
  let active = $state<ResolvedStatement | null>(null);
  let problems = $state<EditorProblem[]>([]);
  const aria = new Compartment();
  const wrap = new Compartment();
  const indent = new Compartment();
  const sqlMode = $derived(isSqlEngine(tab.profile.engine));
  const context = $derived(navigationState.context(tab.profile));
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
    '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' },
    '.cm-active-statement': {
      textDecoration: 'underline',
      textDecorationColor: 'var(--accent)',
      textDecorationThickness: '2px',
      textUnderlineOffset: '2px',
      textDecorationSkipInk: 'none'
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--panel)',
      color: 'var(--fg)',
      border: '1px solid var(--control)',
      borderRadius: '0.5rem',
      overflow: 'hidden'
    },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: 'var(--accent)',
      color: 'var(--bg)'
    },
    '.cm-completionDetail': { color: 'var(--muted)', fontStyle: 'normal' },
    '.cm-tooltip-autocomplete > ul > li[aria-selected] .cm-completionDetail': {
      color: 'var(--bg)'
    }
  });

  function messageFor(code: ProblemCode): string {
    switch (code) {
      case 'unterminated-string':
        return t('editor.unterminatedString');
      case 'unterminated-identifier':
        return t('editor.unterminatedIdentifier');
      case 'unterminated-comment':
        return t('editor.unterminatedComment');
      case 'unterminated-dollar':
        return t('editor.unterminatedDollar');
      case 'unclosed-paren':
        return t('editor.unclosedParen');
      case 'unmatched-paren':
        return t('editor.unmatchedParen');
      default:
        return t('editor.syntaxError');
    }
  }

  function treeErrorRanges(state: EditorState): { from: number; to: number }[] {
    const length = state.doc.length;
    if (!length) return [];
    const tree = ensureSyntaxTree(state, length, 40) ?? syntaxTree(state);
    const ranges: { from: number; to: number }[] = [];
    tree.iterate({
      enter(node) {
        if (!node.type.isError) return;
        let from = node.from;
        let to = node.to;
        if (from === to) {
          if (from < length) to = Math.min(length, from + 1);
          else if (from > 0) from = from - 1;
          else return false;
        }
        ranges.push({ from, to });
        return false;
      }
    });
    return ranges.slice(0, 20);
  }

  function editorProblems(state: EditorState, engine: string): EditorProblem[] {
    const text = state.doc.toString();
    const found: EditorProblem[] = [];
    if (isSqlEngine(engine)) {
      for (const issue of scanSql(text, { engine }).issues) {
        const position = lineColumn(text, issue.from);
        found.push({
          from: issue.from,
          to: Math.max(issue.to, issue.from + 1),
          line: position.line,
          column: position.column,
          code: issue.code,
          message: messageFor(issue.code)
        });
      }
    }
    if (isSqlEngine(engine) || engine === 'mongodb') {
      for (const range of treeErrorRanges(state)) {
        if (found.some((item) => range.from <= item.to && range.to >= item.from)) continue;
        const position = lineColumn(text, range.from);
        found.push({
          from: range.from,
          to: range.to,
          line: position.line,
          column: position.column,
          code: 'syntax',
          message: messageFor('syntax')
        });
      }
    }
    return found.sort((a, b) => a.from - b.from);
  }

  function problemText(problem: EditorProblem): string {
    return t('editor.problemAt', {
      line: problem.line,
      column: problem.column,
      message: problem.message
    });
  }

  function syncEditorState(state: EditorState, engine: string) {
    if (isSqlEngine(engine)) {
      const selection = state.selection.main;
      active = resolveStatement(state.doc.toString(), selection.from, selection.to, { engine });
    } else {
      active = null;
    }
    problems = editorProblems(state, engine);
  }

  function lintDiagnostics(state: EditorState, engine: string): Diagnostic[] {
    return editorProblems(state, engine).map((problem) => ({
      from: problem.from,
      to: Math.min(state.doc.length, Math.max(problem.to, problem.from + 1)),
      severity: 'error',
      message: problemText(problem)
    }));
  }

  function statementHighlight(engine: string): Extension {
    const build = (state: EditorState): DecorationSet => {
      const selection = state.selection.main;
      const resolved = resolveStatement(
        state.doc.toString(),
        selection.from,
        selection.to,
        { engine }
      );
      if (!resolved || resolved.to <= resolved.from) return Decoration.none;
      return Decoration.set([
        Decoration.mark({ class: 'cm-active-statement' }).range(resolved.from, resolved.to)
      ]);
    };
    const field = StateField.define<DecorationSet>({
      create: build,
      update(decorations, transaction) {
        if (!transaction.docChanged && !transaction.selection) return decorations;
        return build(transaction.state);
      }
    });
    return [field, EditorView.decorations.from(field)];
  }

  /** Ejecuta la sentencia bajo el cursor; si hay selección, ejecuta la selección. */
  export function current() {
    if (!view) return '';
    const { from, to } = view.state.selection.main;
    if (from !== to) return view.state.sliceDoc(from, to);
    const doc = view.state.doc.toString();
    if (isSqlEngine(tab.profile.engine)) {
      return resolveStatement(doc, from, to, { engine: tab.profile.engine })?.text ?? doc;
    }
    return doc;
  }

  export function format(): boolean {
    if (!view || !supportsSqlFormatting(tab.profile.engine)) return false;
    const { from, to, head } = view.state.selection.main;
    const selected = from !== to;
    const start = selected ? from : 0;
    const end = selected ? to : view.state.doc.length;
    const source = view.state.sliceDoc(start, end);
    const formatted = formatSql(source, tab.profile.engine, workbench.editorTabSize);
    if (formatted !== source) {
      const cursor = selected
        ? { anchor: start, head: start + formatted.length }
        : { anchor: start + Math.min(Math.max(0, head - start), formatted.length) };
      view.dispatch({
        changes: { from: start, to: end, insert: formatted },
        selection: cursor
      });
    }
    view.focus();
    return true;
  }

  export function toggleComment(): boolean {
    if (!view || !isSqlEngine(tab.profile.engine)) return false;
    const toggled = toggleLineComment(view);
    view.focus();
    return toggled;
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
      const keys = [{ key: 'Mod-Enter', run: () => (run(), true) }];
      if (isSqlEngine(engine)) {
        keys.push(
          { key: 'Mod-Shift-f', run: () => (format(), true) },
          { key: 'Mod-/', run: () => (toggleComment(), true) }
        );
      }
      const extensions: Extension[] = [
        Prec.highest(keymap.of(keys)),
        basicSetup, language, look, syntaxHighlighting(colors),
        wrap.of(workbench.editorWordWrap ? EditorView.lineWrapping : []),
        indent.of(indentExtensions(workbench.editorTabSize)),
        aria.of(EditorView.contentAttributes.of({ 'aria-label': label() })),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) tab.text = u.state.doc.toString();
          if (u.docChanged || u.selectionSet) syncEditorState(u.state, engine);
        })
      ];
      if (isSqlEngine(engine)) {
        extensions.push(
          statementHighlight(engine),
          autocompletion({
            override: [
              sqlCompletionSource(
                () =>
                  buildSqlCatalog(
                    engine,
                    schemaCatalog.objectsFor(tab.profile.id),
                    (schema, name) => schemaCatalog.columnsFor(tab.profile.id, schema, name)
                  ),
                {
                  function: t('editor.kindFunction'),
                  keyword: t('editor.kindKeyword'),
                  table: t('editor.kindTable'),
                  view: t('editor.kindView')
                }
              )
            ],
            activateOnTyping: true
          })
        );
      }
      if (engine !== 'redis') {
        extensions.push(linter((source) => lintDiagnostics(source.state, engine), { delay: 150 }));
      }
      view = new EditorView({
        parent: node,
        doc: tab.text,
        extensions
      });
      syncEditorState(view.state, engine);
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
  {#if tab.profile.engine === 'mongodb' && problems.length}
    <div role="status" aria-live="polite"
      class="shrink-0 border-t border-line bg-panel px-2 py-1 text-xs text-accent">
      <span class="block truncate" title={problemText(problems[0])}>{problemText(problems[0])}</span>
    </div>
  {:else if sqlMode}
    <div role="status" aria-live="polite"
      class="flex min-h-7 shrink-0 flex-wrap items-center gap-x-2 border-t border-line bg-panel px-2 py-1 text-xs">
      {#if problems.length}
        <span class="min-w-0 text-accent" title={problemText(problems[0])}>
          {problemText(problems[0])}{#if problems.length > 1}<span class="text-muted"> · {t('editor.moreProblems', { count: problems.length - 1 })}</span>{/if}
        </span>
      {:else if active}
        <span class="shrink-0 font-medium">
          {active.selection
            ? t('editor.selectionStatus')
            : t('editor.statementStatus', { index: active.index + 1, total: active.total })}
        </span>
        <span class="min-w-0 flex-1 truncate font-mono text-muted" title={active.text}>
          {active.text.replace(/\s+/g, ' ').trim()}
        </span>
      {:else}
        <span class="text-muted">{t('editor.noStatement')}</span>
      {/if}
      {#if context}
        <span class="ml-auto shrink-0 text-muted">{t('editor.context', { database: context.database, schema: context.schema })}</span>
      {/if}
    </div>
  {/if}
</div>
