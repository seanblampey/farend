// What people put in a cell when there is nothing to say, when nobody knows, or when a row isn't a cable or a device at all.

/** Nothing there. */
const NOTHING = /^(?:[-‐‑–—_.]+|#?n\.?\/?a\.?|none|nil|null|nothing|\(?(?:blank|empty)\)?)$/i;
export const isNothing = (s: string): boolean => NOTHING.test(s);

/** Something is there, but nobody knows what. */
const UNSURE = /^(?:\?+|unknown|unsure|not (?:sure|known)|tb[acd]|to be (?:advised|checked|confirmed|decided|determined)|to confirm)\??(?=$|, port )/i;
export const isUnsure = (s: string): boolean => UNSURE.test(s);

/** A port with nothing plugged in, and maybe why: 'Spare', 'Reserved for CCTV', 'Free (was printer)'. But not 'Spare laptop'. */
const EMPTY = new RegExp(`^(?:${[
  'spare|empty|unused|free|vacant|available|reserved|disabled|blank|down|off|shut ?down|un(?:connected|patched|plugged|allocated|assigned)|disconnected',
  '(?:not|no longer) (?:in use|used|connected|patched|plugged in|allocated|assigned)', 'no(?:thing)? (?:cable|device|connection|link|connected|plugged in)',
].join('|')})(?: for .+|\\s*[-–—(,:;].*)?$`, 'i');
export const isEmptyPort = (s: string): boolean => isNothing(s) || EMPTY.test(s);

/** The last row of many a sheet: 'Total', 'Total cables:', 'Grand total'. */
const TOTAL = /^(?:(?:sub|grand)[ -]?)?totals?(?: (?:cables|ports|devices|items|leads|rows|used|count))?\s*:?$/i;
export const isTotal = (s: string): boolean => TOTAL.test(s);

const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';
/** What Excel makes of a port called 1/2, 1-2 or 1/48. */
const DATE = new RegExp(`^\\d{1,2}[- ]${MONTH}(?:[a-z]*[- ]\\d{2,4})?$|^${MONTH}-\\d{2}$`);
export const isMadeDate = (s: string): boolean => DATE.test(s);
