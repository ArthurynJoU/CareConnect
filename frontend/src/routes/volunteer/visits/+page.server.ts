import { db } from '#lib/server/db.js';
import { currentVolunteer } from '#lib/server/demo-volunteer.js';
import { parseVisitFilters } from '#lib/server/filters.js';
import { getVisits } from '#lib/server/volunteer.js';
import type { PageServerLoad } from './$types';

// Figma: Desktop / 05 My Visits (Calendar). The week and "Show" are in the URL
// (?week=2026-12-14&show=next-week), so a reload or a shared link keeps them.
export const load: PageServerLoad = async ({ url }) => ({
	...(await getVisits(db(), await currentVolunteer(), parseVisitFilters(url.searchParams))),
	ranges: [
		{ value: 'week', label: 'This week' },
		{ value: 'next-week', label: 'Next week' },
		{ value: 'month', label: 'This month' }
	]
});
