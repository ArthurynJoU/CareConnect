<!-- Every UI component and variant, for checking against the Figma frame "Components v2". -->
<script lang="ts">
	import Home from '@lucide/svelte/icons/house';
	import Mic from '@lucide/svelte/icons/mic';
	import Phone from '@lucide/svelte/icons/phone';
	import AchievementBadge from '#lib/components/ui/AchievementBadge.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import GuidelineAccordion from '#lib/components/ui/GuidelineAccordion.svelte';
	import MetricCard from '#lib/components/ui/MetricCard.svelte';
	import NavItem from '#lib/components/ui/NavItem.svelte';
	import SearchField from '#lib/components/ui/SearchField.svelte';
	import SelectField from '#lib/components/ui/SelectField.svelte';
	import SiteFooter from '#lib/components/ui/SiteFooter.svelte';
	import SiteHeader from '#lib/components/ui/SiteHeader.svelte';
	import StatusPill from '#lib/components/ui/StatusPill.svelte';
	import TaskCard from '#lib/components/ui/TaskCard.svelte';
	import TextField from '#lib/components/ui/TextField.svelte';
	import VisitRow from '#lib/components/ui/VisitRow.svelte';
	import BackLink from '#lib/components/ui/BackLink.svelte';
	import DetailList from '#lib/components/ui/DetailList.svelte';
	import IconButton from '#lib/components/ui/IconButton.svelte';
	import Notice from '#lib/components/ui/Notice.svelte';
	import RadioCards from '#lib/components/ui/RadioCards.svelte';
	import TextAreaField from '#lib/components/ui/TextAreaField.svelte';
	import WeekCalendar from '#lib/components/ui/WeekCalendar.svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { resolve } from '$app/paths';

	// Demo links all point back here; the real pages don't exist yet.
	const here = resolve('/dev/components');

	type Theme = 'system' | 'light' | 'dark';
	let theme = $state<Theme>('system');

	$effect(() => {
		const root = document.documentElement;
		if (theme === 'system') delete root.dataset.theme;
		else root.dataset.theme = theme;
		return () => delete root.dataset.theme;
	});

	let location = $state('linz-5');
	let search = $state('');
	let name = $state('');
	let impression = $state('positive');
	let notes = $state('');
</script>

<svelte:head><title>Components · CareConnect</title></svelte:head>

