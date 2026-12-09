<!--
	Figma: Nav/Sidebar item and Nav/Tab (Default, Active).
	Active by default when the current path is `href` or below it.
-->
<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import { page } from '$app/state';
	import type { LucideIcon } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	type Props = {
		href: ResolvedPathname;
		variant?: 'sidebar' | 'tab';
		icon?: LucideIcon;
		/** Overrides the URL-based active state. */
		active?: boolean;
		/** Only active on `href` itself, not on pages below it (for a dashboard at the section root). */
		exact?: boolean;
		children: Snippet;
		class?: string;
	};

	let {
		href,
		variant = 'sidebar',
		icon: Icon,
		active,
		exact = false,
		children,
		class: className
	}: Props = $props();

	const isActive = $derived(
		active ?? (page.url.pathname === href || (!exact && page.url.pathname.startsWith(`${href}/`)))
	);
</script>

<a
	{href}
	aria-current={isActive ? 'page' : undefined}
	class={[
		'flex rounded-md',
		variant === 'sidebar'
			? 'items-center gap-3 px-4 py-3.5'
			: 'flex-col items-center justify-center px-1 py-3',
		isActive
			? 'bg-primary-soft text-body-strong text-primary'
			: ['text-label hover:bg-primary-soft', variant === 'sidebar' ? 'text-ink' : 'text-ink-muted'],
		className
	]}
>
	{#if Icon}<Icon aria-hidden="true" class="shrink-0" />{/if}
	{@render children()}
</a>
