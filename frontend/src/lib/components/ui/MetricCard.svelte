<!-- Figma: Card/Metric. -->
<script lang="ts">
	import Card from './Card.svelte';

	type Props = { label: string; value: string | number; class?: string };

	let { label, value, class: className }: Props = $props();
</script>

<Card class={['flex flex-col gap-1', className]}>
	<p class="text-ink-muted">{label}</p>
	<p class="text-h1">{value}</p>
</Card>
