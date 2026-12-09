<!-- Figma: Field/Search. -->
<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Field, { inputClasses } from './Field.svelte';

	type Props = Omit<HTMLInputAttributes, 'id' | 'class' | 'type' | 'value'> & {
		label: string;
		value?: string;
		hint?: string;
		class?: string;
	};

	let { label, value = $bindable(''), hint, class: className, ...rest }: Props = $props();
</script>

<Field {label} {hint} class={className}>
	{#snippet control(field)}
		<div class="relative">
			<Search
				aria-hidden="true"
				class="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2"
			/>
			<input
				{...rest}
				{...field}
				type="search"
				bind:value
				class={[inputClasses, 'border-ink-muted pl-13']}
			/>
		</div>
	{/snippet}
</Field>
