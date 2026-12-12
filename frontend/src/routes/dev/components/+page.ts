import { dev } from '$app/env';
import { error } from '@sveltejs/kit';

// Component showcase: only reachable while running `npm run dev`.
export const load = () => {
	if (!dev) error(404);
};
