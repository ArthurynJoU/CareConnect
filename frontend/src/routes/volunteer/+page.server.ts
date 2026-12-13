import { db } from '#lib/server/db.js';
import { currentVolunteer } from '#lib/server/demo-volunteer.js';
import { getDashboard } from '#lib/server/volunteer.js';
import type { PageServerLoad } from './$types';

// Figma: Desktop / 01 Volunteer Dashboard.
export const load: PageServerLoad = async () => getDashboard(db(), await currentVolunteer());
