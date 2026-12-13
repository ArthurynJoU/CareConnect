// Everything the volunteer pages read from and write to the database
// (tables in backend/careconnect_schema.sql).
//
// Every function takes `db` first: the shared connection in the app, a transaction in the tests.
// The write functions are one SQL statement each, so they either happen completely or not at all,
// and they return { ok: false, message } with a sentence for the volunteer instead of a database error.
import type { VisitStatus } from '#lib/components/ui/types.js';
import type { Db } from './db.js';
import { isoDay, visitListRange, type DayRange, type VisitFilters } from './filters.js';
import {
	addDays,
	calendarDate,
	firstName,
	formatCalendarDay,
	formatCalendarMonth,
	formatCardWhen,
	formatDate,
	formatDay,
	formatDuration,
	formatMonth,
	formatTimeRange,
	initials
} from './format.js';

export type Volunteer = {
	id: number;
	name: string;
	firstName: string;
	initials: string;
	cityId: number;
	city: string;
};

export type Result = { ok: true } | { ok: false; message: string };

/** The id from a URL like /volunteer/tasks/12, or null if it is not a whole number above 0. */
export function parseId(value: string): number | null {
	return /^[1-9]\d{0,15}$/.test(value) ? Number(value) : null;
}

// ---------------------------------------------------------------------------------------------
// The current volunteer
// ---------------------------------------------------------------------------------------------

export async function getVolunteerByEmail(db: Db, email: string): Promise<Volunteer | null> {
	const [row] = await db<{ id: number; full_name: string; city_id: number; city: string }[]>`
		SELECT u.id::int AS id, u.full_name, v.city_id, c.name AS city
		FROM users u
		JOIN volunteers v ON v.user_id = u.id
		JOIN cities c ON c.id = v.city_id
		WHERE u.email = ${email}
	`;
	if (!row) return null;
	return {
		id: row.id,
		name: row.full_name,
		firstName: firstName(row.full_name),
		initials: initials(row.full_name),
		cityId: row.city_id,
		city: row.city
	};
}

// ---------------------------------------------------------------------------------------------
// Requests that need a volunteer (task feed, task page, "Suggested for you")
// ---------------------------------------------------------------------------------------------

type RequestRow = {
	id: number;
	title: string;
	description: string | null;
	starts_at: Date;
	duration_minutes: number;
	activity: string;
	city: string;
	recipient_name: string;
	skills: string;
	suggested: boolean;
	note: string | null;
};

/** Narrows requestsFor(); every field is optional. */
type RequestQuery = {
	id?: number;
	cityId?: number;
	/** Words to find in the title, description or activity (case does not matter) */
	search?: string;
	/** A skill's value from the Skills select, e.g. "reading-aloud" */
	skill?: string;
	days?: DayRange | null;
	suggestedOnly?: boolean;
};

/**
 * Open and rescheduled requests that have not started yet, in any city unless `cityId` is given:
 * a volunteer may take a request anywhere (team decision; the responsibility is theirs).
 * `suggested` and `note` come from a manager's suggestion that this volunteer has not declined.
 */
