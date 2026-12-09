import { error } from '@sveltejs/kit';
import type { VisitStatus } from '#lib/components/ui/types.js';
import type { PageLoad } from './$types';

// Mock data until there is a backend (Figma: Desktop / 04 Task & Patient Overview – accepted).

const maria = {
	firstName: 'Maria',
	pronouns: { subject: 'she', object: 'her', possessive: 'her' },
	about:
		'82, retired primary school teacher. Lives alone in Urfahr; her daughter Eva visits at weekends.',
	routine: 'Lunch at 12:00, rest until 13:30. Early afternoon is her best time for a walk.',
	helps:
		'Speak slowly and face her. If she gets worried, walk back home along the river path she knows.',
	avoid: 'Busy streets and loud places. Do not correct her memories.',
	topics: 'Her garden, old Linz, Austrian folk songs.',
	emergency: { name: 'Eva Huber (daughter)', firstName: 'Eva', phone: '+436601234567' }
};

const visits: Record<
	string,
	{
		title: string;
		status: VisitStatus;
		when: string;
		meetingPoint: string;
		duration: string;
		recipient: typeof maria;
	}
> = {
	'walk-maria': {
		title: 'Afternoon walk with Maria',
		status: 'confirmed',
		when: 'Tue 1 Dec, 14:00–15:00',
		meetingPoint: 'Hauptstraße 12, 4040 Linz, front door',
		duration: '1 hour',
		recipient: maria
	},
	'walk-maria-nov': {
		title: 'Afternoon walk with Maria',
		status: 'report-due',
		when: 'Thu 26 Nov, 14:00–15:00',
		meetingPoint: 'Hauptstraße 12, 4040 Linz, front door',
		duration: '1 hour',
		recipient: maria
	},
	'music-weber': {
		title: 'Music and conversation with Mr Weber',
		status: 'rescheduled',
		when: 'Wed 2 Dec, 10:00–11:00 (moved from 9:00)',
		meetingPoint: 'Landstraße 40, 4020 Linz, 2nd floor',
		duration: '1 hour',
		recipient: {
			firstName: 'Mr Weber',
			pronouns: { subject: 'he', object: 'him', possessive: 'his' },
			about:
				'79, former bus driver and accordion player. Lives with his wife Helga in Linz centre.',
			routine: 'Breakfast at 8:00, a short nap after lunch. Mornings are his best time.',
			helps: 'Play songs he knows and let him lead the conversation. Sit where he can see you.',
			avoid: 'Rushing him or talking over the music. Do not quiz him about names.',
			topics: 'Accordion music, the old tram lines, his grandchildren.',
			emergency: { name: 'Helga Weber (wife)', firstName: 'Helga', phone: '+436607654321' }
		}
	},
	'reading-novak': {
		title: 'Reading the newspaper with Mrs Novak',
		status: 'cancelled',
		when: 'Fri 4 Dec, 15:30–16:15 (cancelled by her family)',
		meetingPoint: 'Kirchenplatz 3, 4060 Leonding',
		duration: '45 min',
		recipient: {
			firstName: 'Mrs Novak',
			pronouns: { subject: 'she', object: 'her', possessive: 'her' },
			about: '85, former librarian. Lives in assisted housing in Leonding.',
			routine: 'Coffee at 15:00 in the common room. She gets tired after 17:00.',
			helps: 'Read slowly and pause after each article so she can comment.',
			avoid: 'Sad or frightening news stories.',
			topics: 'Local events, gardening tips, the crossword.',
			emergency: { name: 'Petra Novak (niece)', firstName: 'Petra', phone: '+436609876543' }
		}
	}
};

export const load: PageLoad = ({ params, url }) => {
	const visit = visits[params.id];
	if (!visit) error(404, 'Visit not found');
	// Set by "Accept visit" on the task page; shows the "Visit accepted" banner.
	return { id: params.id, visit, justAccepted: url.searchParams.has('accepted') };
};
