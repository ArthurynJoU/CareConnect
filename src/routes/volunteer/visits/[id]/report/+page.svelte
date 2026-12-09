<!-- Visit report form (Figma: Desktop / 06 Submit Visit Report Form). Nothing is saved yet. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Mic from '@lucide/svelte/icons/mic';
	import BackLink from '#lib/components/ui/BackLink.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Card from '#lib/components/ui/Card.svelte';
	import RadioCards from '#lib/components/ui/RadioCards.svelte';
	import SelectField from '#lib/components/ui/SelectField.svelte';
	import TextAreaField from '#lib/components/ui/TextAreaField.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let impression = $state('positive');
	let duration = $state('as-planned');
	let notes = $state('');

	// No logic yet: the browser checks the required fields, then the confirmation opens.
	function send(event: SubmitEvent) {
		event.preventDefault();
		void goto(resolve('/volunteer/visits/[id]/report/sent', { id: data.id }));
	}
</script>

<svelte:head><title>Visit report · CareConnect</title></svelte:head>

<div class="flex flex-col gap-6 @2xl:gap-8">
	<BackLink href={resolve('/volunteer/visits/[id]', { id: data.id })}>Back to visit</BackLink>

	<h1 class="text-h1-mobile md:text-h1">Visit report</h1>

	<form onsubmit={send} class="flex flex-col gap-6 @2xl:gap-8">
		<p class="text-ink-muted">Fields marked with * are required.</p>

		<Card class="flex flex-col gap-8">
			<RadioCards
				legend="What were your impressions after the visit? *"
				name="impression"
				options={data.impressions}
				bind:value={impression}
				required
			/>
			<SelectField
				label="How long was the visit? *"
				name="duration"
				options={data.durations}
				bind:value={duration}
				required
			/>
			<div class="flex flex-col items-start gap-2">
				<TextAreaField
					class="w-full"
					label="Notes for the family"
					name="notes"
					placeholder="What did you do together? What did {data.recipient} enjoy?"
					bind:value={notes}
				/>
				<!-- No logic yet. -->
				<Button variant="secondary" icon={Mic} class="@max-lg:w-full">
					Record a voice note instead
				</Button>
			</div>
		</Card>

		<Button type="submit" class="self-start @max-lg:w-full">Send report</Button>
	</form>
</div>
