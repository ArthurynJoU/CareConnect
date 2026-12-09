<!-- Surface shared by Card/Task, Card/Metric, Row/Visit and Badge/Locked. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	type Props = HTMLAttributes<HTMLDivElement> & {
		/** none: 0, sm: 16px, md: 20px, lg: 24px */
		padding?: 'none' | 'sm' | 'md' | 'lg';
		/** md: 12px radius (rows, accordions), lg: 16px (cards) */
		radius?: 'md' | 'lg';
		children: Snippet;
	};

	let { padding = 'lg', radius = 'lg', children, class: className, ...rest }: Props = $props();

	const paddings = { none: '', sm: 'p-4', md: 'p-5', lg: 'p-6' };
</script>

<div
	{...rest}
	class={[
		'border border-line bg-surface',
		radius === 'lg' ? 'rounded-lg' : 'rounded-md',
		paddings[padding],
		className
	]}
>
	{@render children()}
</div>
