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

const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';

const ROWS = '(?:assets?|cables?|devices?|entry|entries|hosts?|items?|leads?|links?|records?|rows?|units?)';
const [COUNTED, ALL] = [`(?:${ROWS}|ports?)`, '(?:(?:sub|grand|overall)[ -]?)?totals?'];
/** The last row of many a sheet: 'Total', 'Total cables:', 'Grand total', or with its number beside it: 'Total: 12', 'Device count: 12'. */
const TOTAL = new RegExp(`^(?:${ALL}(?: ${COUNTED})?(?: used| count)?\\s*:?|(?:${[
  `${ALL}(?: number| count)?(?: of)?(?: ${COUNTED})?(?: (?:used|cost|value|price|power|load|length))?`, `(?:(?:${COUNTED}|grand) )?count`, `(?:number|no\\.?) of ${COUNTED}`,
].join('|')})[\\s:=(–—-]*[$€£]?\\d[\\d ,.]*(?:${COUNTED}|used|pcs|k?w|k?va|r?u|a|m|%)?\\)?)$`, 'i');
export const isTotal = (s: string): boolean => TOTAL.test(s);

/** What stands under a list when it is all there is in its row: '(12 rows)', 'Page 1 of 3', 'End of report', 'Printed on 24/12/2026'. But not 'Printed label scanner'. */
const FOOT = new RegExp(`^\\W*(?:${[
  `\\d[\\d ,.]*${ROWS}(?: (?:in total|total|affected|exported|found|listed|returned|selected))?\\W*`, 'page \\d+(?: ?(?:of|/) ?\\d+)?\\W*', 'end of (?:data|export|file|inventory|list|page|report|sheet|table)\\W*',
  `(?:last )?(?:changed|created|exported|generated|modified|printed|produced|saved|updated)(?: (?:at|by|from|on|with) .+|\\s*:.+| \\d{1,4}(?:[-/.:]\\d| ?${MONTH}).*)`, 'showing \\d.+',
].join('|')})$`, 'i');
export const isFoot = (s: string): boolean => FOOT.test(s);

/** What Excel makes of a port called 1/2, 1-2 or 1/48. */
const DATE = new RegExp(`^\\d{1,2}[- ]${MONTH}(?:[a-z]*[- ]\\d{2,4})?$|^${MONTH}-\\d{2}$`);
export const isMadeDate = (s: string): boolean => DATE.test(s);
