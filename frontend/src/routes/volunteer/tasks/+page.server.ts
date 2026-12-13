import { db } from '#lib/server/db.js';
import { currentVolunteer } from '#lib/server/demo-volunteer.js';
import { parseTaskFilters, taskDateRange } from '#lib/server/filters.js';
import { getCityOptions, getSkillOptions, getTaskFeed } from '#lib/server/volunteer.js';
import type { PageServerLoad } from './$types';

// Figma: Desktop / 02 Community Task Feed. The filters are in the URL (?q=…&skill=…&city=…&date=…),
// so a reload or a shared link keeps them.
export const load: PageServerLoad = async ({ url }) => {
	const volunteer = await currentVolunteer();
	const [cities, skills] = await Promise.all([getCityOptions(db()), getSkillOptions(db())]);

	const filters = parseTaskFilters(url.searchParams, {
		skills: skills.map((s) => s.value),
		cities: cities.map((c) => c.value),
		defaultCity: volunteer.city.toLowerCase()
	});
	const city = cities.find((c) => c.value === filters.city) ?? cities[0];

	const tasks = await getTaskFeed(db(), volunteer, {
		cityId: city.id,
		search: filters.q,
		skill: filters.skill,
		days: taskDateRange(filters.date)
	});

	return {
		filters,
		options: {
			city: cities.map(({ value, label }) => ({ value, label })),
			skill: [{ value: 'any', label: 'Any skill' }, ...skills],
			date: [
				{ value: 'any', label: 'Any date' },
				{ value: 'this-week', label: 'This week' },
				{ value: 'next-week', label: 'Next week' },
				{ value: 'month', label: 'This month' }
			]
		},
		tasks
	};
};
