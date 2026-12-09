<!-- Figma: Status/Confirmed, Rescheduled, Cancelled, Report due, Open request. -->
<script lang="ts">
	import type { LucideIcon } from '@lucide/svelte';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import Clock from '@lucide/svelte/icons/clock';
	import Info from '@lucide/svelte/icons/info';
	import Pencil from '@lucide/svelte/icons/pencil';
	import type { VisitStatus } from './types';

	type Props = {
		status: VisitStatus;
		/** Overrides the default English label. */
		label?: string;
	};

	let { status, label }: Props = $props();

	const styles: Record<VisitStatus, { icon: LucideIcon; label: string; classes: string }> = {
		confirmed: { icon: CircleCheck, label: 'Confirmed', classes: 'bg-primary-soft text-primary' },
		rescheduled: { icon: Clock, label: 'Rescheduled', classes: 'bg-warning-soft text-warning' },
		cancelled: { icon: CircleX, label: 'Cancelled', classes: 'bg-danger-soft text-danger' },
		'report-due': { icon: Pencil, label: 'Report due', classes: 'bg-info-soft text-info' },
		open: { icon: Info, label: 'Open request', classes: 'bg-info-soft text-info' }
	};

	const style = $derived(styles[status]);
</script>

<span
	class={[
		'inline-flex items-center gap-2 rounded-sm py-1 pr-3 pl-2.5 text-body-strong',
		style.classes
	]}
>
	<style.icon aria-hidden="true" class="shrink-0" />
	{label ?? style.label}
</span>
