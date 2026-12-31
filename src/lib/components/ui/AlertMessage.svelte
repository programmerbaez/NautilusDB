<script lang="ts">
  let { message, class: className = '' }: { message: string; class?: string } = $props();
</script>

<p role="alert" class="alert-state {className}">{message}</p>
