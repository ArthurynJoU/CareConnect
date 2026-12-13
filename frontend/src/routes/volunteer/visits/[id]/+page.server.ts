import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { currentVolunteer } from '#lib/server/demo-volunteer.js';
import { getVisit, parseId } from '#lib/server/volunteer.js';
import type { PageServerLoad } from './$types';

// Figma: Desktop / 04 Task & Patient Overview – accepted.
export const load: PageServerLoad = async ({ params, url }) => {
	const id = parseId(params.id);
	const visit = id && (await getVisit(db(), await currentVolunteer(), id));
	if (!visit) error(404, 'Visit not found');
	// Set by "Accept visit" on the task page; shows the "Visit accepted" banner.
	return { id: params.id, visit, justAccepted: url.searchParams.has('accepted') };
};
