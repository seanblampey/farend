// Times the way people say them, in the time zone of whoever is reading.
const DAY = 24 * 60 * 60 * 1000;
const WEEKDAY = new Intl.DateTimeFormat('en-AU', { weekday: 'long' });
const DATE = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long' });
const DATE_AND_YEAR = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

/** '2:14 pm' */
function clock(t: number): string {
  const d = new Date(t);
  return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'am' : 'pm'}`;
}
const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0);
/** How many midnights ago it was. Rounded, because the days the clocks change are not 24 hours long. */
export const daysAgo = (iso: string, now: string): number => Math.round((midnight(Date.parse(now)) - midnight(Date.parse(iso))) / DAY);

/** '2:14 pm', 'yesterday', 'Monday', '3 December' or '3 December 2025': whatever reads best after 'since'. '' when it is not a time. */
export function timeOrDay(iso: string, now: string): string {
  const t = Date.parse(iso);
  const days = daysAgo(iso, now);
  if (Number.isNaN(days)) return '';
  if (days <= 0) return clock(t);
  if (days === 1) return 'yesterday';
  if (days < 7) return WEEKDAY.format(t);
  return (new Date(t).getFullYear() === new Date(now).getFullYear() ? DATE : DATE_AND_YEAR).format(t);
}

/** 'at 2:14 pm', 'yesterday', 'on Monday' or 'on 3 December': whatever reads best after something that happened. */
export function whenItWas(iso: string, now: string): string {
  const words = timeOrDay(iso, now);
  return words === '' || words === 'yesterday' ? words : `${daysAgo(iso, now) > 0 ? 'on' : 'at'} ${words}`;
}

/** 'Wednesday 23 December at 12:14 pm', for text that can be read on any day. '' when it is not a time. */
export function moment(iso: string): string {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : `${WEEKDAY.format(t)} ${DATE.format(t)} at ${clock(t)}`;
}
