<!--
	Volunteer dashboard (Figma: Desktop / 01 Volunteer Dashboard). Data comes from +page.server.ts.
	Sections respond to the width of <main> (container queries), which changes when the sidebar appears.
-->
<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import AchievementBadge from '#lib/components/ui/AchievementBadge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import MetricCard from '#lib/components/ui/MetricCard.svelte';
	import TaskCard from '#lib/components/ui/TaskCard.svelte';
	import VisitRow from '#lib/components/ui/VisitRow.svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Dashboard · CareConnect</title></svelte:head>

<div class="flex flex-col gap-6 @2xl:gap-8">
	<header class="flex flex-col gap-2">
		<h1 class="text-h1-mobile md:text-h1">Hello, {data.user.firstName}</h1>
		<p class="text-ink-muted">Here is what is coming up for you.</p>
	</header>

	<section aria-labelledby="badges-heading" class="flex flex-col gap-4">
		<h2 id="badges-heading" class="text-h2">My badges</h2>
		<ul class="grid gap-4 @lg:grid-cols-2 @3xl:grid-cols-3">
			{#each data.badges as badge (badge.name)}
				<li class="flex">
					<AchievementBadge class="w-full" {...badge} />
				</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="overview-heading">
		<h2 id="overview-heading" class="sr-only">Overview</h2>
		<ul class="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @2xl:gap-6">
			<li class="flex">
				<MetricCard
					class="w-full @max-2xl:px-4"
					label="Upcoming visits"
					value={data.metrics.upcomingVisits}
				/>
			</li>
			<!-- The mobile design shows only two metrics. -->
			<li class="flex @max-2xl:hidden">
				<MetricCard class="w-full" label="Completed visits" value={data.metrics.completedVisits} />
			</li>
			<li class="flex">
				<MetricCard
					class="w-full @max-2xl:px-4"
					label="Hours counted"
					value={data.metrics.hoursCounted}
				/>
			</li>
		</ul>
	</section>

	{#if data.suggestion}
		<section aria-labelledby="suggested-heading" class="flex flex-col gap-4">
			<h2 id="suggested-heading" class="text-h2">Suggested for you</h2>
			<TaskCard
				{...data.suggestion}
				href={resolve('/volunteer/tasks/[id]', { id: data.suggestion.id })}
			/>
			<!-- Accept posts to the task page's accept action (sends the demo SMS, opens the visit). -->
			<form
				method="POST"
				action="{resolve('/volunteer/tasks/[id]', { id: data.suggestion.id })}?/accept"
				use:enhance
				class="flex flex-col gap-4 @lg:flex-row"
			>
				<Button type="submit" class="@max-lg:w-full">Accept</Button>
				<Button variant="secondary" class="@max-lg:w-full">Decline</Button>
			</form>
		</section>
	{/if}

	<section aria-labelledby="visits-heading" class="flex flex-col gap-4">
		<div class="flex flex-col gap-2 @2xl:flex-row @2xl:items-center @2xl:justify-between">
			<h2 id="visits-heading" class="text-h2">Next visits</h2>
			<a
				href={resolve('/volunteer/visits')}
				class="inline-flex items-center gap-2 self-start text-body-strong text-primary"
			>
				See all in My Visits
				<ChevronRight aria-hidden="true" />
			</a>
		</div>
		<ul class="flex flex-col gap-4">
			{#each data.nextVisits as visit (visit.id)}
				<li>
					<VisitRow
						date={visit.date}
						title={visit.title}
						status={visit.status}
						href={resolve('/volunteer/visits/[id]', { id: visit.id })}
					/>
				</li>
			{/each}
		</ul>
	</section>

	<Button href={resolve('/volunteer/tasks')} class="self-start @max-lg:w-full">
		Browse open tasks
	</Button>
</div>
