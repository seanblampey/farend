// What each label says. A cable gets two, one for each end, and each says where its own end goes first.
import { endKey, isPanel, lookup, portInfo, portsOf, templateOf, whichPort } from '../../../../shared/lookup.ts';
import type { Cable, CableEnd, CableKind, Site } from '../../../../shared/schema.ts';
import { followFrom } from '../../../../shared/trace.ts';
import { shortNames } from './codes.ts';

/** 'own' prints the label in the record. 'ends' makes one from the two places the cable plugs in. */
export type Wording = 'own' | 'ends';
export type Which = { type: 'all' } | { type: 'new' } | { type: 'rack'; id: string } | { type: 'device'; id: string };

export type CableLabel = {
  key: string;
  cableId: string;
  big: string;
  /** Smaller lines, most useful first, for when there isn't room for them all. */
  small: string[];
  /** How far it is around the cable, in millimetres. A flag has to leave this much bare in the middle. */
  around: number;
};

/** Usual thickness of each cable, in millimetres. One of no known type gets room for a thick network cable: a flag meets round anything thinner than it was made for. */
const THICK: Record<CableKind, number> = {
  cat5e: 5.5, cat6: 6, cat6a: 7.5, cat7: 7.5, cat8: 8, 'fiber-single': 3, 'fiber-multi': 3, dac: 5, coax: 7, phone: 4.5, console: 5, power: 8, other: 6, unknown: 7.5,
};
export const around = (kind: CableKind): number => Math.round((THICK[kind] * Math.PI + 1) * 2) / 2; // a millimetre to spare, so the two halves meet

type Names = { site: Site; short: Map<string, string> };

/** 'CORE 17', or just 'TILL 1' for something with a single socket. */
function endCode({ site, short }: Names, e: CableEnd): string {
  if (e.type === 'internet') return 'INTERNET';
  if (e.type === 'place') return e.text.toUpperCase();
  const d = lookup(site).device.get(e.deviceId);
  if (!d) return '';
  const name = short.get(d.id) ?? d.name.toUpperCase();
  const info = portInfo(site, d.id, e.portId);
  if (!info || !whichPort(site, d.id, e.portId)) return name;
  // Everyone reads CORE 17 as a port. TILL 2 is a till, so its second socket has to be TILL 2 P2.
  const plain = (d.kind === 'switch' || isPanel(d)) && !/\d$/.test(name);
  return `${name} ${/^\d/.test(info.label) && !plain ? 'P' : ''}${info.label.toUpperCase()}`;
}

/** What a patch lead is for: whatever is on the end of the cable behind the panel jack it plugs into. */
function serves(names: Names, c: Cable): string {
  const { site } = names;
  const l = lookup(site);
  for (const e of [c.a, c.b]) {
    if (e.type !== 'port' || e.side !== 'front' || !isPanel(l.device.get(e.deviceId)) || !l.cableAt.has(endKey(e.deviceId, e.portId, 'back'))) continue;
    const { end } = followFrom(site, { deviceId: e.deviceId, portId: e.portId, side: 'back' });
    if (end.type === 'port') return names.short.get(end.deviceId) ?? '';
    if (end.type === 'place' || end.type === 'internet') return endCode(names, end);
  }
  return '';
}

/** Where a cable comes when they are laid out in order: rack by rack, top to bottom, then along the ports. The switch end counts before the panel end. */
function inOrder(site: Site): { cable: Cable; near: CableEnd; far: CableEnd }[] {
  const l = lookup(site);
  const racks = new Map([...site.racks].sort((a, b) => a.order - b.order).map((r, i) => [r.id, i]));
  const spot = new Map([...l.inRack].flatMap(([rackId, gear]) => gear.map((d, i) => [d.id, (racks.get(rackId) ?? 0) * 1000 + i] as const)));
  const rank = (e: CableEnd): number[] => {
    if (e.type !== 'port') return [3, 0, 0];
    const d = l.device.get(e.deviceId);
    const at = spot.get(e.deviceId);
    const port = d ? [...portsOf(templateOf(site, d)).keys()].indexOf(e.portId) : 0;
    return at == null ? [2, site.devices.findIndex((x) => x.id === e.deviceId), port] : [isPanel(d) ? 1 : 0, at, port];
  };
  const before = (a: number[], b: number[]): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  return site.cables.map((cable) => {
    const [a, b] = [rank(cable.a), rank(cable.b)];
    return before(a, b) <= 0 ? { cable, near: cable.a, far: cable.b, at: a } : { cable, near: cable.b, far: cable.a, at: b };
  }).sort((x, y) => before(x.at, y.at));
}

/** Everything that would show on a cable's labels, squeezed into one line. When it changes, the labels on the cable are out of date. */
export type Marks = Map<string, string>;
export function marksOf(site: Site): Marks {
  const names = { site, short: shortNames(site) };
  return new Map(site.cables.map((c) => [c.id, [c.label, endCode(names, c.a), endCode(names, c.b)].join('|')]));
}

/** The cables someone means, in the order they are easiest to work through. `printed` is what was on each cable's labels last time. */
export function pickCables(site: Site, which: Which, printed: Record<string, string> = {}): Cable[] {
  const l = lookup(site);
  const marks = which.type === 'new' ? marksOf(site) : null;
  const touches = (c: Cable, yes: (deviceId: string) => boolean): boolean => [c.a, c.b].some((e) => e.type === 'port' && yes(e.deviceId));
  return inOrder(site).map((x) => x.cable).filter((c) => {
    if (which.type === 'new') return printed[c.id] !== marks?.get(c.id);
    if (which.type === 'device') return touches(c, (id) => id === which.id);
    if (which.type === 'rack') return touches(c, (id) => { const p = l.device.get(id)?.place; return p?.type === 'rack' && p.rackId === which.id; });
    return true;
  });
}

/** Two labels for each cable, side by side on the sheet. The end where the internet comes in is out in the street, so that one is left out. */
export function labelsFor(site: Site, cables: Cable[], wording: Wording, tellWhatFor: boolean): CableLabel[] {
  const names = { site, short: shortNames(site) };
  const wanted = new Set(cables.map((c) => c.id));
  return inOrder(site).filter((x) => wanted.has(x.cable.id)).flatMap(({ cable, near, far }) => {
    const what = tellWhatFor ? serves(names, cable) : '';
    const own = wording === 'own' ? cable.label.trim() : '';
    return ([['a', near, far], ['b', far, near]] as const).filter(([, here]) => here.type !== 'internet').map(([end, here, there]) => {
      const [from, to] = [endCode(names, here), endCode(names, there)];
      return { key: `${cable.id}/${end}`, cableId: cable.id, around: around(cable.kind), big: own || from, small: [own ? `${from} to ${to}` : `to ${to}`, what && `for ${what}`].filter(Boolean) };
    });
  });
}
