<!-- Square 60px button with only an icon (Figma: "Icon button", week arrows in frame 05). -->
<script lang="ts">
	import type { LucideIcon } from '@lucide/svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	type Props = Omit<HTMLButtonAttributes, 'children'> & {
		icon: LucideIcon;
		/** Read by screen readers; the button has no visible text. */
		label: string;
	};

	let { icon: Icon, label, class: className, ...rest }: Props = $props();
</script>

<button
	type="button"
	aria-label={label}
	{...rest}
	class={[
		'inline-flex size-15 shrink-0 items-center justify-center rounded-md border-2 border-primary bg-surface text-primary',
		'disabled:cursor-not-allowed disabled:opacity-50',
		className
	]}
>
	<Icon aria-hidden="true" />
</button>
