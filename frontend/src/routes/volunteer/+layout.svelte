<!--
	Volunteer area shell (Figma: Desktop / 01 Volunteer Dashboard, Dark preview / Mobile / 01).
	From 1024px (lg): sticky header and sidebar, as in the desktop frame. Below that: header and
	a bottom tab bar, as in the mobile frame (the sidebar leaves too little room for the content).
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import NavItem from '#lib/components/ui/NavItem.svelte';
	import SiteHeader from '#lib/components/ui/SiteHeader.svelte';
	import { plannedRoutes as routes } from '#lib/routes.js';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const home = resolve('/volunteer');
</script>

<div class="min-h-dvh">
	<SiteHeader user={data.user} homeHref={home} class="sticky top-0 z-10" />

	<div class="lg:flex">
		<aside
			class="sticky top-22 hidden h-[calc(100dvh-5.5rem)] w-85 shrink-0 flex-col gap-2 overflow-y-auto border-r border-line bg-surface px-6 py-8 lg:flex"
		>
			<nav aria-label="Volunteer" class="flex flex-col gap-2">
				<NavItem href={home} exact>Dashboard</NavItem>
				<NavItem href={resolve('/volunteer/tasks')}>Community Task Feed</NavItem>
				<NavItem href={resolve('/volunteer/visits')}>My Visits</NavItem>
				<NavItem href={resolve('/volunteer/guidelines')}>Guidelines</NavItem>
			</nav>
			<hr class="border-line" />
			<NavItem href={routes.logout}>Log out</NavItem>
		</aside>

		<main
			class="@container min-w-0 flex-1 px-5 pt-6 pb-28 md:px-10 md:pt-10 lg:px-14 lg:pt-12 lg:pb-16"
		>
			{@render children()}
		</main>
	</div>

	<nav
		aria-label="Volunteer"
		class="fixed inset-x-0 bottom-0 z-10 flex justify-between border-t border-line bg-surface px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
	>
		<NavItem href={home} exact variant="tab" class="w-21">Home</NavItem>
		<NavItem href={resolve('/volunteer/tasks')} variant="tab" class="w-21">Tasks</NavItem>
		<NavItem href={resolve('/volunteer/visits')} variant="tab" class="w-21">Visits</NavItem>
		<NavItem href={resolve('/volunteer/guidelines')} variant="tab" class="w-21">Guide</NavItem>
	</nav>
</div>
