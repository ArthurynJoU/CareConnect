import { currentVolunteer } from '#lib/server/demo-volunteer.js';
import type { LayoutServerLoad } from './$types';

// The volunteer shown in the header (no login yet: DEMO_VOLUNTEER_EMAIL in .env).
export const load: LayoutServerLoad = async () => {
	const volunteer = await currentVolunteer();
	return {
		user: { firstName: volunteer.firstName, name: volunteer.name, initials: volunteer.initials }
	};
};
