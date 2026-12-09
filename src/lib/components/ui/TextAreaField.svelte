<!-- Multi-line text field in the Figma Field style ("Text area" in frame 06). -->
<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';
	import Field, { inputClasses } from './Field.svelte';

	type Props = Omit<HTMLTextareaAttributes, 'id' | 'class' | 'value'> & {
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
		<textarea
			rows={4}
			{...rest}
			{...field}
			bind:value
			class={[inputClasses, 'min-h-45 resize-y', error ? 'border-danger' : 'border-ink-muted']}
		></textarea>
	{/snippet}
</Field>
