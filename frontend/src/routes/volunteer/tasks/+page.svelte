<!-- Community task feed (Figma: Desktop / 02 Community Task Feed). Filters are UI only for now. -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import SearchField from '#lib/components/ui/SearchField.svelte';
	import SelectField from '#lib/components/ui/SelectField.svelte';
	import TaskCard from '#lib/components/ui/TaskCard.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let search = $state('');
	let location = $state('linz-5');
	let skill = $state('any');
	let date = $state('any');
</script>

<svelte:head><title>Community Task Feed · CareConnect</title></svelte:head>

<div class="flex flex-col gap-6 @2xl:gap-8">
	<h1 class="text-h1-mobile md:text-h1">Community Task Feed</h1>

	<form role="search" class="grid gap-4 @2xl:grid-cols-2 @2xl:gap-x-6">
		<SearchField label="Search" placeholder="Walk, music, reading…" bind:value={search} />
		<SelectField label="Location" options={data.filters.location} bind:value={location} />
		<SelectField label="Skills" options={data.filters.skills} bind:value={skill} />
		<SelectField label="Date" options={data.filters.date} bind:value={date} />
	</form>

	<section aria-labelledby="results-heading" class="flex flex-col gap-6 @2xl:gap-8">
		<h2 id="results-heading" class="text-body-strong">{data.tasks.length} open requests</h2>
		<ul class="grid items-start gap-6 @3xl:grid-cols-2">
			{#each data.tasks as task (task.id)}
				<li>
					<TaskCard {...task} href={resolve('/volunteer/tasks/[id]', { id: task.id })} />
				</li>
			{/each}
		</ul>
	</section>
</div>
