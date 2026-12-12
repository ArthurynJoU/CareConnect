<!--
	Label + control + hint/error, shared by TextField, SelectField and SearchField.
	The control snippet receives the ids it must set for labelling and descriptions.
-->
<script lang="ts" module>
	export type FieldControlProps = {
		id: string;
		'aria-describedby': string | undefined;
		'aria-invalid': true | undefined;
	};

	/** Classes for the input box (Figma: Field/*, "Input"). */
	export const inputClasses = [
		'min-h-17 w-full rounded-md border-2 bg-surface px-4 py-3.5 text-body text-ink',
		'placeholder:text-ink-muted disabled:cursor-not-allowed disabled:opacity-50'
	];
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		label: string;
		hint?: string;
		error?: string;
		control: Snippet<[FieldControlProps]>;
		class?: string;
	};

	let { label, hint, error, control, class: className }: Props = $props();

	const id = $props.id();
	const hintId = `${id}-hint`;
	const errorId = `${id}-error`;
	const describedBy = $derived(
		[hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined
	);
</script>

<div class={['flex flex-col gap-2', className]}>
	<label for={id} class="text-body-strong">{label}</label>
	{#if hint}<p id={hintId} class="text-ink-muted">{hint}</p>{/if}
	{@render control({
		id,
		'aria-describedby': describedBy,
		'aria-invalid': error ? true : undefined
	})}
	{#if error}<p id={errorId} class="text-body-strong text-danger">{error}</p>{/if}
</div>
