<script lang="ts">
  let { label }: { label?: string } = $props();
</script>

{#if label}
  <span role="status" class="inline-flex items-center gap-2 text-muted">
    <span class="spinner" aria-hidden="true"></span>
    <span>{label}</span>
  </span>
{:else}
  <span class="spinner" aria-hidden="true"></span>
{/if}
