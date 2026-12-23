// What has been done in the workshop, so it can be undone.
export type Steps<T> = { back: T[]; now: T; ahead: T[]; /** What the last step changed. */ last: string };

export const begin = <T>(now: T): Steps<T> => ({ back: [], now, ahead: [], last: '' });

const MOST = 200;
/** Takes a step. Steps in a row with the same `what`, such as typing in one box or one pull across the drawing, are undone together. */
export function step<T>(s: Steps<T>, now: T, what = ''): Steps<T> {
  if (now === s.now) return s;
  if (what && what === s.last && s.back.length) return { ...s, now, ahead: [] };
  return { back: [...s.back.slice(1 - MOST), s.now], now, ahead: [], last: what };
}
export const undo = <T>(s: Steps<T>): Steps<T> => (s.back.length ? { back: s.back.slice(0, -1), now: s.back.at(-1) as T, ahead: [s.now, ...s.ahead], last: '' } : s);
export const redo = <T>(s: Steps<T>): Steps<T> => (s.ahead.length ? { back: [...s.back, s.now], now: s.ahead[0], ahead: s.ahead.slice(1), last: '' } : s);
