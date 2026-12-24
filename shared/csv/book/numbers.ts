// Numbers and dates the way people see them in their spreadsheet, which isn't how a workbook keeps them.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 86_400_000;

/** '7' for 7.0, '0.3' for 0.30000000000000004, and every digit of a long whole number. A spreadsheet keeps 15 digits. */
export function plainNumber(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (Number.isSafeInteger(n)) return `${n}`;
  const short = Number(n.toPrecision(15));
  if (!`${short}`.includes('e') && !(Number.isInteger(short) && !Number.isSafeInteger(short))) return `${short}`;
  // Too big or too small for how a computer likes to write it, so the noughts are put in by hand.
  const [digits, power] = Math.abs(short).toExponential().split('e').map((x, i) => (i ? x : x.replace('.', '')));
  const places = Number(power);
  if (Math.abs(places) > 40) return `${short}`;
  return `${short < 0 ? '-' : ''}${places < 0 ? `0.${'0'.repeat(-places - 1)}${digits}` : digits.padEnd(places + 1, '0')}`;
}

export type Look = {
  /** What a number shown this way really is. */
  is: 'number' | 'date' | 'time' | 'date-time' | 'day-month' | 'month-year';
  /** The part of the format that numbers go by, or ''. */
  code: string;
};
/** What a format has in it once quoted words, colours and conditions are taken out. */
const bare = (code: string): string => code.replace(/"[^"]*"|\\.|[_*]./g, '').replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '');

export function lookOf(code: string): Look {
  // Up to the first ';' that isn't in quotes. What comes after is for negative numbers, nought and words.
  const [first] = /^(?:"[^"]*"|\\.|[^";])*/.exec(code.slice(0, 300)) ?? [''];
  const letters = bare(first).replace(/general/gi, '').toLowerCase();
  const isClock = /[hs]|am\/pm|a\/p/.test(letters);
  const [day, month, year] = [/d/.test(letters), isClock ? /mmm|[dy]/.test(letters) && /m/.test(letters) : /m/.test(letters), /y|e(?![+-])/.test(letters)];
  if (!isClock && !day && !month && !year) return { is: 'number', code: first };
  if (isClock) return { is: day || month || year ? 'date-time' : 'time', code: '' };
  return { is: day && month && !year && /mmm/.test(letters) ? 'day-month' : month && year && !day && /mmm/.test(letters) ? 'month-year' : 'date', code: '' };
}
/** The formats that every workbook has without saying so. */
export function builtIn(id: number): Look {
  if (id === 16) return { is: 'day-month', code: '' };
  if (id === 17) return { is: 'month-year', code: '' };
  if (id === 22) return { is: 'date-time', code: '' };
  if ((id >= 18 && id <= 21) || (id >= 45 && id <= 47)) return { is: 'time', code: '' };
  if (id === 14 || id === 15 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return { is: 'date', code: '' };
  return { is: 'number', code: { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%' }[id] ?? '' };
}

const two = (n: number): string => `${n}`.padStart(2, '0');
const clock = (d: Date): string => `${d.getUTCHours()}:${two(d.getUTCMinutes())}${d.getUTCSeconds() ? `:${two(d.getUTCSeconds())}` : ''}`;
export function dateWords(d: Date, is: Look['is']): string {
  const [day, month, year] = [d.getUTCDate(), MONTHS[d.getUTCMonth()], d.getUTCFullYear()];
  // Just as Excel shows a port called 1/2 or 1/48 that it took for a date, so that it can be told what happened.
  if (is === 'day-month') return `${day}-${month}`;
  if (is === 'month-year') return `${month}-${two(year % 100)}`;
  return is === 'date-time' && clock(d) !== '0:00' ? `${day} ${month} ${year} ${clock(d)}` : `${day} ${month} ${year}`;
}
/** Days since the start of 1900, or of 1904 in workbooks from old Macs. */
function fromSerial(n: number, is: Look['is'], from1904: boolean): string {
  if (n < 0 || n >= 2_958_466) return plainNumber(n);
  if (is === 'time') return clock(new Date(Math.round((n % 1) * 86_400) * 1000));
  // Excel thinks that 1900 had a 29th of February.
  const start = from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, n < 60 ? 31 : 30);
  return dateWords(new Date(start + Math.floor(n) * DAY + Math.round((n % 1) * 86_400) * 1000), is);
}

/** A number in the shape its format gives it: '00012', 'SW-012' or '2.50'. Commas between thousands are left out. */
function shaped(n: number, code: string): string {
  if (!/[0#?]/.test(bare(code)) || /[/@]|e[+-]|general|\[[<>=]/i.test(bare(code)) || /\[[<>=]/.test(code)) return plainNumber(n);
  const parts = [...code.replace(/\[[^\]]*\]/g, '').matchAll(/"([^"]*)"|\\(.)|[_*].|([0#?.,%])|(.)/g)].map(([, quoted, escaped, mark, other]) => ({ mark: mark ?? '', words: quoted ?? escaped ?? other ?? '' }));
  const dot = parts.findIndex((p) => p.mark === '.');
  const [before, after] = dot < 0 ? [parts, []] : [parts.slice(0, dot), parts.slice(dot + 1)];
  const isDigit = (p: { mark: string }): boolean => /[0#?]/.test(p.mark) && p.mark !== '';
  const places = after.filter(isDigit);
  const value = Math.abs(n) * (parts.some((p) => p.mark === '%') ? 100 : 1);
  if (value >= 1e21) return plainNumber(n);
  const [whole, decimals = ''] = Number(value.toPrecision(15)).toFixed(Math.min(20, places.length)).split('.');
  const least = places.filter((p) => p.mark === '0').length;
  // Digits go in from the right, and whatever is left over goes in front of the first one.
  const digits = whole === '0' ? [] : [...whole];
  let text = '';
  const first = before.findIndex(isDigit);
  for (let i = before.length - 1; i >= 0; i--) {
    const p = before[i];
    if (!isDigit(p)) text = (p.mark === '%' ? '%' : p.words) + text;
    else text = (i === first ? digits.splice(0).join('') || (p.mark === '0' ? '0' : '') : digits.pop() ?? (p.mark === '0' ? '0' : '')) + text;
  }
  const kept = decimals.slice(0, least) + decimals.slice(least).replace(/0+$/, '');
  const tail = after.filter((p) => !isDigit(p)).map((p) => (p.mark === '%' ? '%' : p.words)).join('');
  const sign = n < 0 && /[1-9]/.test(text + kept) ? '-' : '';
  return `${sign}${text || (kept ? '0' : '')}${kept ? `.${kept}` : ''}${tail}`.trim() || '0';
}

/** What people see in a cell that holds a number. */
export const seen = (n: number, look: Look, from1904: boolean): string => (look.is === 'number' ? shaped(n, look.code) : fromSerial(n, look.is, from1904));
