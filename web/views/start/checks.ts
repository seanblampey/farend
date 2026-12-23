// Checks made before anything is sent, so people hear about a slip straight away and in plain words.
import { Email } from '../../../shared/schema.ts';

/** The shortest and longest passwords the server takes. */
export const LEAST = 10;
export const MOST = 200;

export const nameProblem = (name: string): string | null => {
  const n = name.trim().length;
  return n === 0 ? 'Type a name' : n > 120 ? 'That name is too long. Use 120 letters or fewer.' : null;
};

export function emailProblem(email: string): string | null {
  if (!email.trim()) return 'Type an email address';
  return Email.safeParse(email).success ? null : 'That isn’t a whole email address. It should look like kim@example.com';
}

/** Length is all that counts. Rules about capitals and symbols only make passwords harder to remember. */
export function passwordProblem(password: string): string | null {
  const n = password.length;
  if (n === 0) return 'Type a password';
  if (n < LEAST) return `Use at least ${LEAST} characters. This has ${n}.`;
  return n > MOST ? `Use ${MOST} characters or fewer. This has ${n}.` : null;
}

/** What to say beside a new password as it is typed. */
export function lengthWords(password: string): { enough: boolean; words: string } {
  const n = password.length;
  if (n === 0) return { enough: false, words: `${LEAST} characters or more. A few words work well.` };
  if (n < LEAST) return { enough: false, words: `${LEAST - n} more to go` };
  return n > MOST ? { enough: false, words: `Too long by ${n - MOST}` } : { enough: true, words: n < 16 ? 'Long enough' : 'Good and long' };
}

/** Only ever somewhere inside Farend, matching what the app does once someone is in. */
export const isInside = (path: string | null): path is string => /^\/(?!\/|\\)/.test(path ?? '');

const RESET = 'node dist/farend.mjs --reset-password';
/** What an admin who is locked out runs. An address goes in only when it is safe to paste into a terminal. */
export const resetCommand = (email: string): string => {
  const typed = email.trim().toLowerCase();
  return `${RESET} ${/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z0-9-]+$/.test(typed) && !typed.startsWith('-') ? typed : 'you@example.com'}`;
};
