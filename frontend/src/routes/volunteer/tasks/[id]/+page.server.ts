import { error, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { currentVolunteer } from '#lib/server/demo-volunteer.js';
import { sendSms } from '#lib/server/sms.js';
import { getTask, parseId } from '#lib/server/volunteer.js';
import { resolve } from '$app/paths';
import type { Actions, PageServerLoad } from './$types';
import { tasks } from './tasks.js';

// Figma: Desktop / 03 Task & Patient Overview – open.
export const load: PageServerLoad = async ({ params }) => {
	const id = parseId(params.id);
	const task = id && (await getTask(db(), await currentVolunteer(), id));
	if (!task) error(404, 'Task not found');
	return { task };
};

// Not connected to the database yet (next step): it still looks the task up in the old mock
// list (tasks.ts), so with database ids Accept shows "Task not found" for now.
// The only place a visit gets accepted; the dashboard's Accept button posts here too.
export const actions: Actions = {
	accept: async ({ params }) => {
		const task = tasks[params.id as keyof typeof tasks];
		if (!task) error(404, 'Task not found');

		await sendSms(`CareConnect: visit accepted - ${task.title}, ${task.when}.`);

		redirect(303, resolve('/volunteer/visits/[id]?accepted', { id: task.visitId }));
	}
};
