<!--
	Community task feed (Figma: Desktop / 02 Community Task Feed).
	The filters are one GET form: the values go into the URL (?q=…&skill=…&city=…&date=…) and the
	server returns the matching requests. A select applies itself when it changes; the search applies
	0.4 s after the last key. Each change replaces the history entry, so Back leaves the page instead
	of stepping through every letter typed.
-->
<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '#lib/components/ui/Button.svelte';
	import SearchField from '#lib/components/ui/SearchField.svelte';
	import SelectField from '#lib/components/ui/SelectField.svelte';
	import TaskCard from '#lib/components/ui/TaskCard.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let form: HTMLFormElement | undefined = $state();

	// The search text is local, so letters typed while the page updates are not overwritten.
	// It follows the URL when the page is opened or reached by a link or Back, not by this form.
	// svelte-ignore state_referenced_locally (only the first value is wanted; afterNavigate updates it)
	let search = $state(data.filters.q);
	afterNavigate(({ type }) => {
		if (type !== 'form') search = data.filters.q;
	});

	let timer: ReturnType<typeof setTimeout> | undefined;
	function searchSoon() {
		clearTimeout(timer);
		timer = setTimeout(() => form?.requestSubmit(), 400);
	}

	function applyNow() {
		clearTimeout(timer);
		form?.requestSubmit();
	}

	const count = $derived(
		data.tasks.length === 1 ? '1 open request' : `${data.tasks.length} open requests`
	);
</script>

<svelte:head><title>Community Task Feed · CareConnect</title></svelte:head>

<div class="flex flex-col gap-6 @2xl:gap-8">
	<h1 class="text-h1-mobile md:text-h1">Community Task Feed</h1>

	<form
		bind:this={form}
		method="GET"
		role="search"
		data-sveltekit-keepfocus
		data-sveltekit-noscroll
		data-sveltekit-replacestate
		class="grid gap-4 @2xl:grid-cols-2 @2xl:gap-x-6"
	>
		<SearchField
			label="Search"
			name="q"
			placeholder="Walk, music, reading…"
			bind:value={search}
			oninput={searchSoon}
		/>
		<SelectField
			label="City"
			name="city"
			options={data.options.city}
			value={data.filters.city}
			onchange={applyNow}
		/>
		<SelectField
			label="Skills"
			name="skill"
			options={data.options.skill}
			value={data.filters.skill}
			onchange={applyNow}
		/>
		<SelectField
			label="Date"
			name="date"
			options={data.options.date}
			value={data.filters.date}
			onchange={applyNow}
		/>
		<!-- With JavaScript the filters apply themselves; this button is for browsers without it. -->
		<noscript><Button type="submit">Show results</Button></noscript>
	</form>

	<section aria-labelledby="results-heading" class="flex flex-col gap-6 @2xl:gap-8">
		<h2 id="results-heading" class="text-body-strong" aria-live="polite">{count}</h2>
		{#if data.tasks.length === 0}
			<p class="text-ink-muted">No requests match. Try another city, skill or date.</p>
		{/if}
		<ul class="grid items-start gap-6 @3xl:grid-cols-2">
			{#each data.tasks as task (task.id)}
				<li>
					<TaskCard {...task} href={resolve('/volunteer/tasks/[id]', { id: task.id })} />
				</li>
			{/each}
		</ul>
	</section>
</div>
