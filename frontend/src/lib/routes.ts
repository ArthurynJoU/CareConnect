import type { ResolvedPathname } from '$app/types';

/**
 * Pages from the Figma design that aren't built yet. SvelteKit can only type paths of routes
 * that exist, so these are cast. When a page is added, replace its entry with
 * `resolve('/…')` from `$app/paths` and delete it here.
 */
const planned = (path: `/${string}`) => path as ResolvedPathname;

export const plannedRoutes = {
	dashboard: planned('/dashboard'),
	account: planned('/account'),
	about: planned('/about'),
	contact: planned('/contact'),
	emergency: planned('/emergency'),
	privacy: planned('/privacy'),
	login: planned('/login'),
	logout: planned('/logout')
};
