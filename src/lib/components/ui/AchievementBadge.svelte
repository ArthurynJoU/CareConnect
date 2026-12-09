<!-- Figma: Badge/Earned, Badge/Locked. -->
<script lang="ts">
	import Award from '@lucide/svelte/icons/award';

	type Props = {
		name: string;
		/** e.g. "Earned 12 Oct" or "8 of 10 done" */
		detail: string;
		earned: boolean;
		class?: string;
	};

	let { name, detail, earned, class: className }: Props = $props();
</script>

<div
	class={[
		'flex flex-col gap-2 rounded-lg p-5',
		earned ? 'bg-primary-soft' : 'border border-line bg-surface',
		className
	]}
>
	<Award aria-hidden="true" size={40} class={earned ? 'text-primary' : 'text-ink'} />
	<p class={['text-body-strong', earned ? 'text-primary' : 'text-ink']}>
		{name}
		{#if !earned}<span class="sr-only">(not earned yet)</span>{/if}
	</p>
	<p class="text-ink-muted">{detail}</p>
</div>
