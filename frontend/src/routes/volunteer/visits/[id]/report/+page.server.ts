import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { currentVolunteer } from '#lib/server/demo-volunteer.js';
import { formatDuration } from '#lib/server/format.js';
import { getReportInfo, parseId } from '#lib/server/volunteer.js';
import type { PageServerLoad } from './$types';

// Figma: Desktop / 06 Submit Visit Report Form. The form is connected in the next step.
export const load: PageServerLoad = async ({ params }) => {
	const id = parseId(params.id);
	const info = id && (await getReportInfo(db(), await currentVolunteer(), id));
	if (!info) error(404, 'Visit not found');
	return {
		id: params.id,
		recipient: info.recipient,
		impressions: [
			{ value: 'positive', label: 'Positive' },
			{ value: 'mixed', label: 'Mixed' },
			{ value: 'challenging', label: 'Challenging' }
		],
		durations: [
			{ value: 'as-planned', label: `${formatDuration(info.durationMinutes)}, as planned` },
			{ value: 'shorter', label: 'Shorter than planned' },
			{ value: 'longer', label: 'Longer than planned' }
		]
	};
};