<div class="@container flex flex-col gap-12 p-6 md:p-12">
	<div class="flex flex-wrap items-center justify-between gap-4">
		<h1 class="text-h1">Components</h1>
		<fieldset class="flex flex-wrap items-center gap-3">
			<legend class="sr-only">Theme</legend>
			{#each ['system', 'light', 'dark'] as const as option (option)}
				<Button
					variant={theme === option ? 'primary' : 'secondary'}
					aria-pressed={theme === option}
					onclick={() => (theme = option)}
				>
					{option}
				</Button>
			{/each}
		</fieldset>
	</div>

	<section class="flex flex-col gap-6">
		<h2 class="text-h2">Type</h2>
		<p class="text-h1">H1 · 40 / 48 bold</p>
		<p class="text-h2">H2 · 30 / 38 semibold</p>
		<p class="text-h3">H3 · 26 / 34 semibold</p>
		<p class="text-body">Body · 24 / 36 regular <span class="text-ink-muted">and muted</span></p>
		<p class="text-body-strong">Body strong · 24 / 36 semibold</p>
		<p class="text-label">Label · 24 / 32 medium</p>
		<p class="text-button">Button · 24 / 32 semibold</p>
		<p class="text-logo text-primary">Logo · 30 / 36 bold</p>
	</section>

	<section class="flex flex-col gap-6">
		<h2 class="text-h2">Buttons</h2>
		<div class="flex flex-wrap items-center gap-6">
			<Button>Button</Button>
			<Button variant="secondary">Button</Button>
			<Button variant="danger" icon={Phone}>Emergency contact</Button>
			<Button variant="secondary" icon={Mic}>Record a voice note</Button>
			<Button variant="danger" icon={Phone} compact>Emergency</Button>
			<Button disabled>Disabled</Button>
			<Button href={here} variant="secondary">Link</Button>
		</div>
	</section>

	<section class="flex flex-col gap-6">
		<h2 class="text-h2">Status</h2>
		<div class="flex flex-wrap gap-6">
			<StatusPill status="confirmed" />
			<StatusPill status="rescheduled" />
			<StatusPill status="cancelled" />
			<StatusPill status="report-due" />
			<StatusPill status="open" />
		</div>
	</section>

	<section class="flex flex-col gap-6">
		<h2 class="text-h2">Navigation</h2>
		<div class="flex flex-wrap items-start gap-12">
			<nav aria-label="Sidebar example" class="flex w-full max-w-73 flex-col gap-1">
				<NavItem href={here} active>Dashboard</NavItem>
				<NavItem href={here} active={false}>Community Task Feed</NavItem>
				<NavItem href={here} active={false}>My Visits</NavItem>
			</nav>
			<nav aria-label="Tab example" class="flex gap-2">
				<NavItem href={here} variant="tab" active>Home</NavItem>
				<NavItem href={here} variant="tab" active={false}>Tasks</NavItem>
				<NavItem href={here} variant="tab" icon={Home} active={false}>Visits</NavItem>
			</nav>
			<nav aria-label="Collapsible sidebar example" class="flex w-full max-w-73 flex-col gap-1">
				<NavItem href={here} active collapsible icon={Home} label="Dashboard">Dashboard</NavItem>
				<NavItem href={here} active={false} collapsible icon={Phone} label="My Visits">
					My Visits
				</NavItem>
			</nav>
			<!-- The same items as in the narrow sidebar: hover or tab to them for the tooltip. -->
			<div data-sidebar="collapsed">
				<nav aria-label="Collapsed sidebar example" class="flex w-18 flex-col gap-1">
					<NavItem href={here} active collapsible icon={Home} label="Dashboard">Dashboard</NavItem>
					<NavItem href={here} active={false} collapsible icon={Phone} label="My Visits">
						My Visits
					</NavItem>
				</nav>
			</div>
		</div>
	</section>

	<section class="flex flex-col gap-6">
		<h2 class="text-h2">Header and footer</h2>
		<p class="text-ink-muted">Resize the window below 768px for the mobile versions.</p>
		<SiteHeader class="-mx-6 md:mx-0" user={{ name: 'Hanna Leitner', initials: 'HL' }} />
		<SiteHeader class="-mx-6 md:mx-0" />
		<SiteFooter class="-mx-6 md:mx-0" />
	</section>

	<section class="flex flex-col gap-6">
		<h2 class="text-h2">Cards</h2>
		<div class="flex flex-wrap items-start gap-12">
			<TaskCard
				class="w-full max-w-130"
				category="Companionship"
				title="Afternoon walk"
				when="Tue 1 Dec · 14:00 · 1 hour"
				where="Linz-Urfahr · 1.2 km away"
				skills="Skills: patience, good listener"
				href={here}
			/>
			<div class="flex w-full max-w-160 flex-col gap-4">
				<VisitRow
					date={new Date(2026, 11, 1)}
					title="Afternoon walk with Maria"
					status="confirmed"
					href={here}
				/>
				<VisitRow
					date={new Date(2026, 11, 2)}
					title="Music and conversation with Mr Weber"
					status="rescheduled"
					href={here}
				/>
			</div>
		</div>
		<div class="flex flex-wrap items-start gap-12">
			<MetricCard class="w-full max-w-75" label="Upcoming visits" value={2} />
			<AchievementBadge class="w-full max-w-55" earned name="First visit" detail="Earned 12 Oct" />
			<AchievementBadge
				class="w-full max-w-55"
				earned={false}
				name="10 visits"
				detail="8 of 10 done"
			/>
		</div>
	</section>

	<section class="flex flex-col gap-6">
		<h2 class="text-h2">Fields</h2>
		<div class="flex flex-wrap items-start gap-12">
			<SelectField
				class="w-full max-w-85"
				label="Location"
				bind:value={location}
				options={[
					{ value: 'linz-5', label: 'Linz, within 5 km' },
					{ value: 'linz-10', label: 'Linz, within 10 km' }
				]}
			/>
			<SearchField
				class="w-full max-w-85"
				label="Search"
				placeholder="Walk, music, reading…"
				bind:value={search}
			/>
			<TextField class="w-full max-w-85" label="Full name" hint="As on your ID" bind:value={name} />
			<TextField
				class="w-full max-w-85"
				label="E-mail"
				type="email"
				error="Enter a valid e-mail address"
			/>
		</div>
	</section>

	<section class="flex flex-col gap-6">
		<h2 class="text-h2">Form controls</h2>
		<RadioCards
			legend="What were your impressions after the visit? *"
			name="demo-impression"
			options={[
				{ value: 'positive', label: 'Positive' },
				{ value: 'mixed', label: 'Mixed' },
				{ value: 'challenging', label: 'Challenging' }
			]}
			bind:value={impression}
		/>
		<TextAreaField
			label="Notes for the family"
			placeholder="What did you do together?"
			bind:value={notes}
		/>
		<div class="flex items-center gap-4">
			<IconButton icon={ChevronLeft} label="Previous week" />
			<p class="text-h3">30 Nov – 6 Dec</p>
			<IconButton icon={ChevronRight} label="Next week" />
		</div>
		<WeekCalendar
			label="Example week"
			days={[
				{ date: new Date(2026, 10, 30) },
				{ date: new Date(2026, 11, 1), note: '1 visit', tone: 'visit' },
				{ date: new Date(2026, 11, 2) },
				{ date: new Date(2026, 11, 3) },
				{ date: new Date(2026, 11, 4), note: 'Cancelled', tone: 'cancelled' },
				{ date: new Date(2026, 11, 5) },
				{ date: new Date(2026, 11, 6) }
			]}
		/>
	</section>

	<section class="flex flex-col gap-6">
		<h2 class="text-h2">Page parts</h2>
		<BackLink href={here}>Back to task feed</BackLink>
		<Notice variant="success" title="Visit accepted">
			Maria and her family got an SMS with your name and the time.
		</Notice>
		<Notice variant="danger" title="In an emergency">
			Call 144 for an ambulance first. Then press Emergency contact at the top of the page.
		</Notice>
		<div class="grid items-start gap-6 @3xl:grid-cols-2">
			<DetailList
				layout="columns"
				items={[
					{ label: 'When', value: 'Tue 1 Dec, 14:00–15:00 (1 hour)' },
					{ label: 'Area', value: 'Linz-Urfahr, 1.2 km from you' }
				]}
			/>
			<DetailList
				items={[
					{ label: 'When', value: 'Tue 1 Dec, 14:00–15:00' },
					{ label: 'Meeting point', value: 'Hauptstraße 12, 4040 Linz, front door' }
				]}
			/>
		</div>
	</section>

	<section class="flex flex-col gap-6">
		<h2 class="text-h2">Guidelines</h2>
		<div class="flex flex-wrap items-start gap-12">
			<GuidelineAccordion class="w-full max-w-160" title="Guideline title">
				Guideline text
			</GuidelineAccordion>
			<GuidelineAccordion class="w-full max-w-160" title="Guideline title" open>
				Guideline text
				{#snippet actions()}
					<Button variant="secondary">Edit</Button>
				{/snippet}
			</GuidelineAccordion>
		</div>
	</section>
</div>