function requestsFor(db: Db, volunteer: Volunteer, query: RequestQuery = {}) {
	// Each filter adds one line to WHERE, or nothing (an empty fragment) when it is not used.
	// Values always go in as ${…} parameters, never pasted into the SQL text.
	const none = db``;
	const { id, cityId, search, skill, days, suggestedOnly } = query;
	const pattern = search ? `%${search.replace(/[\\%_]/g, '\\$&')}%` : '';
	return db<RequestRow[]>`
		SELECT vr.id::int AS id, vr.title, vr.description, vr.starts_at, vr.duration_minutes,
		       a.name AS activity, c.name AS city, cr.full_name AS recipient_name,
		       COALESCE((SELECT string_agg(lower(sk.name), ', ' ORDER BY sk.name)
		                 FROM visit_request_skills rs JOIN skills sk ON sk.id = rs.skill_id
		                 WHERE rs.visit_request_id = vr.id), '') AS skills,
		       (s.id IS NOT NULL) AS suggested,
		       s.note
		FROM visit_requests vr
		JOIN care_recipients cr ON cr.id = vr.care_recipient_id
		JOIN cities c ON c.id = cr.city_id
		JOIN activities a ON a.id = vr.activity_id
		LEFT JOIN visit_suggestions s
		       ON s.visit_request_id = vr.id AND s.volunteer_id = ${volunteer.id}
		      AND NOT EXISTS (SELECT 1 FROM visit_declines d
		                      WHERE d.visit_request_id = vr.id AND d.volunteer_id = ${volunteer.id})
		WHERE vr.status IN ('open', 'rescheduled')
		  AND vr.starts_at > now()
		  ${id ? db`AND vr.id = ${id}` : none}
		  ${cityId ? db`AND cr.city_id = ${cityId}` : none}
		  ${suggestedOnly ? db`AND s.id IS NOT NULL` : none}
		  ${search ? db`AND (vr.title ILIKE ${pattern} OR vr.description ILIKE ${pattern} OR a.name ILIKE ${pattern})` : none}
		  ${
				skill
					? db`AND EXISTS (SELECT 1 FROM visit_request_skills rs JOIN skills sk ON sk.id = rs.skill_id
					                 WHERE rs.visit_request_id = vr.id
					                   AND replace(lower(sk.name), ' ', '-') = ${skill})`
					: none
			}
		  ${
				days
					? db`AND (vr.starts_at AT TIME ZONE 'Europe/Vienna')::date
					         BETWEEN ${days.from}::date AND ${days.to}::date`
					: none
			}
		ORDER BY vr.starts_at, vr.id
	`;
}

/** The shape of a TaskCard (task feed and dashboard). */
function toTaskCard(row: RequestRow) {
	return {
		id: String(row.id),
		category: row.suggested ? 'Suggested for you' : row.activity,
		title: row.title,
		when: formatCardWhen(row.starts_at, row.duration_minutes),
		// The street address is shared only after the volunteer accepts.
		where: row.city,
		skills: row.skills ? `Skills: ${row.skills}` : undefined
	};
}

export type TaskFeedQuery = {
	cityId: number;
	search: string;
	/** A skill's value, or 'any' */
	skill: string;
	days: DayRange | null;
};

export async function getTaskFeed(db: Db, volunteer: Volunteer, feed: TaskFeedQuery) {
	const rows = await requestsFor(db, volunteer, {
		cityId: feed.cityId,
		search: feed.search || undefined,
		skill: feed.skill === 'any' ? undefined : feed.skill,
		days: feed.days
	});
	return rows.map(toTaskCard);
}

export async function getTask(db: Db, volunteer: Volunteer, id: number) {
	const [row] = await requestsFor(db, volunteer, { id });
	if (!row) return null;
	const name = firstName(row.recipient_name);
	const skills = row.skills ? row.skills[0].toUpperCase() + row.skills.slice(1) : 'None needed';
	return {
		title: row.title,
		description: row.description ?? row.activity,
		when: `${formatTimeRange(row.starts_at, row.duration_minutes)} (${formatDuration(row.duration_minutes)})`,
		area: row.city,
		skills,
		recipientFirstName: name,
		lockedNote: `${name}’s biography, daily routine and notes open as soon as you accept this visit.`,
		// A request and the visit it becomes have the same id.
		visitId: String(row.id)
	};
}

/** The cities for the task feed's City select; `value` is the name in lower case. */
export async function getCityOptions(db: Db) {
	const rows = await db<{ id: number; name: string }[]>`SELECT id, name FROM cities ORDER BY name`;
	return rows.map((r) => ({ id: r.id, value: r.name.toLowerCase(), label: r.name }));
}

/** The skills list for the task feed filter. */
export async function getSkillOptions(db: Db) {
	const rows = await db<{ name: string }[]>`SELECT name FROM skills ORDER BY name`;
	return rows.map((r) => ({ value: r.name.toLowerCase().replaceAll(' ', '-'), label: r.name }));
}

