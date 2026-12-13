<!--
	Volunteer area shell (Figma: Desktop / 01 Volunteer Dashboard, Dark preview / Mobile / 01).
	From 1024px (lg): sticky header and sidebar, as in the desktop frame. Below that: header and
	a bottom tab bar, as in the mobile frame (the sidebar leaves too little room for the content).
	The sidebar can shrink to icons only (toggle at its top); the choice is kept in localStorage and
	applied before the page shows by the script in app.html (<html data-sidebar="collapsed">).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import ClipboardList from '@lucide/svelte/icons/clipboard-list';
	import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
	import LogOut from '@lucide/svelte/icons/log-out';
	import PanelLeftClose from '@lucide/svelte/icons/panel-left-close';
	import PanelLeftOpen from '@lucide/svelte/icons/panel-left-open';
	import NavItem from '#lib/components/ui/NavItem.svelte';
	import SiteHeader from '#lib/components/ui/SiteHeader.svelte';
	import { plannedRoutes as routes } from '#lib/routes.js';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const home = resolve('/volunteer');

	const STORAGE_KEY = 'careconnect-sidebar';
	let collapsed = $state(false);

	// app.html has already applied the saved choice to <html>; read it back for the toggle button.
	onMount(() => {
		collapsed = document.documentElement.dataset.sidebar === 'collapsed';
	});

	function toggleSidebar() {
		collapsed = !collapsed;
		if (collapsed) document.documentElement.dataset.sidebar = 'collapsed';
		else delete document.documentElement.dataset.sidebar;
		try {
			localStorage.setItem(STORAGE_KEY, collapsed ? 'collapsed' : 'expanded');
		} catch {
			// localStorage can be blocked; the choice then lasts until the page is reloaded.
		}
	}

	const toggleLabel = $derived(collapsed ? 'Expand sidebar' : 'Collapse sidebar');
</script>

<div class="min-h-dvh">
	<SiteHeader user={data.user} homeHref={home} class="sticky top-0 z-10" />

	<div class="lg:flex">
		<aside
			id="volunteer-sidebar"
			class="sticky top-22 hidden h-[calc(100dvh-5.5rem)] w-85 shrink-0 flex-col gap-2 overflow-y-auto border-r border-line bg-surface px-6 py-8 motion-safe:transition-[width] lg:flex sidebar-collapsed:w-24 sidebar-collapsed:overflow-visible sidebar-collapsed:px-3"
		>
			<button
				type="button"
				aria-label={toggleLabel}
				aria-expanded={!collapsed}
				aria-controls="volunteer-sidebar"
				onclick={toggleSidebar}
				class="group relative mb-2 flex size-15 items-center justify-center self-end rounded-md text-ink-muted hover:bg-primary-soft hover:text-primary sidebar-collapsed:self-center"
			>
				<!-- CSS picks the icon, so it is right before the page has loaded its JavaScript. -->
				<PanelLeftClose aria-hidden="true" class="sidebar-collapsed:hidden" />
				<PanelLeftOpen aria-hidden="true" class="hidden sidebar-collapsed:block" />
				<span
					aria-hidden="true"
					class="pointer-events-none absolute top-1/2 left-full z-20 ml-3 hidden -translate-y-1/2 rounded-sm bg-ink px-3 py-2 text-label whitespace-nowrap text-canvas group-hover:block group-focus-visible:block"
				>
					{toggleLabel}
				</span>
			</button>
			<nav aria-label="Volunteer" class="flex flex-col gap-2">
				<NavItem href={home} exact collapsible icon={LayoutDashboard} label="Dashboard">
					Dashboard
				</NavItem>
				<NavItem
					href={resolve('/volunteer/tasks')}
					collapsible
					icon={ClipboardList}
					label="Community Task Feed"
				>
					Community Task Feed
				</NavItem>
				<NavItem
					href={resolve('/volunteer/visits')}
					collapsible
					icon={CalendarDays}
					label="My Visits"
				>
					My Visits
				</NavItem>
				<NavItem
					href={resolve('/volunteer/guidelines')}
					collapsible
					icon={BookOpen}
					label="Guidelines"
				>
					Guidelines
				</NavItem>
			</nav>
			<hr class="border-line" />
			<NavItem href={routes.logout} collapsible icon={LogOut} label="Log out">Log out</NavItem>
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
