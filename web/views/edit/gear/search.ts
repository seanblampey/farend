// Searches the catalogue: by model, maker, kind, size or what people call things, and forgives a slip of the finger.
import { printedLabel } from '../../../../shared/faceplate.ts';
import { findModel } from '../../../../shared/library/index.ts';
import type { DeviceKind, PortGroup, Template } from '../../../../shared/schema.ts';
import { DEVICE_KINDS, speedText } from '../../../../shared/words.ts';
import { aboutWords, networkGroups, type Piece } from './catalogue.ts';

/** Other names for a kind of thing. Typing one of them asks for that kind, whatever else has it in its name. */
const CALLED: Partial<Record<DeviceKind, string[]>> = {
  'access-point': ['ap', 'wap', 'wifi'], ups: ['ups'], pdu: ['pdu', 'powerboard'], storage: ['nas', 'san'], recorder: ['nvr', 'dvr'], modem: ['modem', 'ntd', 'ont'],
  camera: ['ip camera', 'ip cam'], phone: ['phone', 'ip phone', 'voip phone', 'handset'], computer: ['pc', 'desktop pc', 'workstation'], tv: ['television', 'display', 'screen'], till: ['pos', 'register', 'eftpos'],
  door: ['intercom'], 'cable-manager': ['cable management', 'cable manager'], firewall: ['utm'], 'patch-panel': ['patch'], shelf: ['tray'], blank: ['filler'], mobile: ['tablet', 'ipad'], controller: ['plc'],
};
/** Words that have something to do with it. */
const ALSO: Partial<Record<DeviceKind, string>> = {
  'access-point': 'wireless', ups: 'uninterruptible', pdu: 'rail', storage: 'disk', recorder: 'cctv', modem: 'nbn isp nte fibre fiber', camera: 'cctv security dome bullet turret', phone: 'voip', computer: 'desktop',
  door: 'access control doorbell', 'patch-panel': 'keystone', tv: 'signage', 'cable-manager': 'organiser organizer', firewall: 'gateway security', router: 'gateway', server: 'host vm', iot: 'smart',
};
const MAKER_ALSO: Record<string, string> = { APC: 'schneider', Ubiquiti: 'unifi ubnt', 'HPE Aruba': 'hp procurve', HPE: 'hp hewlett packard', 'TP-Link': 'omada', Synology: 'diskstation rackstation', MikroTik: 'routerboard' };
const makerAlso = (t: Template): string => (t.maker === 'Cisco' && /^C\d/.test(t.model) ? 'catalyst' : MAKER_ALSO[t.maker] ?? '');
const words = (s: string): string[] => s.toLowerCase().split(/[^\p{L}\p{N}.+]+/u).filter(Boolean);
/** '24-port' is one word, or its 24 would be found in models it has nothing to do with. A battery backup is known by its size, which its model has without the unit: 1500VA. */
const wordsAsked = (typed: string): string[] => words(typed.replace(/(\d+)[\s-]*ports?\b/gi, ' $1port ')).map((w) => w.replace(/^(\d{3,5})va$/, '$1'));
/** Spelled the same whether someone types 'USW-24-PoE' or 'usw 24 poe'. A U6+ is not a U6. */
const squash = (s: string): string => s.toLowerCase().replace(/\+/g, 'plus').replace(/[^\p{L}\p{N}]/gu, '');

/** How many ports there are to use. 20 and the slot 20F beside it are one port with two ways in. */
const portCount = (groups: PortGroup[]): number => new Set(groups.flatMap((g) => Array.from({ length: g.count }, (_, i) => printedLabel(g, i).replace(/^(\d+)F$/, '$1')))).size;

