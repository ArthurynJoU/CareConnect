<!-- "Back to …" link above a page heading (Figma: "Back link" in frames 03, 04, 06). -->
<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import type { Snippet } from 'svelte';

	type Props = { href: ResolvedPathname; children: Snippet };

	let { href, children }: Props = $props();
</script>

<a {href} class="inline-flex min-h-11 items-center gap-2 self-start text-body-strong text-primary">
	<ChevronLeft aria-hidden="true" class="shrink-0" />
	{@render children()}
</a>
