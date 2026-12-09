<!-- My Visits (Figma: Desktop / 05 My Visits (Calendar)). Week switching is UI only for now. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import IconButton from '#lib/components/ui/IconButton.svelte';
	import SelectField from '#lib/components/ui/SelectField.svelte';
	import VisitRow from '#lib/components/ui/VisitRow.svelte';
	import WeekCalendar from '#lib/components/ui/WeekCalendar.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let range = $state('week');
</script>

<svelte:head><title>My Visits · CareConnect</title></svelte:head>

<div class="flex flex-col gap-6 @2xl:gap-8">
	<header class="flex flex-col gap-2">
		<h1 class="text-h1-mobile md:text-h1">My Visits</h1>
		<p class="text-ink-muted">Your visits by date, and earlier visits that still need a report.</p>
	</header>

	<div class="flex flex-col gap-4 @2xl:flex-row @2xl:items-center @2xl:justify-between">
		<div class="flex items-center gap-4">
			<IconButton icon={ChevronLeft} label="Previous week" />
			<p class="text-h3" aria-live="polite">{data.week.label}</p>
			<IconButton icon={ChevronRight} label="Next week" />
		</div>
		<SelectField class="@2xl:w-65" label="Show" options={data.ranges} bind:value={range} />
	</div>

	<WeekCalendar label="Week of {data.week.label}" days={data.week.days} />

	<section aria-labelledby="report-heading" class="flex flex-col gap-4">
		<h2 id="report-heading" class="text-h2">Needs a report</h2>
		<ul class="flex flex-col gap-4">
			{#each data.needsReport as visit (visit.id)}
				<li>
					<VisitRow {...visit} href={resolve('/volunteer/visits/[id]/report', { id: visit.id })} />
				</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="week-heading" class="flex flex-col gap-4">
		<h2 id="week-heading" class="text-h2">This week</h2>
		<ul class="flex flex-col gap-4">
			{#each data.thisWeek as visit (visit.id)}
				<li>
					<VisitRow {...visit} href={resolve('/volunteer/visits/[id]', { id: visit.id })} />
				</li>
			{/each}
		</ul>
	</section>
</div>
