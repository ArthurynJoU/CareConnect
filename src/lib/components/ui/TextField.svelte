<!-- Plain text input in the Figma Field style (not a separate Figma component). -->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Field, { inputClasses } from './Field.svelte';

	type Props = Omit<HTMLInputAttributes, 'id' | 'class' | 'value'> & {
		label: string;
		value?: string;
		hint?: string;
		error?: string;
		class?: string;
	};

	let { label, value = $bindable(''), hint, error, class: className, ...rest }: Props = $props();
</script>

<Field {label} {hint} {error} class={className}>
	{#snippet control(field)}
		<input
			{...rest}
			{...field}
			bind:value
			class={[inputClasses, error ? 'border-danger' : 'border-ink-muted']}
		/>
	{/snippet}
</Field>
