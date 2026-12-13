<!--
	My Visits (Figma: Desktop / 05 My Visits (Calendar)).
	The week and "Show" live in the URL (?week=…&show=…): each control is a small GET form, and the
	server returns the matching visits. With JavaScript the page updates without a full reload and
	keeps focus on the control you used; without it, the forms still work.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Button from '#lib/components/ui/Button.svelte';
	import IconButton from '#lib/components/ui/IconButton.svelte';
	import SelectField from '#lib/components/ui/SelectField.svelte';
	import VisitRow from '#lib/components/ui/VisitRow.svelte';
	import WeekCalendar from '#lib/components/ui/WeekCalendar.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** The "Show" select applies itself: it submits its form when the choice changes. */
	function submitForm(event: Event) {
		(event.currentTarget as HTMLSelectElement).form?.requestSubmit();
	}
</script>

<svelte:head><title>My Visits · CareConnect</title></svelte:head>

<div class="flex flex-col gap-6 @2xl:gap-8">
	<header class="flex flex-col gap-2">
		<h1 class="text-h1-mobile md:text-h1">My Visits</h1>
		<p class="text-ink-muted">Your visits by date, and earlier visits that still need a report.</p>
	</header>

	<div class="flex flex-col gap-4 @2xl:flex-row @2xl:items-end @2xl:justify-between">
		<div class="flex items-center gap-4">
			<form method="GET" data-sveltekit-keepfocus data-sveltekit-noscroll>
				<input type="hidden" name="show" value={data.show} />
				<IconButton
					type="submit"
					name="week"
					value={data.week.previous}
					icon={ChevronLeft}
					label="Previous week"
				/>
			</form>
			<p class="text-h3" aria-live="polite">{data.week.label}</p>
			<form method="GET" data-sveltekit-keepfocus data-sveltekit-noscroll>
				<input type="hidden" name="show" value={data.show} />
				<IconButton
					type="submit"
					name="week"
					value={data.week.next}
					icon={ChevronRight}
					label="Next week"
				/>
			</form>
		</div>

		<form
			method="GET"
			data-sveltekit-keepfocus
			data-sveltekit-noscroll
			class="flex flex-col gap-4 @2xl:flex-row @2xl:items-end"
		>
			<input type="hidden" name="week" value={data.week.start} />
			<SelectField
				class="@2xl:w-65"
				label="Show"
				name="show"
				options={data.ranges}
				value={data.show}
				onchange={submitForm}
			/>
			<!-- With JavaScript the select applies itself; this button is for browsers without it. -->
			<noscript><Button type="submit" variant="secondary">Show</Button></noscript>
		</form>
	</div>

	<WeekCalendar label="Week of {data.week.label}" days={data.week.days} />

	<section aria-labelledby="report-heading" class="flex flex-col gap-4">
		<h2 id="report-heading" class="text-h2">Needs a report</h2>
		{#if data.needsReport.length === 0}
			<p class="text-ink-muted">All your reports are sent.</p>
		{/if}
		<ul class="flex flex-col gap-4">
			{#each data.needsReport as visit (visit.id)}
				<li>
					<VisitRow {...visit} href={resolve('/volunteer/visits/[id]/report', { id: visit.id })} />
				</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="list-heading" class="flex flex-col gap-4">
		<h2 id="list-heading" class="text-h2" aria-live="polite">{data.list.heading}</h2>
		{#if data.list.visits.length === 0}
			<p class="text-ink-muted">No visits in this time.</p>
		{/if}
		<ul class="flex flex-col gap-4">
			{#each data.list.visits as visit (visit.id)}
				<li>
					<VisitRow {...visit} href={resolve('/volunteer/visits/[id]', { id: visit.id })} />
				</li>
			{/each}
		</ul>
	</section>
</div>
