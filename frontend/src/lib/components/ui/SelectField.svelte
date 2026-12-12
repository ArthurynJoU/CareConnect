<!-- Figma: Field/Select. Native <select> with the design's chevron. -->
<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import type { HTMLSelectAttributes } from 'svelte/elements';
	import Field, { inputClasses } from './Field.svelte';

	type Props = Omit<HTMLSelectAttributes, 'id' | 'class' | 'value'> & {
		label: string;
		options: { value: string; label: string }[];
		value?: string;
		hint?: string;
		error?: string;
		class?: string;
	};

	let {
		label,
		options,
		value = $bindable(),
		hint,
		error,
		class: className,
		...rest
	}: Props = $props();
</script>

<Field {label} {hint} {error} class={className}>
	{#snippet control(field)}
		<div class="relative">
			<select
				{...rest}
				{...field}
				bind:value
				class={[
					inputClasses,
					'cursor-pointer appearance-none pr-13',
					error ? 'border-danger' : 'border-ink-muted'
				]}
			>
				{#each options as option (option.value)}
					<option value={option.value}>{option.label}</option>
				{/each}
			</select>
			<ChevronDown
				aria-hidden="true"
				class="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2"
			/>
		</div>
	{/snippet}
</Field>
