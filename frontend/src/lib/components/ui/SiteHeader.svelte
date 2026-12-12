<!--
	Figma: Header/Desktop public, Header/Desktop, Header/Mobile, Header/Mobile logged-in.
	Pass `user` for the logged-in header; without it the public header is shown.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ResolvedPathname } from '$app/types';
	import { plannedRoutes as routes } from '#lib/routes.js';
	import Phone from '@lucide/svelte/icons/phone';
	import Button from './Button.svelte';

	type Props = {
		user?: { name: string; initials: string };
		/** Where the logo links for a logged-in user (their role's dashboard). */
		homeHref?: ResolvedPathname;
		class?: string;
	};

	let { user, homeHref, class: className }: Props = $props();
</script>

<header
	class={[
		'flex h-20 items-center justify-between gap-2 border-b border-line bg-surface px-2 md:h-22 md:px-10',
		className
	]}
>
	<a
		href={user ? (homeHref ?? routes.dashboard) : resolve('/')}
		class="text-body leading-8.5 font-bold text-primary md:text-logo"
	>
		CareConnect
	</a>

	<div class="flex items-center gap-1.5 md:gap-6">
		{#if !user}
			<nav aria-label="Main" class="hidden items-center gap-6 md:flex">
				<a href={routes.about} class="text-label">About us</a>
				<a href={routes.contact} class="text-label">Contact</a>
			</nav>
		{/if}

		<!-- Figma drops the icon in the logged-in mobile header so the avatar fits in 390px. -->
		<Button
			href={routes.emergency}
			variant="danger"
			icon={user ? undefined : Phone}
			compact
			class="md:hidden"
		>
			Emergency
		</Button>
		<Button href={routes.emergency} variant="danger" icon={Phone} class="max-md:hidden">
			Emergency contact
		</Button>

		{#if user}
			<a href={routes.account} class="flex items-center gap-3" aria-label="Account: {user.name}">
				<span
					aria-hidden="true"
					class="flex size-11 items-center justify-center rounded-full bg-primary-soft text-body-strong text-primary md:size-13"
				>
					{user.initials}
				</span>
				<span aria-hidden="true" class="hidden text-label md:inline">
					{user.name}
				</span>
			</a>
		{:else}
			<Button href={routes.login} variant="secondary" class="max-md:hidden">Log in</Button>
		{/if}
	</div>
</header>
