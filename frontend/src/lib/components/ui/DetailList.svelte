<!--
	Label/value pairs as a <dl>.
	columns: label in a 200px column next to the value (frame 03, "Task information").
	stacked: label above the value (frame 04, "Your visit" and "About Maria").
-->
<script lang="ts">
	type Props = {
		items: { label: string; value: string }[];
		layout?: 'columns' | 'stacked';
		/** 20px between pairs instead of 16px (frame 04, "About Maria"). */
		loose?: boolean;
		class?: string;
	};

	let { items, layout = 'stacked', loose = false, class: className }: Props = $props();
</script>

<dl class={['flex flex-col', loose ? 'gap-5' : 'gap-4', className]}>
	{#each items as item (item.label)}
		<div
			class={layout === 'columns'
				? 'flex flex-col gap-1 @md:flex-row @md:gap-4'
				: 'flex flex-col gap-1'}
		>
			<dt class={['text-body-strong', layout === 'columns' && '@md:w-50 @md:shrink-0']}>
				{item.label}
			</dt>
			<dd>{item.value}</dd>
		</div>
	{/each}
</dl>
