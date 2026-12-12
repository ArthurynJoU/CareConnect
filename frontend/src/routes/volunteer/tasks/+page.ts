import type { PageLoad } from './$types';

// Mock data until there is a backend (Figma: Desktop / 02 Community Task Feed).
export const load: PageLoad = () => ({
	filters: {
		location: [
			{ value: 'linz-5', label: 'Linz, within 5 km' },
			{ value: 'linz-10', label: 'Linz, within 10 km' },
			{ value: 'linz-20', label: 'Linz, within 20 km' }
		],
		skills: [
			{ value: 'any', label: 'Any skill' },
			{ value: 'patience', label: 'Patience' },
			{ value: 'good-listener', label: 'Good listener' },
			{ value: 'music', label: 'Likes music' },
			{ value: 'reading', label: 'Reads aloud clearly' }
		],
		date: [
			{ value: 'any', label: 'Any date' },
			{ value: 'this-week', label: 'This week' },
			{ value: 'next-week', label: 'Next week' }
		]
	},
	tasks: [
		{
			id: 'afternoon-walk',
			category: 'Companionship',
			title: 'Afternoon walk',
			when: 'Tue 1 Dec · 14:00 · 1 hour',
			where: 'Linz-Urfahr · 1.2 km away',
			skills: 'Skills: patience, good listener'
		},
		{
			id: 'music-conversation',
			category: 'Social support',
			title: 'Music and conversation',
			when: 'Wed 2 Dec · 10:00 · 1 hour',
			where: 'Linz centre · 2.4 km away',
			skills: 'Skills: likes music, calm voice'
		},
		{
			id: 'reading-newspaper',
			category: 'Suggested for you',
			title: 'Reading the newspaper together',
			when: 'Fri 4 Dec · 15:30 · 45 min',
			where: 'Leonding · 4.8 km away',
			skills: 'Skills: patience, reads aloud clearly'
		}
	]
});
