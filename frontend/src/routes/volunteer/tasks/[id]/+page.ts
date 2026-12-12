import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';
import { tasks } from './tasks.js';

export const load: PageLoad = ({ params }) => {
	const task = tasks[params.id as keyof typeof tasks];
	if (!task) error(404, 'Task not found');
	return { task };
};
