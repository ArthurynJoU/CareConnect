import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// Mock data until there is a backend (Figma: Desktop / 07 Report sent (confirmation)).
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
		recipient,
		hoursAdded: '1 hour',
		totalHours: 17,
		nextBadge: { name: '10 visits', detail: '9 of 10 done. One more visit to get this badge.' }
	};
};
