import type { VisitStatus } from '#lib/components/ui/types.js';
import type { PageLoad } from './$types';

// Mock data until there is a backend (Figma: Desktop / 01 Volunteer Dashboard).
export const load: PageLoad = () => ({
	badges: [
		{ name: 'First visit', detail: 'Earned 12 Oct 2026', earned: true },
		{ name: '10 visits', detail: '8 of 10 done', earned: false },
		{ name: '1 year with CareConnect', detail: 'Joined March 2026', earned: false }
	],
	metrics: {
		upcomingVisits: 2,
		completedVisits: 8,
		hoursCounted: 16
	},
	suggestion: {
		id: 'reading-newspaper',
		category: 'Suggested for you',
		title: 'Reading the newspaper together',
		when: 'Fri 4 Dec · 15:30 · 45 min',
		where: 'Leonding · 4.8 km away',
		skills: 'Skills: patience, reads aloud clearly'
	},
	nextVisits: [
		{
			id: 'walk-maria',
			date: new Date(2026, 11, 1),
			title: 'Afternoon walk with Maria',
			status: 'confirmed' as VisitStatus
		},
		{
			id: 'music-weber',
			date: new Date(2026, 11, 2),
			title: 'Music and conversation with Mr Weber',
			status: 'rescheduled' as VisitStatus
		}
	]
});
