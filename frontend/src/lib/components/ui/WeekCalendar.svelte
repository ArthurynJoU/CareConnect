<!--
	One week as day cells (frame 05, "Week (event calendar)").
	Seven columns when the page content is 928px or wider; below that the row scrolls sideways.
-->
<script lang="ts">
	type Day = {
		date: Date;
		/** Shown under the date, e.g. "1 visit" or "Cancelled". */
		note?: string;
		tone?: 'visit' | 'cancelled';
	};

	type Props = { days: Day[]; locale?: string; label: string; class?: string };

	let { days, locale = 'en-GB', label, class: className }: Props = $props();
</script>

<ul
	aria-label={label}
	class={[
		'flex snap-x gap-3 overflow-x-auto py-1 @min-[58rem]:grid @min-[58rem]:grid-cols-7 @min-[58rem]:overflow-visible',
		className
	]}
>
	{#each days as day (day.date.toISOString())}
		<li
			class={[
				'relative flex min-w-28 shrink-0 snap-start flex-col items-center gap-1 rounded-md px-1 py-3 @min-[58rem]:min-w-0',
				day.tone === 'visit' && 'border-2 border-primary bg-surface',
				day.tone === 'cancelled' && 'border-2 border-danger bg-surface',
				!day.tone && 'border border-line'
			]}
		>
			<span class="sr-only">{day.date.toLocaleDateString(locale, { dateStyle: 'full' })}</span>
			<span aria-hidden="true" class="text-label text-ink-muted">
				{day.date.toLocaleDateString(locale, { weekday: 'short' })}
			</span>
			<span aria-hidden="true" class="text-h3">{day.date.getDate()}</span>
			<span class={['min-h-9', day.tone === 'cancelled' ? 'text-danger' : 'text-primary']}>
				{day.note ?? ''}
			</span>
		</li>
	{/each}
</ul>
