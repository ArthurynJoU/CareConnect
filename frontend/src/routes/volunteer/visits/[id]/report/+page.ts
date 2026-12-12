import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// Mock data until there is a backend (Figma: Desktop / 06 Submit Visit Report Form).
const recipients: Record<string, string> = {
	'walk-maria': 'Maria',
	'walk-maria-nov': 'Maria',
	'music-weber': 'Mr Weber',
	'reading-novak': 'Mrs Novak'
};

export const load: PageLoad = ({ params }) => {
	const recipient = recipients[params.id];
	if (!recipient) error(404, 'Visit not found');
	return {
		id: params.id,
		recipient,
		impressions: [
			{ value: 'positive', label: 'Positive' },
			{ value: 'mixed', label: 'Mixed' },
			{ value: 'challenging', label: 'Challenging' }
		],
		durations: [
			{ value: 'as-planned', label: '1 hour, as planned' },
			{ value: 'shorter', label: 'Shorter than planned' },
			{ value: 'longer', label: 'Longer than planned' }
		]
	};
};
