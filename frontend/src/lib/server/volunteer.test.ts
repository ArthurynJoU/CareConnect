// Tests for the volunteer actions, against the local Docker database (backend/docker-compose.yml).
// Every test runs inside a transaction that is rolled back (undone) at the end, so the test data
// in the database stays exactly as it was.
import postgres, { type TransactionSql } from 'postgres';
import { loadEnv } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';
import {
	acceptRequest,
	declineRequest,
	getCityOptions,
	getDashboard,
	getTaskFeed,
	getVisits,
	getVolunteerByEmail,
	submitReport,
	type Volunteer
} from './volunteer.js';
import { parseVisitFilters, taskDateRange } from './filters.js';

const { DATABASE_URL } = loadEnv('test', process.cwd(), '');
if (!DATABASE_URL) throw new Error('DATABASE_URL is missing: copy .env.example to .env');

const sql = postgres(DATABASE_URL, { onnotice: () => {} });
afterAll(() => sql.end());

class Rollback extends Error {}

/** Runs `test` in a transaction, then undoes everything it changed. */
async function inRollback(test: (tx: TransactionSql) => Promise<void>) {
	try {
		await sql.begin(async (tx) => {
			await test(tx);
			throw new Rollback();
		});
	} catch (err) {
		if (!(err instanceof Rollback)) throw err;
	}
}

// People from the test data in careconnect_schema.sql
async function volunteer(tx: TransactionSql, email: string): Promise<Volunteer> {
	const found = await getVolunteerByEmail(tx, email);
	if (!found) throw new Error(`${email} is not in the test data`);
	return found;
}
const jonas = (tx: TransactionSql) => volunteer(tx, 'jonas.bauer@example.com'); // Linz
const hanna = (tx: TransactionSql) => volunteer(tx, 'hanna.leitner@example.com'); // Linz

type NewRequest = {
	recipient: string; // full name of a care recipient from the test data
	startsAt: string; // dates far from the test data, so the one-visit-per-day rules do not clash
	status: 'open' | 'rescheduled' | 'confirmed';
	volunteerId?: number;
};

/** Adds a visit request for one test and returns its id. */
async function addRequest(tx: TransactionSql, r: NewRequest): Promise<number> {
	const [row] = await tx<{ id: number }[]>`
		INSERT INTO visit_requests (care_recipient_id, title, activity_id, starts_at,
		                            duration_minutes, meeting_address, status, volunteer_id)
		SELECT cr.id, 'Test visit', a.id, ${r.startsAt}::timestamptz, 60, 'Test street 1',
		       ${r.status}, ${r.volunteerId ?? null}
		FROM care_recipients cr, activities a
		WHERE cr.full_name = ${r.recipient} AND a.name = 'Walk outside'
		RETURNING id::int
	`;
	if (!row) throw new Error(`No care recipient ${r.recipient}`);
	return row.id;
}

async function requestRow(tx: TransactionSql, id: number) {
	const [row] = await tx<{ status: string; volunteer_id: number | null }[]>`
		SELECT status, volunteer_id::int FROM visit_requests WHERE id = ${id}
	`;
	return row;
}

