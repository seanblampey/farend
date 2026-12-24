// What Excel does to a .csv file that is only opened and saved again: '0012' becomes 12, and '1-2' becomes a date.
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthOf = (s: string): number => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;

function sameNumber(was: string, now: string): boolean {
  if (!NUMBER.test(was) || !NUMBER.test(now) || was.length > 300) return false;
  const [a, b] = [Number(was), Number(now)];
  if (!Number.isFinite(a) || /^[+-]?0\d/.test(now)) return false; // nobody gets noughts in front unless they type them
  const [, decimals] = /^[+-]?\d(?:\.(\d+))?e/i.exec(now) ?? [];
  if (/e/i.test(now)) return Number(a.toExponential(Math.min(20, decimals?.length ?? 0))) === b;
  // It keeps 15 digits, so a long serial number ends in noughts.
  const long = /^0*(\d{15})(\d+)$/.exec(was);
  return now === `${a}` || (!!long && now === long[1] + '0'.repeat(long[2].length));
}

/** The numbers in a date, whichever way round it is written. */
function dateOf(s: string): number[] | null {
  const [, d, month, y] = /^(\d{1,2})[- /](\p{L}{3,9})(?:[- /](\d{2,4}))?$/u.exec(s) ?? [];
  if (month && monthOf(month)) return [Number(d), monthOf(month), ...(y ? [Number(y), Number(y) % 100] : [])];
  const [, name, year] = /^(\p{L}{3})-(\d{2})$/u.exec(s) ?? [];
  if (name && monthOf(name)) return [monthOf(name), Number(year)];
  const digits = /^(\d{1,4})[-/](\d{1,2})[-/](\d{1,4})$/.exec(s);
  return digits && [...digits.slice(1).map(Number), ...digits.slice(1).map((x) => Number(x) % 100)];
}
function madeDate(was: string, now: string): boolean {
  const date = dateOf(now);
  const parts = /^(\d{1,4}|\p{L}{3,9})[-/ ]?(\d{1,4}|\p{L}{3,9})(?:[-/ ](\d{1,4}))?$/u.exec(was)?.slice(1).filter(Boolean).map((x) => (/^\d/.test(x) ? Number(x) : monthOf(x) || NaN));
  // A date that somebody wrote is only the same date when it is the same words.
  return !!date && !!parts && parts.every((n) => date.includes(n)) && (dateOf(was)?.join() !== date.join() || was.toLowerCase() === now.toLowerCase());
}

/** Whether a cell only differs from the record because of that, and nobody meant anything by it. */
export const isMangled = (was: string, now: string): boolean => was !== now && !!was && (sameNumber(was, now) || madeDate(was, now) || (/^(true|false)$/i.test(was) && now === was.toUpperCase()));