// ---------------------------------------------------------------------------------------------
// The volunteer's own visits
// ---------------------------------------------------------------------------------------------

type VisitRow = {
	id: number;
	title: string;
	status: string;
	starts_at: Date;
	duration_minutes: number;
	has_report: boolean;
};

/**
 * The status pill for a visit, or null for a finished visit with a report (no pill for that yet).
 * A visit that has started and has no report is "report-due".
 */
function pillStatus(row: VisitRow, now = new Date()): VisitStatus | null {
	if (row.status === 'rescheduled') return 'rescheduled';
	if (row.status === 'cancelled') return 'cancelled';
	if (row.has_report) return null;
	return row.starts_at <= now ? 'report-due' : 'confirmed';
}

/**
 * Visits of this volunteer: the ones they took (confirmed, completed or cancelled later), and
 * rescheduled ones they had before (the slot was taken from them, so volunteer_id is empty and
 * previous_volunteer_id is theirs).
 */
const ownVisits = (db: Db, volunteer: Volunteer) => db`
	(   (vr.volunteer_id = ${volunteer.id} AND vr.status IN ('confirmed', 'completed', 'cancelled'))
	 OR (vr.previous_volunteer_id = ${volunteer.id} AND vr.status = 'rescheduled'))
`;

async function visitRows(db: Db, volunteer: Volunteer) {
	return db<VisitRow[]>`
		SELECT vr.id::int AS id, vr.title, vr.status, vr.starts_at, vr.duration_minutes,
		       (rep.id IS NOT NULL) AS has_report
		FROM visit_requests vr
		LEFT JOIN visit_reports rep ON rep.visit_request_id = vr.id
		WHERE ${ownVisits(db, volunteer)}
		ORDER BY vr.starts_at, vr.id
	`;
}

/** The shape of a VisitRow component. */
function toVisitRow(row: VisitRow, status: VisitStatus) {
	return { id: String(row.id), date: calendarDate(row.starts_at), title: row.title, status };
}

export async function getDashboard(db: Db, volunteer: Volunteer) {
	const [stats] = await db<
		{
			upcoming_visits: number;
			completed_visits: number;
			hours_counted: number;
			first_visit_at: Date | null;
			joined_at: Date;
		}[]
	>`
		SELECT upcoming_visits::int, completed_visits::int, hours_counted::float8,
		       first_visit_at, joined_at
		FROM volunteer_stats WHERE volunteer_id = ${volunteer.id}
	`;
	if (!stats) throw new Error(`No statistics for volunteer ${volunteer.id}`);

	const [suggestionRow] = await requestsFor(db, volunteer, { suggestedOnly: true });

	const now = new Date();
	const nextVisits = (
		await db<VisitRow[]>`
			SELECT vr.id::int AS id, vr.title, vr.status, vr.starts_at, vr.duration_minutes,
			       false AS has_report
			FROM visit_requests vr
			WHERE vr.volunteer_id = ${volunteer.id} AND vr.status = 'confirmed' AND vr.starts_at > now()
			ORDER BY vr.starts_at, vr.id
		`
	).map((row) => toVisitRow(row, 'confirmed'));

	return {
		badges: badges(stats.completed_visits, stats.first_visit_at, stats.joined_at, now),
		metrics: {
			upcomingVisits: stats.upcoming_visits,
			completedVisits: stats.completed_visits,
			hoursCounted: Math.round(stats.hours_counted * 10) / 10
		},
		suggestion: suggestionRow ? { ...toTaskCard(suggestionRow), note: suggestionRow.note } : null,
		nextVisits
	};
}

