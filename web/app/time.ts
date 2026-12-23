// Times the way people say them.
import { useSyncExternalStore } from 'react';
import { count } from '../../shared/words.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const clock = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true });
const weekday = new Intl.DateTimeFormat('en-AU', { weekday: 'long' });
const thisYear = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long' });
const anyYear = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0);

/** '4:12 pm' */
export const timeOfDay = (iso: string): string => clock.format(Date.parse(iso)).replace(/[  ]/g, ' ').toLowerCase();

/** 'just now', '4 minutes ago', 'at 4:12 pm', 'yesterday at 4:12 pm', 'on Monday at 4:12 pm', 'on 3 May', 'on 3 May 2025'. */
export function ago(iso: string, now: number): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const gap = now - t;
  if (gap < 45_000) return 'just now'; // also covers a clock that runs a little ahead
  if (gap < 59 * MINUTE) return `${count(Math.max(1, Math.round(gap / MINUTE)), 'minute')} ago`;
  const days = Math.round((midnight(now) - midnight(t)) / DAY);
  if (days === 0) return `at ${timeOfDay(iso)}`;
  if (days === 1) return `yesterday at ${timeOfDay(iso)}`;
  if (days < 7) return `on ${weekday.format(t)} at ${timeOfDay(iso)}`;
  return `on ${(new Date(t).getFullYear() === new Date(now).getFullYear() ? thisYear : anyYear).format(t)}`;
}

/** 'Today', 'Yesterday', 'Monday 21 December', for headings over a list. */
export function dayName(iso: string, now: number): string {
  const t = Date.parse(iso);
  const days = Math.round((midnight(now) - midnight(t)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${weekday.format(t)} ${thisYear.format(t)}`;
  return (new Date(t).getFullYear() === new Date(now).getFullYear() ? thisYear : anyYear).format(t);
}

let now = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
const watchers = new Set<() => void>();
const subscribe = (w: () => void) => {
  watchers.add(w);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => { now = Date.now(); for (const x of watchers) x(); }, 30_000);
  }
  return () => {
    watchers.delete(w);
    if (!watchers.size) { clearInterval(timer); timer = undefined; }
  };
};
/** The time now, kept fresh so '4 minutes ago' stays true while a page is open. */
export const useNow = (): number => useSyncExternalStore(subscribe, () => now);
