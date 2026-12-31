<script lang="ts" generics="T extends string | number">
  import Check from '@lucide/svelte/icons/check';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';

  interface Props {
    label: string;
    value: T;
    options: { value: T; label: string }[];
    onchange: (value: T) => void;
  }
  let { label, value, options, onchange }: Props = $props();

  let open = $state(false);
  let active = $state(0);
  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;

  const uid = $props.id();
  const listId = `${uid}-listbox`;
  const selectedLabel = $derived(options.find((o) => o.value === value)?.label ?? '');
  const selectedIndex = () => Math.max(0, options.findIndex((o) => o.value === value));

  $effect(() => {
    if (!open) return;
    const items = root?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [];
    items[Math.min(active, items.length - 1)]?.focus();
  });

  function openList() {
    active = selectedIndex();
    open = true;
  }

  function close(restoreFocus = true) {
    if (!open) return;
    open = false;
    if (restoreFocus) queueMicrotask(() => trigger?.focus());
  }

  function focusAdjacent(backwards: boolean) {
    const dialog = trigger.closest('dialog');
    const scope: ParentNode = dialog ?? document;
    const focusables = [
      ...scope.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ].filter((el) => el !== trigger && !root.contains(el) && el.getClientRects().length > 0);
    const fallback = dialog
      ? (backwards ? focusables[focusables.length - 1] : focusables[0]) ?? trigger
      : trigger;
    if (backwards) {
      const before = [...focusables].reverse().find(
        (el) => trigger.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING
      );
      (before ?? fallback).focus();
    } else {
      const after = focusables.find(
        (el) => trigger.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING
      );
      (after ?? fallback).focus();
    }
  }

  function onkeydown(e: KeyboardEvent) {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openList();
      }
      return;
    }
    switch (e.key) {
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        close();
        break;
      case 'ArrowDown':
        e.preventDefault();
        e.stopPropagation();
        active = (active + 1) % options.length;
        break;
      case 'ArrowUp':
        e.preventDefault();
        e.stopPropagation();
        active = (active - 1 + options.length) % options.length;
        break;
      case 'Home':
        e.preventDefault();
        e.stopPropagation();
        active = 0;
        break;
      case 'End':
        e.preventDefault();
        e.stopPropagation();
        active = options.length - 1;
        break;
      case 'Enter':
      case ' ': {
        e.preventDefault();
        e.stopPropagation();
        const option = options[active];
        if (option) {
          onchange(option.value);
          close();
        }
        break;
      }
      case 'Tab':
        e.preventDefault();
        open = false;
        focusAdjacent(e.shiftKey);
        break;
    }
  }
</script>

<svelte:window onpointerdown={(e) => { if (!root.contains(e.target as Node)) open = false; }} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div bind:this={root} class="relative" {onkeydown}
  onfocusout={(e) => {
    const next = e.relatedTarget as Node | null;
    if (next && !root.contains(next)) open = false;
  }}>
  <button bind:this={trigger} type="button" aria-haspopup="listbox" aria-expanded={open}
    aria-controls={open ? listId : undefined}
    class="glass flex min-h-8 w-full min-w-28 items-center justify-between gap-2 rounded-lg px-2.5 py-1"
    onclick={() => (open ? close() : openList())}>
    <span class="truncate"><span class="sr-only">{label}: </span>{selectedLabel}</span>
    <ChevronDown size={13} aria-hidden="true" />
  </button>
  {#if open}
    <div id={listId} role="listbox" aria-label={label}
      class="glass absolute right-0 z-20 mt-1 min-w-full rounded-xl p-1 whitespace-nowrap">
      {#each options as option (option.value)}
        <button type="button" role="option" tabindex="-1" aria-selected={option.value === value}
          class="flex min-h-8 w-full items-center justify-between gap-4 rounded-lg px-2.5 py-1 text-left hover:bg-accent/20 focus:bg-accent/20"
          onclick={() => { onchange(option.value); close(); }}>
          {option.label}
          <Check size={13} class={option.value === value ? '' : 'invisible'} aria-hidden="true" />
        </button>
      {/each}
    </div>
  {/if}
</div>