describe('acceptRequest', () => {
	it('makes an open request the volunteer’s confirmed visit', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx);
			const id = await addRequest(tx, {
				recipient: 'Maria Schwarz',
				startsAt: '2030-03-05 10:00 Europe/Vienna',
				status: 'open'
			});

			expect(await acceptRequest(tx, me, id)).toEqual({ ok: true });
			expect(await requestRow(tx, id)).toEqual({ status: 'confirmed', volunteer_id: me.id });
		});
	});

	it('also takes a rescheduled request', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx);
			const id = await addRequest(tx, {
				recipient: 'Maria Schwarz',
				startsAt: '2030-03-05 10:00 Europe/Vienna',
				status: 'rescheduled'
			});

			expect(await acceptRequest(tx, me, id)).toEqual({ ok: true });
			expect(await requestRow(tx, id)).toEqual({ status: 'confirmed', volunteer_id: me.id });
		});
	});

	it('gives a clear error when the volunteer already has a visit that day', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx);
			await addRequest(tx, {
				recipient: 'Helga Hofer',
				startsAt: '2030-03-05 09:00 Europe/Vienna',
				status: 'confirmed',
				volunteerId: me.id
			});
			const id = await addRequest(tx, {
				recipient: 'Maria Schwarz',
				startsAt: '2030-03-05 15:00 Europe/Vienna',
				status: 'open'
			});

			expect(await acceptRequest(tx, me, id)).toEqual({
				ok: false,
				message: 'You already have a visit on Tue 5 Mar. You can take only one visit per day.'
			});
			expect(await requestRow(tx, id)).toEqual({ status: 'open', volunteer_id: null });
		});
	});

	it('refuses a request another volunteer has already taken', async () => {
		await inRollback(async (tx) => {
			const other = await hanna(tx);
			const id = await addRequest(tx, {
				recipient: 'Maria Schwarz',
				startsAt: '2030-03-05 10:00 Europe/Vienna',
				status: 'open'
			});
			expect(await acceptRequest(tx, other, id)).toEqual({ ok: true });

			const result = await acceptRequest(tx, await jonas(tx), id);
			expect(result.ok).toBe(false);
			expect(await requestRow(tx, id)).toEqual({ status: 'confirmed', volunteer_id: other.id });
		});
	});

	it('also takes a request in another city (the volunteer decides)', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx); // Linz
			const id = await addRequest(tx, {
				recipient: 'Herbert Gruber', // Graz
				startsAt: '2030-03-05 10:00 Europe/Vienna',
				status: 'open'
			});

			expect(await acceptRequest(tx, me, id)).toEqual({ ok: true });
			expect(await requestRow(tx, id)).toEqual({ status: 'confirmed', volunteer_id: me.id });
		});
	});
});

describe('declineRequest', () => {
	it('refuses an empty reason and writes nothing', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx);
			const id = await addRequest(tx, {
				recipient: 'Maria Schwarz',
				startsAt: '2030-03-05 10:00 Europe/Vienna',
				status: 'open'
			});

			for (const reason of ['', '   ']) {
				expect(await declineRequest(tx, me, id, reason)).toEqual({
					ok: false,
					message: 'Please write why you decline this visit.'
				});
			}
			const declines = await tx`SELECT 1 FROM visit_declines WHERE visit_request_id = ${id}`;
			expect(declines).toHaveLength(0);
		});
	});

	it('saves the reason, keeps the request open and removes the suggestion', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx);
			const id = await addRequest(tx, {
				recipient: 'Maria Schwarz',
				startsAt: '2030-03-05 10:00 Europe/Vienna',
				status: 'open'
			});
			// Only this suggestion, so the dashboard shows it before the decline
			await tx`DELETE FROM visit_suggestions WHERE volunteer_id = ${me.id}`;
			await tx`
				INSERT INTO visit_suggestions (manager_id, volunteer_id, visit_request_id, note)
				SELECT id, ${me.id}, ${id}, 'Maria would like you'
				FROM users WHERE email = 'katrin.lehner@example.com'
			`;
			expect((await getDashboard(tx, me)).suggestion?.id).toBe(String(id));

			expect(await declineRequest(tx, me, id, '  I have an exam that day.  ')).toEqual({
				ok: true
			});

			const declines = await tx<{ reason: string; volunteer_id: number }[]>`
				SELECT reason, volunteer_id::int FROM visit_declines WHERE visit_request_id = ${id}
			`;
			expect(declines).toEqual([{ reason: 'I have an exam that day.', volunteer_id: me.id }]);
			expect(await requestRow(tx, id)).toEqual({ status: 'open', volunteer_id: null });
			expect((await getDashboard(tx, me)).suggestion).toBeNull();
		});
	});
});

