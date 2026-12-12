<!-- Figma: Footer/Desktop, Footer/Mobile. -->
<script lang="ts">
	import { plannedRoutes as routes } from '#lib/routes.js';
	type Props = { class?: string };

	let { class: className }: Props = $props();

	const links = [
		{ href: routes.about, label: 'About us' },
		{ href: routes.contact, label: 'Contact' },
		{ href: routes.emergency, label: 'Emergency contact' },
		{ href: routes.privacy, label: 'Privacy' }
	];
</script>

<footer
	class={[
		'flex flex-col gap-3 border-t border-line bg-surface px-5 pt-6 pb-8',
		'md:flex-row-reverse md:items-center md:justify-between md:px-14 md:py-8',
		className
	]}
>
	<nav aria-label="Footer">
		<ul class="flex flex-col gap-3 md:flex-row md:gap-8">
			{#each links as link (link.href)}
				<li>
					<a href={link.href} class="text-label text-primary">{link.label}</a>
				</li>
			{/each}
		</ul>
	</nav>
	<p class="text-ink-muted">© 2026 CareConnect</p>
</footer>
