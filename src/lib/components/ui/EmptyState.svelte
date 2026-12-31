<script lang="ts">
  let { text, class: className = '' }: { text: string; class?: string } = $props();
</script>

<p class="empty-state {className}">{text}</p>
