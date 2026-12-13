// Reads the filters from the URL (?week=…&show=…, ?q=…&skill=…&city=…&date=…) and works out
// the days they mean. A value that is missing or wrong (e.g. ?week=banana) becomes the default,
// so a changed URL never breaks the page.
//
// Days are "calendar days": a Date at 12:00 UTC (see calendarDate in format.ts), written as
// "2026-12-14" in URLs and SQL, and always counted in Vienna time.
import { addDays, calendarDate } from './format.js';

/** A range of whole days, both ends included, e.g. { from: '2026-12-14', to: '2026-12-20' }. */
export type DayRange = { from: string; to: string };

export const isoDay = (day: Date) => day.toISOString().slice(0, 10);

/** The Monday of the week a calendar day is in. */
export function mondayOf(day: Date): Date {
	const weekday = (day.getUTCDay() + 6) % 7; // Monday = 0 … Sunday = 6
	return addDays(day, -weekday);
}

/** The last day of the month a calendar day is in. */
function lastOfMonth(day: Date): Date {
	return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0, 12));
}

/** "2026-12-14" -> that calendar day, or null if it is not a real date. */
function parseDay(value: string | null): Date | null {
	if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
	const day = new Date(`${value}T12:00:00Z`);
	return Number.isNaN(day.getTime()) || isoDay(day) !== value ? null : day;
}

const oneOf = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
	(allowed as readonly string[]).includes(value ?? '') ? (value as T) : fallback;

// ---------------------------------------------------------------------------------------------
// My Visits: ?week=2026-12-14&show=week
// ---------------------------------------------------------------------------------------------

export const showOptions = ['week', 'next-week', 'month'] as const;
export type Show = (typeof showOptions)[number];

export type VisitFilters = {
	/** Monday of the week the calendar shows */
	weekStart: Date;
	show: Show;
};

export function parseVisitFilters(params: URLSearchParams, now = new Date()): VisitFilters {
	const day = parseDay(params.get('week')) ?? calendarDate(now);
	return { weekStart: mondayOf(day), show: oneOf(params.get('show'), showOptions, 'week') };
}

/**
 * The days the visit list shows. It counts from the week in the calendar, so the arrows and
 * "Show" work together: the shown week, the week after it, or the month of the shown week
 * (the month its Monday is in).
 */
export function visitListRange({ weekStart, show }: VisitFilters): DayRange {
	if (show === 'next-week') {
		return { from: isoDay(addDays(weekStart, 7)), to: isoDay(addDays(weekStart, 13)) };
	}
	if (show === 'month') {
		const first = new Date(Date.UTC(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), 1, 12));
		return { from: isoDay(first), to: isoDay(lastOfMonth(weekStart)) };
	}
	return { from: isoDay(weekStart), to: isoDay(addDays(weekStart, 6)) };
}

// ---------------------------------------------------------------------------------------------
// Task feed: ?q=walk&skill=patience&city=graz&date=next-week
// ---------------------------------------------------------------------------------------------

export const dateOptions = ['any', 'this-week', 'next-week', 'month'] as const;
export type DateFilter = (typeof dateOptions)[number];

export type TaskFilters = {
	/** Search text, already trimmed; '' = no search */
	q: string;
	/** A skill's value from the Skills select, or 'any' */
	skill: string;
	/** A city's value from the City select (its name in lower case) */
	city: string;
	date: DateFilter;
};

export function parseTaskFilters(
	params: URLSearchParams,
	allowed: { skills: string[]; cities: string[]; defaultCity: string }
): TaskFilters {
	return {
		q: (params.get('q') ?? '').trim().slice(0, 100),
		skill: oneOf(params.get('skill'), allowed.skills, 'any'),
		city: oneOf(params.get('city'), allowed.cities, allowed.defaultCity),
		date: oneOf(params.get('date'), dateOptions, 'any')
	};
}

/**
 * The days a Date filter means, counted from today: the rest of this week (to Sunday), next
 * week (Monday to Sunday), or the rest of this month. Null for "Any date".
 */
export function taskDateRange(date: DateFilter, now = new Date()): DayRange | null {
	const today = calendarDate(now);
	const monday = mondayOf(today);
	if (date === 'this-week') return { from: isoDay(today), to: isoDay(addDays(monday, 6)) };
	if (date === 'next-week') {
		return { from: isoDay(addDays(monday, 7)), to: isoDay(addDays(monday, 13)) };
	}
	if (date === 'month') return { from: isoDay(today), to: isoDay(lastOfMonth(today)) };
	return null;
}