/** Badges are not stored (team decision): they are worked out from volunteer_stats each time. */
function badges(completed: number, firstVisitAt: Date | null, joinedAt: Date, now: Date) {
	const oneYearAgo = new Date(now);
	oneYearAgo.setFullYear(now.getFullYear() - 1);
	return [
		{
			name: 'First visit',
			detail: firstVisitAt ? `Earned ${formatDate(firstVisitAt)}` : 'After your first visit',
			earned: firstVisitAt !== null
		},
		{
			name: '10 visits',
			detail: completed >= 10 ? `${completed} visits done` : `${completed} of 10 done`,
			earned: completed >= 10
		},
		{
			name: '1 year with CareConnect',
			detail: `Joined ${formatMonth(joinedAt)}`,
			earned: joinedAt <= oneYearAgo
		}
	];
}

/** The next badge to work towards, for the "Report sent" page. */
export async function getProgress(db: Db, volunteer: Volunteer) {
	const [stats] = await db<{ completed_visits: number; hours_counted: number; joined_at: Date }[]>`
		SELECT completed_visits::int, hours_counted::float8, joined_at
		FROM volunteer_stats WHERE volunteer_id = ${volunteer.id}
	`;
	if (!stats) throw new Error(`No statistics for volunteer ${volunteer.id}`);
	const left = 10 - stats.completed_visits;
	const nextBadge =
		left > 0
			? {
					name: '10 visits',
					detail: `${stats.completed_visits} of 10 done. ${left === 1 ? 'One more visit' : `${left} more visits`} to get this badge.`
				}
			: { name: '1 year with CareConnect', detail: `Joined ${formatMonth(stats.joined_at)}.` };
	return { totalHours: Math.round(stats.hours_counted * 10) / 10, nextBadge };
}

/**
 * My Visits: the calendar week (Monday to Sunday), the list chosen with "Show", and every
 * visit that has started but has no report yet (whatever the filters say).
 */
export async function getVisits(db: Db, volunteer: Volunteer, filters: VisitFilters) {
	const now = new Date();
	const rows = (await visitRows(db, volunteer))
		.map((row) => ({ row, day: isoDay(calendarDate(row.starts_at)), status: pillStatus(row, now) }))
		.filter((v): v is { row: VisitRow; day: string; status: VisitStatus } => v.status !== null);

	const days = Array.from({ length: 7 }, (_, i) => addDays(filters.weekStart, i));
	const range = visitListRange(filters);
	const inList = rows.filter((v) => v.day >= range.from && v.day <= range.to);

	return {
		week: {
			start: isoDay(filters.weekStart),
			previous: isoDay(addDays(filters.weekStart, -7)),
			next: isoDay(addDays(filters.weekStart, 7)),
			label: `${formatCalendarDay(days[0])} – ${formatCalendarDay(days[6])}`,
			days: days.map((date) => {
				const that = rows.filter((v) => v.day === isoDay(date));
				const active = that.filter((v) => v.status !== 'cancelled').length;
				if (active > 0) {
					return {
						date,
						note: active === 1 ? '1 visit' : `${active} visits`,
						tone: 'visit' as const
					};
				}
				if (that.length > 0) return { date, note: 'Cancelled', tone: 'cancelled' as const };
				return { date };
			})
		},
		show: filters.show,
		list: {
			heading:
				filters.show === 'month'
					? formatCalendarMonth(filters.weekStart)
					: `${formatCalendarDay(new Date(`${range.from}T12:00:00Z`))} – ${formatCalendarDay(new Date(`${range.to}T12:00:00Z`))}`,
			visits: inList.map((v) => toVisitRow(v.row, v.status))
		},
		needsReport: rows
			.filter((v) => v.status === 'report-due')
			.map((v) => toVisitRow(v.row, 'report-due'))
	};
}

type VisitDetailRow = VisitRow & {
	meeting_address: string;
	full_name: string;
	about: string | null;
	daily_routine: string | null;
	what_helps: string | null;
	triggers: string | null;
	topics_enjoyed: string | null;
	must_know: string | null;
	emergency_name: string;
	emergency_phone: string;
};

