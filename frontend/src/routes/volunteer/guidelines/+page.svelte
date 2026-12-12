<!-- Volunteer guidelines (Figma: Desktop / 08 Guidelines). -->
<script lang="ts">
	import GuidelineAccordion from '#lib/components/ui/GuidelineAccordion.svelte';
	import Notice from '#lib/components/ui/Notice.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Guidelines · CareConnect</title></svelte:head>

<div class="flex flex-col gap-6 @2xl:gap-8">
	<header class="flex flex-col gap-3">
		<h1 class="text-h1-mobile md:text-h1">Guidelines</h1>
		<p class="text-ink-muted">Read these before your first visit. Tap a topic to open it.</p>
	</header>

	<Notice variant="danger" title="In an emergency">
		Call 144 for an ambulance first. Then press Emergency contact at the top of the page to reach
		the family.
	</Notice>

	<ul class="flex flex-col gap-3">
		{#each data.guidelines as guideline, i (guideline.id)}
			<li>
				<!-- The first topic starts open, as in the design. -->
				<GuidelineAccordion title={guideline.title} open={i === 0}>
					{guideline.body}
				</GuidelineAccordion>
			</li>
		{/each}
	</ul>
</div>
