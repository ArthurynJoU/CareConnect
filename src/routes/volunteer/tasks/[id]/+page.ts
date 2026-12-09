import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// Mock data until there is a backend (Figma: Desktop / 03 Task & Patient Overview – open).
const tasks = {
	'afternoon-walk': {
		title: 'Afternoon walk',
		description:
			'Accompany Maria on a short walk in her neighbourhood while her daughter is at work.',
		when: 'Tue 1 Dec, 14:00–15:00 (1 hour)',
		area: 'Linz-Urfahr, 1.2 km from you',
		skills: 'Patience, good listener',
		recipientFirstName: 'Maria',
		lockedNote: 'Her biography, daily routine and notes open as soon as you accept this visit.',
		// The visit this request becomes once accepted.
		visitId: 'walk-maria'
	},
	'music-conversation': {
		title: 'Music and conversation',
		description: 'Listen to old records with Mr Weber and talk about the songs he loves.',
		when: 'Wed 2 Dec, 10:00–11:00 (1 hour)',
		area: 'Linz centre, 2.4 km from you',
		skills: 'Likes music, calm voice',
		recipientFirstName: 'Mr Weber',
		lockedNote: 'His biography, daily routine and notes open as soon as you accept this visit.',
		visitId: 'music-weber'
	},
	'reading-newspaper': {
		title: 'Reading the newspaper together',
		description:
			'Read the local news aloud with Mrs Novak and chat about what is happening in town.',
		when: 'Fri 4 Dec, 15:30–16:15 (45 min)',
		area: 'Leonding, 4.8 km from you',
		skills: 'Patience, reads aloud clearly',
		recipientFirstName: 'Mrs Novak',
		lockedNote: 'Her biography, daily routine and notes open as soon as you accept this visit.',
		visitId: 'reading-novak'
	}
};

export const load: PageLoad = ({ params }) => {
	const task = tasks[params.id as keyof typeof tasks];
	if (!task) error(404, 'Task not found');
	return { task };
};
