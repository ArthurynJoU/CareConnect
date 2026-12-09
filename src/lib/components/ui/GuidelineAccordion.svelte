<!--
	Figma: Accordion/Guideline and Accordion/Guideline editable (pass `actions`).
	Native <details>, so it works without JS and with the keyboard.
-->
<script lang="ts">
	import Book from '@lucide/svelte/icons/book';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import type { Snippet } from 'svelte';

	type Props = {
		title: string;
		open?: boolean;
		children: Snippet;
		/** e.g. an Edit button, shown under the text when open. */
		actions?: Snippet;
		class?: string;
	};

	let { title, open = $bindable(false), children, actions, class: className }: Props = $props();
</script>

<details
	bind:open
	class={[
		'group rounded-md border border-line bg-surface p-5 open:border-2 open:border-primary open:p-[19px]',
		className
	]}
>
	<summary
		class="flex min-h-11 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden"
	>
		<Book aria-hidden="true" class="shrink-0" />
		<span class="flex-1 text-body-strong group-open:text-primary">{title}</span>
		<ChevronDown aria-hidden="true" class="shrink-0 transition-transform group-open:rotate-180" />
	</summary>
	<div class="mt-4 flex flex-col items-start gap-4">
		<div>{@render children()}</div>
		{@render actions?.()}
	</div>
</details>
