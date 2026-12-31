<script lang="ts">
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import type { ExportFormat } from '$lib/transfer/formats';

  interface Item {
    format: ExportFormat;
    label: string;
    disabled?: boolean;
  }

  let {
    items,
    disabled = false,
    label,
    title,
    onselect
  }: {
    items: Item[];
    disabled?: boolean;
    label: string;
    title?: string;
    onselect: (format: ExportFormat) => void;
  } = $props();

  let open = $state(false);
  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;
  let menu = $state<HTMLDivElement>();
  const uid = $props.id();
  const menuId = `${uid}-menu`;

  $effect(() => {
    if (!open) return;
    const first = menu?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])');
    first?.focus();
  });

  function close(refocus = false) {
    open = false;
    if (refocus) queueMicrotask(() => trigger?.focus());
  }

  function onMenuKeydown(event: KeyboardEvent) {
    const entries = [
      ...(menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? [])
    ];
    if (!entries.length) return;
    const current = entries.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      entries[(current + 1) % entries.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      entries[(current - 1 + entries.length) % entries.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      entries[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      entries[entries.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      open = false;
    }
  }

  function choose(item: Item) {
    if (item.disabled) return;
    open = false;
    onselect(item.format);
  }
</script>

<svelte:window
  onpointerdown={(event) => {
    if (open && !root.contains(event.target as Node)) open = false;
  }} />

<div bind:this={root} class="relative">
  <button bind:this={trigger} type="button" class="btn" disabled={disabled}
    aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
    {title} onclick={() => (open = !open)}
    onkeydown={(event) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        open = true;
      }
    }}>
    {label}
    <ChevronDown size={13} aria-hidden="true" />
  </button>
  {#if open}
    <div bind:this={menu} id={menuId} role="menu" aria-label={label} tabindex="-1"
      class="glass absolute right-0 z-30 mt-1 min-w-56 rounded-xl p-1" onkeydown={onMenuKeydown}>
      {#each items as item (item.format)}
        <button type="button" role="menuitem" disabled={item.disabled}
          class="flex min-h-8 w-full items-center rounded-lg px-2.5 py-1 text-left hover:bg-accent/20 focus:bg-accent/20 disabled:opacity-50"
          onclick={() => choose(item)}>{item.label}</button>
      {/each}
    </div>
  {/if}
</div>