describe('submitReport', () => {
	const report = { impression: 'positive', durationResult: 'as_planned', notes: 'We had coffee.' };

	/** A visit of Jonas that has already happened. */
	async function pastVisit(tx: TransactionSql, me: Volunteer) {
		return addRequest(tx, {
			recipient: 'Maria Schwarz',
			startsAt: '2025-03-05 10:00 Europe/Vienna',
			status: 'confirmed',
			volunteerId: me.id
		});
	}

	it('saves the report and marks the visit completed', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx);
			const id = await pastVisit(tx, me);

			expect(await submitReport(tx, me, id, report)).toEqual({ ok: true });

			const saved = await tx`
				SELECT impression, duration_result, notes FROM visit_reports WHERE visit_request_id = ${id}
			`;
			expect(saved).toEqual([
				{ impression: 'positive', duration_result: 'as_planned', notes: 'We had coffee.' }
			]);
			expect((await requestRow(tx, id))?.status).toBe('completed');
		});
	});

	it('refuses a second report for the same visit', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx);
			const id = await pastVisit(tx, me);
			await submitReport(tx, me, id, report);

			expect(await submitReport(tx, me, id, { ...report, impression: 'mixed' })).toEqual({
				ok: false,
				message: 'You have already sent a report for this visit.'
			});
			const saved = await tx`SELECT impression FROM visit_reports WHERE visit_request_id = ${id}`;
			expect(saved).toEqual([{ impression: 'positive' }]);
		});
	});

	it('refuses a report on someone else’s visit', async () => {
		await inRollback(async (tx) => {
			const id = await pastVisit(tx, await jonas(tx));

			expect((await submitReport(tx, await hanna(tx), id, report)).ok).toBe(false);
			const saved = await tx`SELECT 1 FROM visit_reports WHERE visit_request_id = ${id}`;
			expect(saved).toHaveLength(0);
		});
	});

	it('refuses a report before the visit has started', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx);
			const id = await addRequest(tx, {
				recipient: 'Maria Schwarz',
				startsAt: '2030-03-05 10:00 Europe/Vienna',
				status: 'confirmed',
				volunteerId: me.id
			});

			expect((await submitReport(tx, me, id, report)).ok).toBe(false);
		});
	});

	it('refuses values the form does not offer', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx);
			const id = await pastVisit(tx, me);

			expect((await submitReport(tx, me, id, { ...report, impression: 'great' })).ok).toBe(false);
			expect((await submitReport(tx, me, id, { ...report, durationResult: 'as-planned' })).ok).toBe(
				false
			);
			const saved = await tx`SELECT 1 FROM visit_reports WHERE visit_request_id = ${id}`;
			expect(saved).toHaveLength(0);
		});
	});
});

describe('task feed filters', () => {
	/** The ids the feed shows for these filters (city by name, e.g. 'graz'). */
	async function feedIds(
		tx: TransactionSql,
		filters: { city: string; search?: string; skill?: string; from?: string; to?: string }
	) {
		const city = (await getCityOptions(tx)).find((c) => c.value === filters.city);
		if (!city) throw new Error(`No city ${filters.city}`);
		const tasks = await getTaskFeed(tx, await jonas(tx), {
			cityId: city.id,
			search: filters.search ?? '',
			skill: filters.skill ?? 'any',
			days: filters.from && filters.to ? { from: filters.from, to: filters.to } : null
		});
		return tasks.map((t) => Number(t.id));
	}

	it('shows only the chosen city', async () => {
		await inRollback(async (tx) => {
			const linz = await addRequest(tx, {
				recipient: 'Maria Schwarz',
				startsAt: '2030-03-05 10:00 Europe/Vienna',
				status: 'open'
			});
			const graz = await addRequest(tx, {
				recipient: 'Herbert Gruber',
				startsAt: '2030-03-05 10:00 Europe/Vienna',
				status: 'rescheduled'
			});

			const inGraz = await feedIds(tx, { city: 'graz' });
			expect(inGraz).toContain(graz);
			expect(inGraz).not.toContain(linz);
			expect(await feedIds(tx, { city: 'linz' })).toContain(linz);
		});
	});

	it('searches title, description and activity, ignoring case and % signs', async () => {
		await inRollback(async (tx) => {
			const id = await addRequest(tx, {
				recipient: 'Maria Schwarz',
				startsAt: '2030-03-05 10:00 Europe/Vienna',
				status: 'open'
			});
			await tx`UPDATE visit_requests SET description = 'Bring the CROSSWORD' WHERE id = ${id}`;

			expect(await feedIds(tx, { city: 'linz', search: 'test visit' })).toContain(id); // title
			expect(await feedIds(tx, { city: 'linz', search: 'crossword' })).toContain(id); // description
			expect(await feedIds(tx, { city: 'linz', search: 'walk outside' })).toContain(id); // activity
			expect(await feedIds(tx, { city: 'linz', search: 'chess' })).not.toContain(id);
			// % is searched as a character, not as "anything"
			expect(await feedIds(tx, { city: 'linz', search: '%' })).not.toContain(id);
		});
	});

	it('filters by skill and by days', async () => {
		await inRollback(async (tx) => {
			const id = await addRequest(tx, {
				recipient: 'Maria Schwarz',
				startsAt: '2030-03-05 23:30 Europe/Vienna', // late evening: still 5 March in Vienna
				status: 'open'
			});
			await tx`
				INSERT INTO visit_request_skills (visit_request_id, skill_id)
				SELECT ${id}, id FROM skills WHERE name = 'Reading aloud'
			`;

			expect(await feedIds(tx, { city: 'linz', skill: 'reading-aloud' })).toContain(id);
			expect(await feedIds(tx, { city: 'linz', skill: 'guitar' })).not.toContain(id);
			expect(await feedIds(tx, { city: 'linz', from: '2030-03-05', to: '2030-03-05' })).toContain(
				id
			);
			expect(
				await feedIds(tx, { city: 'linz', from: '2030-03-06', to: '2030-03-12' })
			).not.toContain(id);
		});
	});
});