async function visitDetailRow(db: Db, volunteer: Volunteer, id: number) {
	const [row] = await db<VisitDetailRow[]>`
		SELECT vr.id::int AS id, vr.title, vr.status, vr.starts_at, vr.duration_minutes,
		       (rep.id IS NOT NULL) AS has_report, vr.meeting_address,
		       cr.full_name, cr.about, cr.daily_routine, cr.what_helps, cr.triggers,
		       cr.topics_enjoyed, cr.must_know, cr.emergency_name, cr.emergency_phone
		FROM visit_requests vr
		JOIN care_recipients cr ON cr.id = vr.care_recipient_id
		LEFT JOIN visit_reports rep ON rep.visit_request_id = vr.id
		WHERE vr.id = ${id} AND ${ownVisits(db, volunteer)}
	`;
	return row ?? null;
}

/** One of the volunteer's visits with the profile of the person, or null (the page shows a 404). */
export async function getVisit(db: Db, volunteer: Volunteer, id: number) {
	const row = await visitDetailRow(db, volunteer, id);
	if (!row) return null;
	const status = pillStatus(row);
	// A finished visit with a report has no page yet (there is no "completed" pill).
	if (!status) return null;

	const name = firstName(row.full_name);
	const notGiven = 'Not given';
	return {
		title: row.title,
		status,
		when: formatTimeRange(row.starts_at, row.duration_minutes),
		meetingPoint: row.meeting_address,
		duration: formatDuration(row.duration_minutes),
		recipient: {
			firstName: name,
			// The page puts these into sentences ("Topics … enjoys", "… family"). The database has
			// no gender for the person, so the first name stands in for he/she.
			pronouns: { subject: name, object: name, possessive: `${name}’s` },
			// "Anything a volunteer must know?" has no own field on the page yet, so it goes here.
			about: [row.about, row.must_know].filter(Boolean).join(' ') || notGiven,
			routine: row.daily_routine ?? notGiven,
			helps: row.what_helps ?? notGiven,
			avoid: row.triggers ?? notGiven,
			topics: row.topics_enjoyed ?? notGiven,
			emergency: {
				name: row.emergency_name,
				firstName: firstName(row.emergency_name),
				phone: row.emergency_phone.replace(/\s+/g, '')
			}
		}
	};
}

/** What the report pages need: the person's first name and the planned length. Includes finished visits. */
export async function getReportInfo(db: Db, volunteer: Volunteer, id: number) {
	const row = await visitDetailRow(db, volunteer, id);
	if (!row) return null;
	return {
		recipient: firstName(row.full_name),
		durationMinutes: row.duration_minutes,
		hasReport: row.has_report
	};
}

// ---------------------------------------------------------------------------------------------
// Actions (connected to the buttons in the next step)
// ---------------------------------------------------------------------------------------------

/** The volunteer takes an open or rescheduled request: it becomes their confirmed visit. */
export async function acceptRequest(db: Db, volunteer: Volunteer, id: number): Promise<Result> {
	// One visit per day per volunteer (F10). Checked first to give a clear message;
	// the database index one_visit_per_day_per_volunteer stays as the safety net.
	const [clash] = await db<{ starts_at: Date }[]>`
		SELECT other.starts_at
		FROM visit_requests target
		JOIN visit_requests other
		  ON other.volunteer_id = ${volunteer.id}
		 AND other.status = 'confirmed'
		 AND other.id <> target.id
		 AND (other.starts_at AT TIME ZONE 'Europe/Vienna')::date
		   = (target.starts_at AT TIME ZONE 'Europe/Vienna')::date
		WHERE target.id = ${id}
	`;
	if (clash) return sameDayError(clash.starts_at);

	try {
		// Only while the request is still open or rescheduled and in the future (any city).
		// If two volunteers press Accept at once, the second one changes no row.
		const updated = await db`
			UPDATE visit_requests
			SET volunteer_id = ${volunteer.id}, status = 'confirmed'
			WHERE id = ${id}
			  AND status IN ('open', 'rescheduled')
			  AND starts_at > now()
			RETURNING id
		`;
		if (updated.length === 0) {
			return { ok: false, message: 'This request is no longer open. Please choose another one.' };
		}
		return { ok: true };
	} catch (err) {
		// Two Accepts for the same day at the same moment: the index catches the second one.
		if (isUniqueViolation(err, 'one_visit_per_day_per_volunteer')) {
			const [target] = await db<{ starts_at: Date }[]>`
				SELECT starts_at FROM visit_requests WHERE id = ${id}
			`;
			if (target) return sameDayError(target.starts_at);
		}
		throw err;
	}
}

