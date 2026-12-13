// No login yet: every visitor of the volunteer pages is the volunteer named in DEMO_VOLUNTEER_EMAIL.
// When login exists, this file is replaced by "the volunteer who is logged in".
import { error } from '@sveltejs/kit';
import { DEMO_VOLUNTEER_EMAIL } from '$app/env/private';
import { db } from './db.js';
import { getVolunteerByEmail, type Volunteer } from './volunteer.js';

export async function currentVolunteer(): Promise<Volunteer> {
	const volunteer = await getVolunteerByEmail(db(), DEMO_VOLUNTEER_EMAIL);
	if (!volunteer) {
		error(
			500,
			`No volunteer with the e-mail ${DEMO_VOLUNTEER_EMAIL} (DEMO_VOLUNTEER_EMAIL in .env).`
		);
	}
	return volunteer;
}
