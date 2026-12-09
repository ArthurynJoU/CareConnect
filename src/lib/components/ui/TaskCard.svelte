<!-- Figma: Card/Task. -->
<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import Calendar from '@lucide/svelte/icons/calendar';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import Star from '@lucide/svelte/icons/star';
	import Card from './Card.svelte';

	type Props = {
		category: string;
		title: string;
		/** e.g. "Tue 1 Dec · 14:00 · 1 hour" */
		when: string;
		/** e.g. "Linz-Urfahr · 1.2 km away" */
		where: string;
		/** e.g. "Skills: patience, good listener" */
		skills?: string;
		href: ResolvedPathname;
		linkLabel?: string;
		class?: string;
	};

	let {
		category,
		title,
		when,
		where,
		skills,
		href,
		linkLabel = 'Open task',
		class: className
	}: Props = $props();
</script>

<Card class={['flex flex-col gap-3', className]}>
	<p class="text-body-strong text-primary">{category}</p>
	<h3 class="text-h3">{title}</h3>
	<ul class="flex flex-col gap-3 text-ink-muted">
		<li class="flex gap-3">
			<Calendar aria-hidden="true" class="mt-1.5 shrink-0" />
			{when}
		</li>
		<li class="flex gap-3">
			<MapPin aria-hidden="true" class="mt-1.5 shrink-0" />
			{where}
		</li>
		{#if skills}
			<li class="flex gap-3">
				<Star aria-hidden="true" class="mt-1.5 shrink-0" />
				{skills}
			</li>
		{/if}
	</ul>
	<a {href} class="inline-flex items-center gap-2 self-start pt-1 text-body-strong text-primary">
		{linkLabel}
		<span class="sr-only">: {title}</span>
		<ChevronRight aria-hidden="true" />
	</a>
</Card>