function sameDayError(day: Date): Result {
	return {
		ok: false,
		message: `You already have a visit on ${formatDay(day)}. You can take only one visit per day.`
	};
}

function isUniqueViolation(err: unknown, constraint: string): boolean {
	return (
		typeof err === 'object' &&
		err !== null &&
		'code' in err &&
		err.code === '23505' &&
		'constraint_name' in err &&
		err.constraint_name === constraint
	);
}

/**
 * The volunteer says no to an open or rescheduled request and why. The reason is kept in
 * visit_declines; the request keeps its status, so other volunteers can still take it, and it
 * is no longer suggested to this volunteer.
 */
export async function declineRequest(
	db: Db,
	volunteer: Volunteer,
	id: number,
	reason: string
): Promise<Result> {
	const text = reason.trim();
	if (!text) return { ok: false, message: 'Please write why you decline this visit.' };

	const inserted = await db`
		INSERT INTO visit_declines (visit_request_id, volunteer_id, reason)
		SELECT id, ${volunteer.id}, ${text}
		FROM visit_requests
		WHERE id = ${id} AND status IN ('open', 'rescheduled')
		RETURNING id
	`;
	if (inserted.length === 0) {
		return { ok: false, message: 'This request is no longer open.' };
	}
	return { ok: true };
}

export const impressions = ['positive', 'mixed', 'challenging'] as const;
export const durationResults = ['as_planned', 'shorter', 'longer'] as const;

export type ReportInput = {
	impression: string;
	durationResult: string;
	notes?: string | null;
};

/**
 * Saves the visit report (one per visit) and marks the visit completed, so it counts in
 * volunteer_stats: completed visits, and the hours once a report exists.
 */
export async function submitReport(
	db: Db,
	volunteer: Volunteer,
	id: number,
	input: ReportInput
): Promise<Result> {
	if (!(impressions as readonly string[]).includes(input.impression)) {
		return { ok: false, message: 'Please choose your impression of the visit.' };
	}
	if (!(durationResults as readonly string[]).includes(input.durationResult)) {
		return { ok: false, message: 'Please choose how long the visit was.' };
	}
	const notes = input.notes?.trim() || null;

	// One statement: find the visit, save the report (skipped if one exists), mark it completed.
	const [result] = await db<{ found: number; saved: number }[]>`
		WITH target AS (
			SELECT id FROM visit_requests
			WHERE id = ${id}
			  AND volunteer_id = ${volunteer.id}
			  AND status IN ('confirmed', 'completed')
			  AND starts_at <= now()
		), report AS (
			INSERT INTO visit_reports (visit_request_id, impression, duration_result, notes)
			SELECT id, ${input.impression}, ${input.durationResult}, ${notes} FROM target
			ON CONFLICT (visit_request_id) DO NOTHING
			RETURNING visit_request_id
		), completed AS (
			UPDATE visit_requests SET status = 'completed'
			WHERE id IN (SELECT visit_request_id FROM report)
			RETURNING id
		)
		SELECT (SELECT count(*) FROM target)::int AS found,
		       (SELECT count(*) FROM report)::int AS saved
	`;
	if (!result || result.found === 0) {
		return {
			ok: false,
			message: 'You can send a report only for your own visit, after it has started.'
		};
	}
	if (result.saved === 0) {
		return { ok: false, message: 'You have already sent a report for this visit.' };
	}
	return { ok: true };
}
