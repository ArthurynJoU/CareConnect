<!-- Report sent (Figma: Desktop / 07 Report sent (confirmation)). -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Check from '@lucide/svelte/icons/check';
	import AchievementBadge from '#lib/components/ui/AchievementBadge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Report sent · CareConnect</title></svelte:head>

<div class="flex flex-col gap-6 @2xl:gap-8">
	<header class="flex flex-col gap-4">
		<span
			class="flex size-24 items-center justify-center rounded-full bg-primary-soft text-primary"
		>
			<Check aria-hidden="true" size={48} />
		</span>
		<div class="flex flex-col gap-2">
			<h1 class="text-h1-mobile md:text-h1">Report sent</h1>
			<p class="text-ink-muted">
				Thank you, {data.user.firstName}. {data.recipient}’s family can read your report now.
			</p>
		</div>
	</header>

	<Card class="flex flex-col gap-4">
		<h2 class="text-h2">{data.hoursAdded} added</h2>
		<p>You now have {data.totalHours} hours with CareConnect.</p>
		<AchievementBadge earned={false} {...data.nextBadge} />
	</Card>

	<div class="flex flex-col gap-4 @lg:flex-row">
		<Button href={resolve('/volunteer')} class="@max-lg:w-full">Back to dashboard</Button>
		<Button href={resolve('/volunteer/visits')} variant="secondary" class="@max-lg:w-full">
			Go to My Visits
		</Button>
	</div>
</div>
