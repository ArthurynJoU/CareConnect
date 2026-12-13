<!--
	Figma: Nav/Sidebar item and Nav/Tab (Default, Active).
	Active by default when the current path is `href` or below it.
	`collapsible` (sidebar only): in the narrow sidebar (`sidebar-collapsed:`) only the icon shows,
	with a tooltip on hover and keyboard focus; `label` is the link's accessible name either way.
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
		/** Sidebar item that can shrink to its icon. Needs `icon` and `label`. */
		collapsible?: boolean;
		/** Text for aria-label and the tooltip (the same words as the visible label). */
		label?: string;
		children: Snippet;
		class?: string;
	};

	let {
		href,
		variant = 'sidebar',
		icon: Icon,
		active,
		exact = false,
		collapsible = false,
		label,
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
	aria-label={collapsible ? label : undefined}
	class={[
		'flex rounded-md',
		collapsible && 'group relative sidebar-collapsed:justify-center sidebar-collapsed:px-0',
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
	{#if collapsible}
		<span class="sidebar-collapsed:hidden">{@render children()}</span>
		<!-- Tooltip: only in the narrow sidebar. Hidden from screen readers, which read aria-label. -->
		<span
			aria-hidden="true"
			class="pointer-events-none absolute top-1/2 left-full z-20 ml-3 hidden -translate-y-1/2 rounded-sm bg-ink px-3 py-2 text-label whitespace-nowrap text-canvas sidebar-collapsed:group-hover:block sidebar-collapsed:group-focus-visible:block"
		>
			{label}
		</span>
	{:else}
		{@render children()}
	{/if}
</a>
