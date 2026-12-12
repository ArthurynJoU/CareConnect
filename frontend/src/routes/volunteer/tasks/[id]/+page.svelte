<!-- Open visit request (Figma: Desktop / 03 Task & Patient Overview – open). -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Lock from '@lucide/svelte/icons/lock';
	import BackLink from '#lib/components/ui/BackLink.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import DetailList from '#lib/components/ui/DetailList.svelte';
	import StatusPill from '#lib/components/ui/StatusPill.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const task = $derived(data.task);
	const possessive = $derived(`${task.recipientFirstName}’s`);
</script>

<svelte:head><title>{task.title} · CareConnect</title></svelte:head>

<div class="flex flex-col gap-6 @2xl:gap-8">
	<BackLink href={resolve('/volunteer/tasks')}>Back to task feed</BackLink>

	<header class="flex flex-col items-start gap-2">
		<h1 class="text-h1-mobile md:text-h1">{task.title}</h1>
		<StatusPill status="open" />
	</header>

	<div class="grid items-start gap-6 @3xl:grid-cols-2">
		<Card class="flex flex-col gap-4">
			<h2 class="text-h2">Task information</h2>
			<p>{task.description}</p>
			<DetailList
				layout="columns"
				items={[
					{ label: 'When', value: task.when },
					{ label: 'Area', value: task.area },
					{ label: 'Skills', value: task.skills },
					{ label: 'Meeting point', value: 'Shared after you accept' }
				]}
			/>
		</Card>

		<Card class="flex flex-col gap-4">
			<h2 class="flex items-center gap-3 text-h3">
				<Lock aria-hidden="true" size={28} class="shrink-0" />
				{possessive} profile is locked
			</h2>
			<p>{task.lockedNote}</p>
		</Card>
	</div>

	<!-- The accept action sends the demo SMS, then opens the visit with the "Visit accepted" banner. -->
	<form method="POST" action="?/accept" use:enhance class="flex">
		<Button type="submit" class="self-start @max-lg:w-full">Accept visit</Button>
	</form>
</div>
