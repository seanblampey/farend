// When someone last opened Farend: short enough for a column in a table, or a whole phrase where there is no column to name it.
import { capital } from '../../../shared/words.ts';
import { ago } from '../../app/time.ts';

/** 'Today at 4:12 pm', 'Monday at 4:12 pm', '3 May', or 'Not yet' for someone who has never signed in. */
export function lastHere(at: string | null, now: number): string {
  const words = at ? ago(at, now) : '';
  if (!words) return 'Not yet';
  const short = words.startsWith('at ') ? `today ${words}` : words.replace(/^on /, '');
  return capital(short);
}

/** 'Last here yesterday at 3:48 pm'. Numbers stay on the same line as what follows them. */
export function lastHereInFull(at: string | null, now: number): string {
  const words = at ? ago(at, now) : '';
  return words ? `Last here ${words}`.replace(/(\d) /g, '$1\u00a0') : 'Hasn’t signed in yet';
}
