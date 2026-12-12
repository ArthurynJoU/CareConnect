<!-- Figma: Row/Visit. The whole row is one link. -->
<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import StatusPill from './StatusPill.svelte';
	import type { VisitStatus } from './types';

	type Props = {
		date: Date;
		title: string;
		status: VisitStatus;
		href: ResolvedPathname;
		locale?: string;
		class?: string;
	};

	let { date, title, status, href, locale = 'en-GB', class: className }: Props = $props();

	const month = $derived(date.toLocaleDateString(locale, { month: 'short' }).toUpperCase());
	const day = $derived(date.getDate());
	const fullDate = $derived(date.toLocaleDateString(locale, { dateStyle: 'full' }));
</script>

<!-- Rows under 384px (phones) get less padding, a smaller date and no chevron, so a long status fits. -->
<div class={['@container/visit', className]}>
	<a
		{href}
		class="flex items-center gap-3 rounded-md border border-line bg-surface p-3 hover:border-primary @sm/visit:gap-4 @sm/visit:p-4"
	>
		<span
			class="flex size-18 shrink-0 flex-col items-center justify-center rounded-md bg-primary-soft text-body-strong text-primary @sm/visit:size-21"
		>
			<span class="sr-only">{fullDate}</span>
			<span aria-hidden="true">{month}</span>
			<span aria-hidden="true" class="text-h2">{day}</span>
		</span>
		<span class="flex min-w-0 flex-1 flex-col items-start gap-2">
			<span class="text-body-strong">{title}</span>
			<StatusPill {status} />
		</span>
		<ChevronRight aria-hidden="true" class="hidden shrink-0 @sm/visit:block" />
	</a>
</div>