type Entry = { model: string[]; squashed: string; kind: string[]; other: string[]; /** Words worth matching even when they are spelled wrong. */ names: string[] };
const entries = new WeakMap<Template, Entry>();
function entryOf(t: Template): Entry {
  const hit = entries.get(t);
  if (hit) return hit;
  // People say 24-port whether or not they count the slots beside them.
  const network = networkGroups(t);
  const sizes = [...new Set([network, network.filter((g) => g.kind === 'rj45')].map(portCount))];
  const speeds = [...new Set(t.groups.map((g) => speedText(g.speed)).filter(Boolean))].flatMap((x) => [x.replace(' ', ''), x.split(' ')[0]]);
  const called = [DEVICE_KINDS[t.kind].one, DEVICE_KINDS[t.kind].many, ...(CALLED[t.kind] ?? [])];
  const entry = {
    model: words(t.model), squashed: squash(t.model), kind: called.map(squash),
    other: words([
      t.maker, squash(t.maker), makerAlso(t), ...called, ALSO[t.kind] ?? '', aboutWords(t), ...sizes.map((n) => `${n} ${n}port`), ...speeds,
      t.groups.some((g) => g.poe !== 'none') ? 'poe' : '', t.form === 'rack' ? `${t.units}u ${t.units}ru rackmount rack` : t.form, t.finish,
    ].join(' ')),
    names: [...new Set([squash(t.maker), ...words(`${t.maker} ${t.model} ${DEVICE_KINDS[t.kind].one}`)])],
  };
  entries.set(t, entry);
  return entry;
}

const digit = (c = ''): boolean => c >= '0' && c <= '9';
/** Whether some text holds a part of a model. A number has to start where a number starts, so 8 is not in 48, and two letters could be in anything. */
function holds(text: string, part: string): boolean {
  if (part.length < 3 && !digit(part[0])) return false;
  for (let i = text.indexOf(part); i >= 0; i = text.indexOf(part, i + 1)) if (!digit(part[0]) || !digit(text[i - 1])) return true;
  return false;
}

/** How well a thing answers what was typed. 0 when any of the words is not about it. */
function score(t: Template, asked: string[], whole: string): number {
  const { model, squashed, kind, other } = entryOf(t);
  // All of a kind alike, so what is used here stays first. 'camera' is a camera first, and a camera recorder second.
  if (kind.includes(whole)) return 50;
  let sum = 0;
  for (const w of asked) {
    const s = squash(w);
    sum += model.includes(w) ? 9 : model.some((x) => x.startsWith(w)) ? 7 : other.includes(w) ? 5 : s && holds(squashed, s) ? 4 : other.some((x) => x.startsWith(w)) ? 3 : NaN;
  }
  if (Number.isNaN(sum)) sum = whole.length > 2 && holds(squash(t.maker + t.model), whole) ? 4 * asked.length : 0;
  return sum && sum + (squashed === whole ? 30 : squashed.startsWith(whole) ? 12 : 0);
}

/** Things that answer a search, best first. Gear already used here wins a tie. */
export function search(pieces: Piece[], typed: string): Piece[] {
  const asked = wordsAsked(typed);
  if (!asked.length) return pieces;
  const whole = squash(typed);
  const named = findModel('', typed); // understands makers' own codes, such as US8P60
  return pieces
    .map((p, i) => ({ p, i, n: (p.t.id === named?.id ? 60 : 0) + score(p.t, asked, whole) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n + (b.p.here ? 1 : 0) - (a.n + (a.p.here ? 1 : 0)) || a.i - b.i)
    .map((x) => x.p);
}

/** The same word but for one slip of the finger, or two in a long word: ubiqiti, swicth. */
export function slipped(a: string, b: string): boolean {
  const most = a.length < 4 ? 0 : a.length < 7 ? 1 : 2;
  if (!most || Math.abs(a.length - b.length) > most) return false;
  let older: number[] = [];
  let old = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(old[j] + 1, row[j - 1] + 1, old[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1);
    }
    [older, old] = [old, row];
  }
  return old[b.length] <= most;
}

/** For when nothing answers every word: whatever answers the most of them, so 'thermal camera' still brings up the cameras. A number by itself is close to nothing. */
export function nearly(pieces: Piece[], typed: string): Piece[] {
  const asked = wordsAsked(typed);
  const about = (t: Template, w: string): number => score(t, [w], squash(w)) || (entryOf(t).names.some((x) => slipped(w, x)) ? 2 : 0);
  const close = pieces.map((p) => {
    const n = asked.map((w) => about(p.t, w));
    return { p, hits: n.filter((x, i) => x && /\p{L}/u.test(asked[i])).length, sum: n.reduce((a, b) => a + b, 0) };
  });
  const most = Math.max(0, ...close.map((x) => x.hits));
  return most ? close.filter((x) => x.hits === most).sort((a, b) => b.sum - a.sum).map((x) => x.p) : [];
}

/** What was typed, as it goes in a heading. Something pasted in by accident would fill a phone. */
export const inQuotes = (typed: string): string => `“${typed.length > 40 ? `${typed.slice(0, 40).replace(/\s+\S*$/, '')}…` : typed}”`;
