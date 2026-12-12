<!--
	One choice out of a few, shown as large cards (frame 06, "What were your impressions…").
	Native radio inputs, so keyboard and form validation work as usual.
-->
<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Circle from '@lucide/svelte/icons/circle';

	type Props = {
		legend: string;
		name: string;
		options: { value: string; label: string }[];
		value?: string;
		required?: boolean;
		class?: string;
	};

	let {
		legend,
		name,
		options,
		value = $bindable(),
		required = false,
		class: className
	}: Props = $props();
</script>

<fieldset class={['flex flex-col gap-3', className]}>
	<legend class="mb-3 text-body-strong">{legend}</legend>
	<div class="grid gap-3 @3xl:grid-cols-3">
		{#each options as option (option.value)}
			{@const checked = value === option.value}
			<label
				class={[
					'flex min-h-17 cursor-pointer items-center gap-3 rounded-md px-5 py-4',
					'has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary',
					checked
						? 'border-3 border-primary bg-primary-soft text-body-strong text-primary'
						: 'border-2 border-ink-muted bg-surface text-label'
				]}
			>
				<input
					type="radio"
					{name}
					value={option.value}
					{required}
					bind:group={value}
					class="sr-only"
				/>
				{#if checked}
					<CircleCheck aria-hidden="true" class="shrink-0" />
				{:else}
					<Circle aria-hidden="true" class="shrink-0" />
				{/if}
				{option.label}
			</label>
		{/each}
	</div>
</fieldset>
