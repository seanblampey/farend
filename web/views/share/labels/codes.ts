// Short names for equipment, the way people write them on a label: 'Core switch' is CORE, 'Patch panel A' is PP-A.
import { once } from '../../../../shared/live/remember.ts';
import type { DeviceKind, Site } from '../../../../shared/schema.ts';

/** The words in a name that only say what kind it is, a short way to say it that everybody knows, and one for when there is no room otherwise. */
type Kind = { says: string; short?: string; tight?: string };
const KIND: Partial<Record<DeviceKind, Kind>> = {
  switch: { says: '(?:(?:POE|NETWORK|ETHERNET) )?SWITCH|SW', short: 'SW' }, 'patch-panel': { says: '(?:PATCH )?PANEL|PP', short: 'PP' },
  'access-point': { says: '(?:(?:WI-?FI|WIRELESS) )?ACCESS POINT|AP', short: 'AP' }, camera: { says: 'CAMERA|CAM', short: 'CAM' }, computer: { says: '(?:DESKTOP )?COMPUTER|WORKSTATION|PC', short: 'PC' }, controller: { says: 'CONTROLLER', short: 'CTRL' },
  firewall: { says: 'FIREWALL|FW', tight: 'FW' }, ups: { says: 'BATTERY BACKUP|UPS', tight: 'UPS' }, pdu: { says: 'POWER STRIP|PDU', tight: 'STRIP' }, storage: { says: 'STORAGE|NAS', tight: 'NAS' }, door: { says: 'DOOR READER|READER', tight: 'READER' },
  router: { says: 'ROUTER' }, server: { says: 'SERVER' }, recorder: { says: 'RECORDER|NVR|DVR' }, phone: { says: 'PHONE' }, printer: { says: 'PRINTER' }, laptop: { says: 'LAPTOP' }, tv: { says: 'TV|SCREEN' }, speaker: { says: 'SPEAKER' }, till: { says: 'TILL' }, sensor: { says: 'SENSOR' },
};
const SHORT_ENOUGH = 9;
const MOST = 16;

/** What a site has more of than switches. 'Camera switch' can't be CAMERA. */
const THINGS = 'ROUTER|FIREWALL|SERVER|STORAGE|NAS|RECORDER|UPS|CAMERA|CAM|CCTV|PHONE|PRINTER|COMPUTER|PC|LAPTOP|TV|SCREEN|SPEAKER|TILL|POS|CONTROLLER|SENSOR|DOOR|AP|WI-?FI|MODEM|INTERNET|PORT';
const NAMES_A_THING = new RegExp(`(?:^|[ -])(?:${THINGS})S?(?: \\d+)?$`);
/** What people number, so 'DESK 5' would be a desk. */
const COUNTED = new RegExp(`(?:[\\d)]|(?:^|[ -])(?:${THINGS}|SW|SWITCH|PP|PANEL|DESK|RACK|ROOM|LEVEL|FLOOR|TABLE|BAY|DOCK|GATE|LANE|LINE|UNIT|ZONE)S?)$`);
/** Whether a number after this name would read as one of several, and not as a port: everyone reads CORE 17 as a port, but TILL 2 is a till. */
export const readsAsCount = (name: string): boolean => COUNTED.test(name);

