// Turns database values into the text the pages show, e.g. "Tue 1 Dec · 14:00 · 1 hour".
// Times are always shown in Vienna time, wherever the server runs.

const TIME_ZONE = 'Europe/Vienna';

const viennaFormat = (options: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, ...options });

const dayFormat = viennaFormat({ weekday: 'short', day: 'numeric', month: 'short' }); // Tue 1 Dec
const timeFormat = viennaFormat({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); // 14:00
const dateFormat = viennaFormat({ day: 'numeric', month: 'short', year: 'numeric' }); // 12 Oct 2026
const monthFormat = viennaFormat({ month: 'long', year: 'numeric' }); // March 2026
const isoDayFormat = new Intl.DateTimeFormat('en-CA', {
	timeZone: TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
}); // 2026-12-01
const calendarDayFormat = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'UTC',
	day: 'numeric',
	month: 'short'
}); // 1 Dec
const calendarMonthFormat = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'UTC',
	month: 'long',
	year: 'numeric'
}); // December 2026

export const formatDay = (date: Date) => dayFormat.format(date);
export const formatDate = (date: Date) => dateFormat.format(date);
export const formatMonth = (date: Date) => monthFormat.format(date);

/** 45 -> "45 min", 60 -> "1 hour", 90 -> "1 hour 30 min", 120 -> "2 hours" */
export function formatDuration(minutes: number): string {
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	const hourText = hours === 1 ? '1 hour' : `${hours} hours`;
	if (hours === 0) return `${rest} min`;
	return rest === 0 ? hourText : `${hourText} ${rest} min`;
}

/** "Tue 1 Dec · 14:00 · 1 hour" (task cards) */
export function formatCardWhen(start: Date, minutes: number): string {
	return `${formatDay(start)} · ${timeFormat.format(start)} · ${formatDuration(minutes)}`;
}

/** "Tue 1 Dec, 14:00–15:00" */
export function formatTimeRange(start: Date, minutes: number): string {
	const end = new Date(start.getTime() + minutes * 60_000);
	return `${formatDay(start)}, ${timeFormat.format(start)}–${timeFormat.format(end)}`;
}

/**
 * The Vienna calendar day of a moment, as a Date at 12:00 UTC.
 * Components read it with getDate() in the browser's time zone; noon keeps the same day
 * everywhere in Europe, while midnight could turn into the day before.
 */
export function calendarDate(moment: Date): Date {
	return new Date(`${isoDayFormat.format(moment)}T12:00:00Z`);
}

export function addDays(day: Date, days: number): Date {
	return new Date(day.getTime() + days * 86_400_000);
}

/** "1 Dec", for a day made by calendarDate() */
export const formatCalendarDay = (day: Date) => calendarDayFormat.format(day);

/** "December 2026", for a day made by calendarDate() */
export const formatCalendarMonth = (day: Date) => calendarMonthFormat.format(day);

/** "Maria Schwarz" -> "Maria" */
export const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] ?? fullName;

/** "Jonas Bauer" -> "JB" */
export function initials(fullName: string): string {
	return fullName
		.trim()
		.split(/\s+/)
		.map((part) => part[0]?.toUpperCase() ?? '')
		.join('')
		.slice(0, 2);
}
