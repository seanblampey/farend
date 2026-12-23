// How often Farend looks by itself, in words, and whether it has been keeping up.
import type { SiteLive } from '../../../../shared/schema.ts';
import { count } from '../../../../shared/words.ts';

const USUAL = [5, 10, 15, 30, 60, 120, 240, 720, 1440];

/** 'every 5 minutes', 'every hour', 'every 2 hours', 'once a day'. */
export function everyWords(minutes: number): string {
  if (minutes === 1440) return 'once a day';
  if (minutes === 60) return 'every hour';
  return `every ${minutes % 60 ? count(minutes, 'minute') : count(minutes / 60, 'hour')}`;
}

/** For words that start a line of their own: 'every hour' to 'Every hour'. */
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The choices to offer, with whatever is set now among them. */
export const everyChoices = (now: number): number[] => [...new Set([...USUAL, now])].sort((a, b) => a - b);

/** True when a look is well overdue: this computer was probably asleep, or off the network. */
export function hasFallenBehind({ watch, lastScan }: Pick<SiteLive, 'watch' | 'lastScan'>, now: number, isScanning: boolean): boolean {
  if (!watch.on || !lastScan || isScanning) return false;
  return now - Date.parse(lastScan.finishedAt) > (watch.every * 2 + 10) * 60_000;
}
