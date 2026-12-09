<!--
	Figma: Button/Primary, Button/Secondary, Button/Emergency (danger), Button/Voice note (secondary + icon).
	Renders an <a> when `href` is set (an app path, or `tel:` to call), otherwise a <button>.
-->
<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import type { LucideIcon } from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	type Variant = 'primary' | 'secondary' | 'danger';

	type Props = {
		variant?: Variant;
		icon?: LucideIcon;
		/** Tighter padding, as in the mobile header's Emergency button. */
		compact?: boolean;
		children: Snippet;
	} & (
		| (HTMLButtonAttributes & { href?: undefined })
		| (Omit<HTMLAnchorAttributes, 'href'> & { href: ResolvedPathname | `tel:${string}` })
	);

	let {
		variant = 'primary',
		icon: Icon,
		compact = false,
		children,
		class: className,
		...rest
	}: Props = $props();

	const variants: Record<Variant, string> = {
		primary: 'border-primary bg-primary text-on-primary',
		secondary: 'border-primary bg-surface text-primary',
		danger: 'border-danger bg-danger-soft text-danger'
	};

	const classes = $derived([
		'inline-flex min-h-15 items-center justify-center rounded-md border-2 py-3 text-button',
		'aria-disabled:cursor-not-allowed aria-disabled:opacity-50 disabled:cursor-not-allowed disabled:opacity-50',
		compact ? 'gap-1.5 px-2' : 'gap-3 px-7',
		variants[variant],
		className
	]);
</script>

{#snippet content()}
	{#if Icon}<Icon aria-hidden="true" class="shrink-0" />{/if}
	{@render children()}
{/snippet}

{#if rest.href !== undefined}
	<a {...rest as HTMLAnchorAttributes} class={classes}>{@render content()}</a>
{:else}
	<button type="button" {...rest as HTMLButtonAttributes} class={classes}>
		{@render content()}
	</button>
{/if}
