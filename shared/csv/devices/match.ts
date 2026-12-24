// Which device on record each row of a list is about.
import { deviceNames, plainIp, plainName } from '../../live/names.ts';
import { whereIs } from '../../lookup.ts';
import type { Device, Site } from '../../schema.ts';
import { key, nameKey } from '../rules.ts';
import { scoreOf, type Fact } from './facts.ts';
import type { Said } from './rows.ts';

/** The device, null for one that is new, or how many it could be when there is no telling which. */
export type Match = Device | null | number;
type FactsOf = (d: Device, s: Said) => Fact[];
const GOES_BY = { hostname: 'hostname', 'asset tag': 'asset', address: 'ip', 'serial number': 'serial' } as const;
/** Comparing everything with everything stops being quick after this. */
const MOST_PAIRS = 40_000;

function groupBy<T>(list: Iterable<T>, keyOf: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of list) { const k = keyOf(x); if (k) { const at = out.get(k); if (at) at.push(x); else out.set(k, [x]); } }
  return out;
}

export function matchRows(site: Site, rows: Said[], factsOf: FactsOf): Map<Said, Match> {
  const found = new Map<Said, Match>();
  const left = new Set(site.devices);
  const take = (s: Said, d: Device): void => { found.set(s, d); left.delete(d); };
  const waiting = (): Said[] => rows.filter((s) => !found.has(s));
  const score = (d: Device, s: Said): number => scoreOf(factsOf(d, s));
  /** Two addresses, so two things. Unless it is our own list, where somebody may be putting an address right. */
  const isOther = (d: Device, s: Said): boolean => !s.ours && !!s.mac && !!d.mac && s.mac !== d.mac;
  const isUnlike = (d: Device, s: Said): boolean => isOther(d, s) || (!s.ours && (['serial', 'asset'] as const).some((fact) => s[fact] && d[fact] && key(s[fact]) !== key(d[fact])));
  const isNamed = (d: Device, s: Said): boolean => (s.ours ? d.name === s.name : !s.namedBy && nameKey(d.name) === nameKey(s.name));
  /** Goes over whatever is still left, joining up what has the same mark when there is only one of each. */
  const joinUp = (markOf: (s: Said) => string, marksOn: (d: Device) => string[], fits: (d: Device, s: Said) => boolean = () => true): void => {
    const said = groupBy(waiting(), markOf);
    if (!said.size) return;
    const here = groupBy([...left].flatMap((d) => marksOn(d).filter((m) => said.has(m)).map((m) => ({ m, d }))), (x) => x.m);
    for (const [mark, [s, ...more]] of said) { const all = here.get(mark); if (!more.length && all?.length === 1 && left.has(all[0].d) && !isOther(all[0].d, s) && fits(all[0].d, s)) take(s, all[0].d); }
  };

  // A hardware address says it best, and then a name as well.
  const byName = groupBy(site.devices, (d) => nameKey(d.name));
  const byMac = groupBy(site.devices, (d) => d.mac);
  const withMac = (s: Said): Device[] => (s.mac ? byMac.get(s.mac) ?? [] : []).filter((d) => left.has(d));
  for (const s of rows) { const d = withMac(s).find((x) => isNamed(x, s)); if (d) take(s, d); }
  for (const s of waiting()) {
    const [d] = withMac(s);
    if (!d) continue;
    // Two addresses the wrong way round in our own list: everything else about them says which is which.
    const other = s.ours ? (byName.get(nameKey(s.name)) ?? []).filter((x) => left.has(x) && isNamed(x, s)) : [];
    const [best] = [...other.map((x) => ({ x, n: score(x, s) + 1 })), { x: d, n: score(d, s) }].sort((a, b) => b.n - a.n);
    take(s, best.x);
  }

  // Then the same name, however many have it.
  for (const [name, said] of groupBy(waiting(), (s) => (s.namedBy ? '' : nameKey(s.name)))) sortOut(said, (byName.get(name) ?? []).filter((d) => left.has(d)));

  // A row without a name goes by something else, and so does what came of it the last time.
  for (const [name, said] of groupBy(waiting(), (s) => (s.namedBy ? nameKey(s.name) : ''))) {
    const fact = GOES_BY[said[0].namedBy || 'hostname'];
    sortOut(said, (byName.get(name) ?? []).filter((d) => left.has(d) && nameKey(d[fact]) === nameKey(said[0][fact])));
  }
  // Something renamed, or on record under another name.
  joinUp((s) => (s.serial.length > 3 ? key(s.serial) : ''), (d) => [key(d.serial)]);
  joinUp((s) => (s.asset.length > 2 ? key(s.asset) : ''), (d) => [key(d.asset)]);
  joinUp((s) => plainName(s.hostname || (s.namedBy ? '' : s.name)), (d) => [...deviceNames(d)]);
  // An address can be handed to something else later, so by itself it only counts for a row that has no name.
  joinUp((s) => (s.namedBy ? plainIp(s.ip) : ''), (d) => [plainIp(d.ip)]);
  // In our own list a rack unit says it too, and so does everything else staying as it was.
  joinUp((s) => (s.ours && s.kind && /, unit \d+( at the back)?$/.test(s.where.place) ? `${s.kind} ${s.where.place}` : ''), (d) => [`${d.kind} ${whereIs(site, d, true)}`]);
  joinUp((s) => (s.ours && s.kind && s.where.place ? `${s.kind} ${s.where.place}` : ''), (d) => [`${d.kind} ${whereIs(site, d, true)}`], (d, s) => factsOf(d, s).every((f) => f.fact === 'name' || f.is === 'same'));

  for (const s of waiting()) found.set(s, null);
  return found;

  /** Rows and devices that share a name. The best match goes first. */
  function sortOut(said: Said[], all: Device[]): void {
    if (!all.length) return;
    if (said.length * all.length > MOST_PAIRS) return sortMany(said, all);
    const alone = said.length === 1 && all.length === 1;
    // There is only one Till 1, even when it has been replaced since. But one iPhone is not another.
    const isDistinct = alone && deviceNames({ ...all[0], hostname: '' }).size > 0;
    const pairs = new Map(said.map((s) => [s, all.filter((d) => isDistinct || !isUnlike(d, s)).map((d) => { const facts = factsOf(d, s); return { s, d, n: scoreOf(facts), isNews: facts.some((f) => f.is !== 'same') }; })]));
    for (const p of [...pairs.values()].flat().sort((a, b) => b.n - a.n)) {
      if (found.has(p.s) || !left.has(p.d)) continue;
      // Nothing about them agrees and others have this name too, so it is one more of them.
      if (!p.s.ours && !alone && p.n < 0) continue;
      const equals = p.s.ours ? [] : (pairs.get(p.s) ?? []).filter((q) => q.n === p.n && left.has(q.d));
      if (equals.length > 1 && equals.some((q) => q.isNews)) found.set(p.s, all.length); else take(p.s, p.d);
    }
  }
  /** Too many to compare each with each. Whatever is on only one of them goes first, and the rest go in order. */
  function sortMany(said: Said[], all: Device[]): void {
    for (const fact of ['serial', 'asset', 'ip', 'hostname'] as const) {
      const devicesBy = groupBy(all.filter((d) => left.has(d)), (d) => key(d[fact]));
      for (const [mark, [s, ...more]] of groupBy(said.filter((x) => !found.has(x)), (x) => key(x[fact]))) { const hits = devicesBy.get(mark); if (!more.length && hits?.length === 1 && !isUnlike(hits[0], s)) take(s, hits[0]); }
    }
    const free = all.filter((d) => left.has(d));
    said.filter((s) => !found.has(s)).forEach((s, i) => { if (free[i] && (s.ours || factsOf(free[i], s).every((f) => f.is === 'same'))) take(s, free[i]); });
  }
}

/** Why a row can't be used when its name is on several devices. */
export const whichOne = (s: Said, many: number): string => `There are ${many} devices called ${s.name}, so there is no telling which one this means. Give each its own name first.`;
