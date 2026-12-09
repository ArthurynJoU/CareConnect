import type { LayoutLoad } from './$types';

// Mock data until there is a backend and login.
export const load: LayoutLoad = () => ({
	user: { firstName: 'Hanna', name: 'Hanna Leitner', initials: 'HL' }
});