const ADDRESS = /^\d{1,3}(?:\.\d{1,3}){3}$/;
/** Belongs to the word before it, as in 'Camera 2' and 'Panel A'. */
const NUMBER = /^(?:\d{1,4}(?:[./]\d{1,3})*[A-Z]?|[A-Z])$/;
/** Of no use on a label that is short of room. */
const SMALL = /^(?:AT|IN|ON|THE|OF|AND|BY|FOR|TO|NEAR|NEXT|BESIDE|BEHIND|ABOVE|BELOW|UNDER|WITH|FROM|&)$/;
/** What is said on the side: in brackets, after a comma or a dash, or where to find it. */
const ASIDE = /[([{,;]|: | [-–—|] | (?:IN|AT|ON|BY|FOR|NEAR|BESIDE|BEHIND|ABOVE|BELOW|UNDER|NEXT TO) (?=THE )/;

/** In capitals, without the marks that say nothing. */
const tidy = (s: string): string => s
  .replace(/['’`]S(?= |$)/g, '').replace(/['’`"“”]/g, '').replace(/[()[\]{},;]|[:.](?= |$)/g, ' ').replace(/#(?=\d)/g, '')
  .split(' ').filter((w) => !/^[-–—|/:.]*$/.test(w)).join(' ');
const capitals = (name: string): string => name.toUpperCase().replace(/\s+/g, ' ').trim()
  .replace(/^([\w-]+)(?:\.[\w-]+)*\.(?:LOCAL|LAN|HOME|INTERNAL|[\w-]+\.[A-Z]{2,})$/, '$1') // a computer's whole name on the network, where only the first part is its own
  .replace(/(?:[0-9A-F]{2}:){3}((?:[0-9A-F]{2}:){2}[0-9A-F]{2})$/, '$1') // the first half of a hardware address is its maker's
  .replace(/ AT (?=[\d.]+$)/, ' ');

/** A word along with the number that belongs to it. `key` words tell it apart from others. */
type Word = { text: string; key: boolean; kind?: boolean };
function wordsOf(text: string): Word[] {
  const words: Word[] = [];
  let first = ''; // a number at the very start belongs to the word after it
  for (const w of text.split(' ').filter(Boolean)) {
    const number = NUMBER.test(w) && !ADDRESS.test(w);
    if (number && !words.length) first += `${w} `;
    else if (number) words[words.length - 1] = { text: `${words[words.length - 1].text} ${w}`, key: true };
    else { words.push({ text: first + w, key: first !== '' || /\d/.test(w) }); first = ''; }
  }
  return first ? [{ text: first.trim(), key: true }] : words;
}

/** The words of a name, with the ones that say what kind it is put another way. */
function rewrite(name: string, says: string | undefined, short?: string): Word[] {
  const at = says ? [...name.matchAll(new RegExp(`(?<![^ ])(?:${says})(?![^ ])`, 'g'))].at(-1) : undefined;
  if (!at) return wordsOf(name);
  const after = name.slice(at.index + at[0].length).trim().split(' ');
  const number = NUMBER.test(after[0]) && !ADDRESS.test(after[0]) ? after.shift()! : '';
  const text = short ?? at[0];
  return [...wordsOf(name.slice(0, at.index)), { text: number ? `${text}${text === 'PP' ? '-' : ' '}${number}` : text, key: true, kind: true }, ...wordsOf(after.join(' '))];
}

/** A panel with a name in place of a number goes by it: PP-UPSTAIRS. */
function write(words: Word[]): string {
  const at = words.findIndex((w) => w.kind && w.text === 'PP');
  const say = (l: Word[]): string => l.map((w) => w.text).join(' ');
  if (at < 0 || words.length === 1) return say(words);
  const [before, after] = [words.slice(0, at), words.slice(at + 1)];
  return after.length ? say([...before, { text: `PP-${say(after)}`, key: true }]) : `PP-${say(before)}`;
}

/** As much of a long name as there is room for. `thing` says what it is when no other word does, and `also` is a word to keep that would otherwise be left out. */
function squeeze(all: Word[], thing: Word, also?: Word): string {
  const words = all.filter((w) => !SMALL.test(w.text));
  const keys = words.some((w) => w.key) ? words.filter((w) => w.key) : [thing];
  let kept = words.filter((w) => w === also || keys.includes(w));
  const fits = (l: Word[]): boolean => write(l).length <= MOST;
  while (kept.length > 1 && !fits(kept)) { const out = kept.find((w) => !w.kind && w !== also) ?? kept[0]; kept = kept.filter((w) => w !== out); }
  const alone = kept.length === 1;
  const add = (from: Word[]): void => { for (const w of from) { if (kept.includes(w)) continue; const more = words.filter((x) => x === w || kept.includes(x)); if (!fits(more)) return; kept = more; } };
  add(words);
  if (alone && kept.length === 1) add(words.slice(0, words.indexOf(kept[0])).reverse()); // 'Packaging line label printer' is at least a LABEL PRINTER
  return write(kept);
}

/** Ways to write one name, the best one first. Some are too long. */
function* waysToWrite(name: string, kind: DeviceKind): Generator<string> {
  const { says, short, tight } = KIND[kind] ?? {};
  const raw = capitals(name);
  const whole = tidy(raw);
  const main = tidy(raw.split(ASIDE)[0]);
  const mains = rewrite(main, says, '');
  const enough = main !== whole && (mains.some((w) => w.kind) ? write(mains).trim() !== '' : /[ \d]/.test(main));
  for (const text of enough ? [main, whole] : [whole]) {
    const words = rewrite(text, says, short);
    const own = words.findIndex((w) => w.kind);
    const onlyKind = words.length === 1 && own === 0; // 'Camera' or 'Camera 100'
    const panel = kind === 'patch-panel' && own >= 0;
    if (text.length <= SHORT_ENOUGH + Number(onlyKind) && !panel) yield text;
    // People say 'core, port 17'. Out in the building it helps to know whether it's the camera or the access point.
    const rest = write(words.slice(0, -1));
    if (own > 0 && own === words.length - 1 && words[own].text === 'SW' && /\p{L}/u.test(rest) && !NAMES_A_THING.test(rest)) yield rest;
    if (!onlyKind || panel || /\d/.test(words[0].text)) yield write(words);
    yield text;
    if (tight) yield write(rewrite(text, says, tight));
    // A long name joined up with dashes comes apart when there is no other way.
    const loose = rewrite(text.includes(' ') ? text : text.replace(/[-_.]+/g, ' ').trim(), says, short ?? tight);
    const thing = loose[(main && text !== main ? mains.length : loose.length) - 1];
    if (thing) yield squeeze(loose, thing);
    if (thing && text === whole) for (const also of loose.toReversed()) if (!also.key && !SMALL.test(also.text)) yield squeeze(loose, thing, also);
  }
  if (says && whole && !mains.some((w) => w.kind)) yield `${whole} ${short ?? tight ?? says.split('|')[0]}`;
  yield cut(whole, MOST) || 'DEVICE';
}

/** The start of it, without half a letter or a scrap of a word at the end. */
function cut(text: string, most: number): string {
  if (text.length <= most) return text;
  let kept = '';
  for (const letter of text) { if (kept.length + letter.length > most) break; kept += letter; }
  return kept.replace(/ \S{0,2}$/, '').trim();
}

/** One short name for each device, never the same one twice. Earlier devices choose first, so adding equipment doesn't change labels that are already stuck on. */
export const shortNames = once((site: Site): Map<string, string> => {
  const taken = new Set<string>();
  const names = new Map<string, string>();
  const counted = new Map<string, number>();
  for (const d of site.devices) {
    let best = '';
    let pick = '';
    for (const way of waysToWrite(d.name, d.kind)) {
      if (!way || way.length > MOST) continue;
      best ||= way;
      if (!taken.has(way)) { pick = way; break; }
    }
    for (let n = (counted.get(best) ?? 1) + 1; !pick; n++) {
      counted.set(best, n);
      const numbered = `${cut(best, MOST - ` (${n})`.length)} (${n})`;
      if (!taken.has(numbered)) pick = numbered;
    }
    taken.add(pick);
    names.set(d.id, pick);
  }
  return names;
});
