<!-- An accepted visit with the recipient's profile (Figma: Desktop / 04 Task & Patient Overview – accepted). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Phone from '@lucide/svelte/icons/phone';
	import BackLink from '#lib/components/ui/BackLink.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import DetailList from '#lib/components/ui/DetailList.svelte';
	import Notice from '#lib/components/ui/Notice.svelte';
	import StatusPill from '#lib/components/ui/StatusPill.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const visit = $derived(data.visit);
	const person = $derived(visit.recipient);
	const upcoming = $derived(visit.status === 'confirmed' || visit.status === 'rescheduled');
</script>

<svelte:head><title>{visit.title} · CareConnect</title></svelte:head>

<div class="flex flex-col gap-6 @2xl:gap-8">
	{#if data.justAccepted}
		<Notice variant="success" title="Visit accepted" role="status">
			{person.firstName} and {person.pronouns.possessive} family got an SMS with your name and the time.
		</Notice>
	{/if}

	<BackLink href={resolve('/volunteer/visits')}>Back to My Visits</BackLink>

	<header class="flex flex-col items-start gap-2">
		<h1 class="text-h1-mobile md:text-h1">{visit.title}</h1>
		<StatusPill status={visit.status} />
	</header>

	<div class="grid items-start gap-6 @3xl:grid-cols-2">
		<div class="flex flex-col gap-6">
			<Card class="flex flex-col gap-4">
				<h2 class="text-h2">Your visit</h2>
				<DetailList
					items={[
						{ label: 'When', value: visit.when },
						{ label: 'Meeting point', value: visit.meetingPoint },
						{ label: 'Duration', value: visit.duration }
					]}
				/>
				{#if upcoming || visit.status === 'report-due'}
					<div class="flex flex-col gap-3">
						<Button href={resolve('/volunteer/visits/[id]/report', { id: data.id })} class="w-full">
							Write visit report
						</Button>
						<p class="text-ink-muted">
							Open it after the visit. Your hours count once the report is sent.
						</p>
						{#if upcoming}
							<!-- No logic yet. -->
							<Button variant="secondary" class="w-full">Cancel visit</Button>
						{/if}
					</div>
				{/if}
			</Card>
			<a
				href={resolve('/volunteer/guidelines')}
				class="inline-flex min-h-11 items-center gap-2 self-start text-body-strong text-primary"
			>
				<BookOpen aria-hidden="true" class="shrink-0" />
				Read the volunteer guidelines
			</a>
		</div>

		<Card class="flex flex-col gap-5">
			<h2 class="text-h2">About {person.firstName}</h2>
			<DetailList
				loose
				items={[
					{ label: `About ${person.pronouns.object}`, value: person.about },
					{ label: 'Daily routine', value: person.routine },
					{ label: 'What helps', value: person.helps },
					{ label: 'Please avoid', value: person.avoid },
					{ label: `Topics ${person.pronouns.subject} enjoys`, value: person.topics }
				]}
			/>
			<div class="flex flex-col items-start gap-3 rounded-md bg-danger-soft p-4">
				<h3 class="text-body-strong text-danger">Emergency contact</h3>
				<p>{person.emergency.name}</p>
				<Button href={`tel:${person.emergency.phone}`} variant="danger" icon={Phone}>
					Call {person.emergency.firstName}
				</Button>
			</div>
		</Card>
	</div>
</div>
