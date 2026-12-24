// Step 8 of a scan: decides what each device is, and says why. The knowledge is in ./rules.ts; this only adds it up.
import { DeviceKind } from '../../shared/schema.ts';
import { RULES } from './rules.ts';

export type Evidence = {
  maker: string;
  model: string;
  /** What the equipment library says this very model is, when it knows it. */
  known: DeviceKind | null;
  names: string[];
  /** Page titles, greetings and whatever else it said. */
  said: string[];
  /** What it says it offers: 'mdns:_ipp._tcp'. */
  offers: string[];
  /** Open TCP doors. */
  ports: number[];
  /** It leads off this network. */
  gateway: boolean;
  /** 'VRRP' when routers take turns to hold its address, else ''. */
  shared: string;
  /** Its hardware address is invented. */
  privateMac: boolean;
  /** Connected over Wi-Fi, as far as anyone told us. */
  wifi: boolean;
  /** Farend is running on it. */
  self: boolean;
  /** What a switch or console said it is. */
  told: { kind: DeviceKind; because: string }[];
};
export type Verdict = { kind: DeviceKind; confidence: number; because: string[] };

/** Below this we don't know, and say so. */
const ENOUGH = 3;
/** A laptop is a computer too, so once something looks like a laptop, whatever says 'computer' also says 'laptop'. */
const ALSO: Partial<Record<DeviceKind, DeviceKind[]>> = {
  firewall: ['router'], server: ['computer'], laptop: ['computer'], storage: ['computer', 'server'], recorder: ['camera'], door: ['camera'],
  sensor: ['iot'], speaker: ['tv'], till: ['computer', 'mobile', 'tv'], controller: ['computer'],
};
const LOOKS_LIKE_ONE = 5;
/** Doors a phone or tablet may have open: AirPlay, and syncing with a computer. */
const ON_A_PHONE = new Set([5000, 62_078]);
/** The way out of a network is a fact, not a guess. */
const WAY_OUT = 20;
export const IS_WAY_OUT = 'It is this network’s way out';
/** Once we know the very model there is nothing left to weigh, and the record goes by the library too. */
const KNOWN = 1000;
const MOST_REASONS = 6;
/** With this many reasons of its own, a storage box doesn't also need the ones for being a computer. */
const PLENTY = 3;

type Tally = Map<DeviceKind, { points: number; reasons: { points: number; text: string; borrowed: boolean }[] }>;

const quote = (text: string): string => `“${text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text}”`;

export function decideKind(e: Evidence): Verdict {
  const tally: Tally = new Map();
  const add = (kind: DeviceKind, points: number, text: string, borrowed = false): void => {
    const t = tally.get(kind) ?? { points: 0, reasons: [] };
    tally.set(kind, t);
    t.points += points;
    if (!t.reasons.some((r) => r.text === text)) t.reasons.push({ points, text, borrowed });
  };
  const names = [e.model, ...e.names].filter(Boolean);
  const itsModel = `Its model is ${e.model.slice(0, 80)}`;

  for (const kind of DeviceKind.options) {
    const rules = RULES[kind];
    if (!rules) continue;
    for (const [looksLike, points, things] of rules.makers ?? []) if (e.maker && looksLike.test(e.maker)) add(kind, points, `Made by ${e.maker}, who make ${things}`);
    for (const [looksLike, points, why] of rules.offers ?? []) if (e.offers.some((o) => looksLike.test(o))) add(kind, points, why);
    for (const [port, points, why] of rules.doors ?? []) if (e.ports.includes(port)) add(kind, points, why);
    const find = (looksLike: RegExp, where: string[]): string | undefined => where.find((t) => looksLike.test(t));
    for (const [maker, looksLike, points] of rules.models ?? []) {
      if (e.maker && !maker.test(e.maker)) continue;
      const said = find(looksLike, e.said);
      if (looksLike.test(e.model)) add(kind, points, itsModel);
      else if (said) add(kind, points, `It says ${quote(said)}`);
    }
    for (const [looksLike, points] of rules.words ?? []) {
      const [own, other] = [find(looksLike, names), find(looksLike, e.said)];
      if (own || other) add(kind, points, own ? `It calls itself ${quote(own)}` : `It says ${quote(other!)}`);
    }
    for (const [looksLike, points] of rules.names ?? []) { const own = find(looksLike, names); if (own) add(kind, points, `It calls itself ${quote(own)}`); }
  }

  if (e.known) add(e.known, KNOWN, itsModel);
  if (e.gateway) add('router', WAY_OUT, IS_WAY_OUT);
  if (e.shared) add('router', 7, `Routers take turns to answer at this address (${e.shared})`);
  if (e.wifi && /^(Intel|AzureWave|Lite-On|Foxconn|Realtek|Qualcomm)$/.test(e.maker)) add('laptop', 4, `It is on Wi-Fi with a ${e.maker} adapter, as laptops are`);
  if (e.wifi && e.privateMac) add('mobile', 2, 'It is on Wi-Fi');
  for (const t of e.told) add(t.kind, 14, t.because);
  const before = new Map([...tally].map(([kind, t]) => [kind, [...t.reasons]])); // so nothing is passed on twice
  for (const [kind, general] of Object.entries(ALSO) as [DeviceKind, DeviceKind[]][]) {
    // At the way out, a firewall maker's box is a firewall, whatever else they make.
    if ((tally.get(kind)?.points ?? 0) < (kind === 'firewall' && e.gateway ? 1 : LOOKS_LIKE_ONE)) continue;
    for (const g of general) for (const r of before.get(g) ?? []) add(kind, r.points, r.text, true);
  }
  // Weak on their own, so only when there is nothing better to go on.
  const strongest = Math.max(0, ...[...tally.values()].map((t) => t.points));
  if (e.self && strongest < ENOUGH) add('computer', 4, 'Farend is running on it');
  // Containers make their hardware address up too, but they have a website or a login to offer.
  if (e.privateMac && strongest < ENOUGH && e.ports.every((p) => ON_A_PHONE.has(p))) add('mobile', 3, 'It hides its real hardware address, as phones and tablets do');

  const [best, second] = [...tally].sort(([, a], [, b]) => b.points - a.points);
  if (!best || best[1].points < ENOUGH) return { kind: 'other', confidence: best ? 0.15 : 0, because: [] };
  const runnerUp = second?.[1].points ?? 0;
  const { points, reasons } = best[1];
  const confidence = points / (points + 0.6 * runnerUp + 3);
  // Two answers as good as each other is the same as no answer, unless both are good.
  if (points < 6 && points - runnerUp < 1) return { kind: 'other', confidence: 0.2, because: [] };
  reasons.sort((a, b) => Number(a.borrowed) - Number(b.borrowed) || b.points - a.points);
  const its = reasons.filter((r) => !r.borrowed).length;
  return { kind: best[0], confidence: Math.round(confidence * 100) / 100, because: reasons.slice(0, Math.min(MOST_REASONS, Math.max(its, PLENTY))).map((r) => r.text.slice(0, 200)) };
}
