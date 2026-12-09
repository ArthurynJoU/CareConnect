<!--
	Message box with an icon and a title.
	success: "Visit accepted" banner (frame 04). danger: "In an emergency" box (frame 08).
-->
<script lang="ts">
	import type { LucideIcon } from '@lucide/svelte';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Phone from '@lucide/svelte/icons/phone';
	import type { Snippet } from 'svelte';

	type Props = {
		variant: 'success' | 'danger';
		title: string;
		/** Defaults to a check for success and a phone for danger. */
		icon?: LucideIcon;
		/** role="status" announces it to screen readers when it appears. */
		role?: 'status' | 'alert';
		children: Snippet;
		class?: string;
	};

	let { variant, title, icon, role, children, class: className }: Props = $props();

	const Icon = $derived(icon ?? (variant === 'success' ? CircleCheck : Phone));
</script>

<div
	{role}
	class={[
		'flex gap-4',
		variant === 'success'
			? 'rounded-md bg-primary-soft px-5 py-4'
			: 'rounded-lg border-2 border-danger bg-danger-soft p-5',
		className
	]}
>
	<Icon
		aria-hidden="true"
		size={28}
		class={['mt-1 shrink-0', variant === 'success' ? 'text-primary' : 'text-danger']}
	/>
	<div class="flex flex-col gap-1">
		<p class={['text-body-strong', variant === 'success' ? 'text-primary' : 'text-danger']}>
			{title}
		</p>
		<div>{@render children()}</div>
	</div>
</div>
