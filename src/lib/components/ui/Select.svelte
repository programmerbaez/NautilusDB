<script lang="ts" generics="T extends string">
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
  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;
  const items = () => [...root.querySelectorAll<HTMLButtonElement>('[role="option"]')];

  function close() {
    open = false;
    trigger.focus();
  }

  function onkeydown(e: KeyboardEvent) {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const list = items();
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      list[(i + step + list.length) % list.length]?.focus();
    }
  }
</script>

<svelte:window onpointerdown={(e) => { if (!root.contains(e.target as Node)) open = false; }} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div bind:this={root} class="relative" {onkeydown}
  onfocusout={(e) => { if (e.relatedTarget && !root.contains(e.relatedTarget as Node)) open = false; }}>
  <button bind:this={trigger} type="button" aria-label={label} aria-haspopup="listbox" aria-expanded={open}
    class="glass flex w-full min-w-28 items-center justify-between gap-2 rounded-lg px-2.5 py-0.5"
    onclick={() => (open = !open)}>
    {options.find((o) => o.value === value)?.label}
    <ChevronDown size={13} />
  </button>
  {#if open}
    <div role="listbox" aria-label={label} class="glass absolute right-0 z-20 mt-1 min-w-full rounded-xl p-1 whitespace-nowrap">
      {#each options as option (option.value)}
        <button type="button" role="option" aria-selected={option.value === value}
          class="flex w-full items-center justify-between gap-4 rounded-lg px-2.5 py-1 text-left hover:bg-accent/20 focus:bg-accent/20"
          onclick={() => { onchange(option.value); close(); }}>
          {option.label}
          <Check size={13} class={option.value === value ? '' : 'invisible'} />
        </button>
      {/each}
    </div>
  {/if}
</div>
