import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { currentVolunteer } from '#lib/server/demo-volunteer.js';
import { formatDuration } from '#lib/server/format.js';
import { getProgress, getReportInfo, parseId } from '#lib/server/volunteer.js';
import type { PageServerLoad } from './$types';

// Figma: Desktop / 07 Report sent (confirmation).
export const load: PageServerLoad = async ({ params }) => {
	const id = parseId(params.id);
	const volunteer = await currentVolunteer();
	const info = id && (await getReportInfo(db(), volunteer, id));
	if (!info) error(404, 'Visit not found');
	const progress = await getProgress(db(), volunteer);
	return {
		recipient: info.recipient,
		hoursAdded: formatDuration(info.durationMinutes),
		totalHours: progress.totalHours,
		nextBadge: progress.nextBadge
	};
};