describe('My Visits filters', () => {
	it('shows the chosen week, and "Show" picks the list', async () => {
		await inRollback(async (tx) => {
			const me = await jonas(tx);
			// Thursday 7 March 2030 and Tuesday 12 March 2030 (the week after)
			for (const startsAt of ['2030-03-07 10:00 Europe/Vienna', '2030-03-12 10:00 Europe/Vienna']) {
				await addRequest(tx, {
					recipient: 'Maria Schwarz',
					startsAt,
					status: 'confirmed',
					volunteerId: me.id
				});
			}
			const visits = (query: string) =>
				getVisits(tx, me, parseVisitFilters(new URLSearchParams(query)));

			const week = await visits('week=2030-03-06'); // a Wednesday: the week starts Monday 4 March
			expect(week.week.start).toBe('2030-03-04');
			expect(week.week.previous).toBe('2030-02-25');
			expect(week.week.next).toBe('2030-03-11');
			expect(week.week.days.map((d) => d.note ?? '')).toEqual(['', '', '', '1 visit', '', '', '']);
			expect(week.list.heading).toBe('4 Mar – 10 Mar');
			expect(week.list.visits).toHaveLength(1);

			const next = await visits('week=2030-03-04&show=next-week');
			expect(next.list.heading).toBe('11 Mar – 17 Mar');
			expect(next.list.visits).toHaveLength(1);

			const month = await visits('week=2030-03-04&show=month');
			expect(month.list.heading).toBe('March 2030');
			expect(month.list.visits).toHaveLength(2);
		});
	});

	it('uses the defaults for values it does not know', () => {
		const filters = parseVisitFilters(
			new URLSearchParams('week=banana&show=year'),
			new Date('2030-03-07T10:00:00Z')
		);
		expect(filters.show).toBe('week');
		expect(filters.weekStart.toISOString().slice(0, 10)).toBe('2030-03-04');
	});
});

describe('task feed date options', () => {
	it('counts from today, also on a Sunday', () => {
		const sunday = new Date('2026-12-13T09:00:00Z');
		expect(taskDateRange('this-week', sunday)).toEqual({ from: '2026-12-13', to: '2026-12-13' });
		expect(taskDateRange('next-week', sunday)).toEqual({ from: '2026-12-14', to: '2026-12-20' });
		expect(taskDateRange('month', sunday)).toEqual({ from: '2026-12-13', to: '2026-12-31' });
		expect(taskDateRange('any', sunday)).toBeNull();
	});
});
