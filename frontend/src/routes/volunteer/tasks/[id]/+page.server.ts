import { error, redirect } from '@sveltejs/kit';
import { sendSms } from '#lib/server/sms.js';
import { resolve } from '$app/paths';
import type { Actions } from './$types';
import { tasks } from './tasks.js';

// The only place a visit gets accepted; the dashboard's Accept button posts here too.
export const actions: Actions = {
	accept: async ({ params }) => {
		const task = tasks[params.id as keyof typeof tasks];
		if (!task) error(404, 'Task not found');

		await sendSms(`CareConnect: visit accepted - ${task.title}, ${task.when}.`);

		redirect(303, resolve('/volunteer/visits/[id]?accepted', { id: task.visitId }));
	}
};
