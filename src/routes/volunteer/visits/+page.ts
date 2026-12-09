import type { VisitStatus } from '#lib/components/ui/types.js';
import type { PageLoad } from './$types';

// Mock data until there is a backend (Figma: Desktop / 05 My Visits (Calendar)).
export const load: PageLoad = () => ({
	week: {
		label: '30 Nov – 6 Dec',
		days: [
			{ date: new Date(2026, 10, 30) },
			{ date: new Date(2026, 11, 1), note: '1 visit', tone: 'visit' as const },
			{ date: new Date(2026, 11, 2), note: '1 visit', tone: 'visit' as const },
			{ date: new Date(2026, 11, 3) },
			{ date: new Date(2026, 11, 4), note: 'Cancelled', tone: 'cancelled' as const },
			{ date: new Date(2026, 11, 5) },
			{ date: new Date(2026, 11, 6) }
		]
	},
	ranges: [
		{ value: 'week', label: 'This week' },
		{ value: 'next-week', label: 'Next week' },
		{ value: 'month', label: 'This month' }
	],
	needsReport: [
		{
			id: 'walk-maria-nov',
			date: new Date(2026, 10, 26),
			title: 'Afternoon walk with Maria',
			status: 'report-due' as VisitStatus
		}
	],
	thisWeek: [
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
		},
		{
			id: 'reading-novak',
			date: new Date(2026, 11, 4),
			title: 'Reading the newspaper with Mrs Novak',
			status: 'cancelled' as VisitStatus
		}
	]
});
