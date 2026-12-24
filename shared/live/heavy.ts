// The hardest work a small site file can make, for tests. Nobody would draw these, but anybody who may change a site can bring one in.
import { emptyLive, internetEnd, makeCable, makeDevice, makeGroup, makeSite, makeTemplate, portEnd } from '../make.ts';
import type { Cable, Device, PortGroup, Site, SiteLive, Template } from '../schema.ts';

const AT = '2026-12-24T00:00:00.000Z';
const EACH = 96;
/** The n-th socket of a type with every socket it may have. */
export const socket = (n: number): string => `g${Math.floor(n / EACH)}-${1 + (n % EACH)}`;

/** A type of equipment with as many sockets as one may have: 24 groups of 96. */
export const fullType = (id = 'full', group: (i: number) => Partial<PortGroup> = () => ({})): Template => makeTemplate({
  id, maker: 'Sample Things', model: 'Everything Switch', kind: 'switch', form: 'desktop', width: 400, height: 40, custom: true,
  groups: Array.from({ length: 24 }, (_, i) => makeGroup({ id: `g${i}`, kind: 'rj45', count: EACH, rows: 2, ...group(i) })),
});
const gear = (id: string, p: Partial<Device> = {}): Device => makeDevice({ id, name: id, kind: 'switch', templateId: 'full', place: { type: 'room', roomId: null, spot: '' }, status: 'confirmed', ...p });
const siteWith = (p: Partial<Site>): Site => makeSite({ id: 'heavy', name: 'Heavy', createdAt: AT, updatedAt: AT, templates: { full: fullType() }, ...p });
export const nothingLive: SiteLive = emptyLive('heavy');

/** Plugs things together, each time in the next free sockets. */
function leads(): { cables: Cable[]; join: (a: string, b: string, from?: number) => void; online: (id: string) => void } {
  const used = new Map<string, number>();
  const cables: Cable[] = [];
  const next = (id: string, from: number): string => {
    const n = used.get(`${id} ${from}`) ?? from;
    used.set(`${id} ${from}`, n + 1);
    return socket(n);
  };
  const add = (a: Cable['a'], b: Cable['b']): void => { cables.push(makeCable({ id: `c${cables.length}`, a, b, status: 'confirmed' })); };
  return {
    cables,
    join: (a, b, from = 0) => add(portEnd(a, next(a, from)), portEnd(b, next(b, from))),
    online: (id) => add(internetEnd('fibre'), portEnd(id, next(id, 0))),
  };
}

/** Gear with both a 1 and a 2 on every one of its sockets, and no number in its name. */
export const allTheSame = (devices: number): Site => siteWith({
  templates: { full: fullType('full', () => ({ prefix: '1 2 ' })) },
  devices: Array.from({ length: devices }, (_, i) => gear(`d${i}`, { name: `Box ${String(i).replace(/\d/g, (n) => 'abcdefghij'[Number(n)])}` })),
});

/** Two long chains of switches from one router, with cables between them from the far end up: every one of those closes a circle through nearly everything. */
export function ladder(long: number, rungs: number): Site {
  const w = leads();
  w.online('root');
  const ids = ['root'];
  for (const side of ['a', 'b']) {
    let up = 'root';
    for (let i = 0; i < long; i++) { const id = `${side}${i}`; ids.push(id); w.join(up, id); up = id; }
  }
  for (let i = 0; i < rungs; i++) w.join(`a${long - 1 - (i % long)}`, `b${long - 1 - (i % long)}`);
  return siteWith({ devices: ids.map((id) => gear(id)), cables: w.cables });
}

/** Pairs of routers that each wait for the internet from the other one's many WAN ports, one pair behind another, past a crowd of cables that is looked at again each time one gives up. */
export function waiting(pairs: number, cables: number, crowd: number): Site {
  const WAN = 12 * EACH;
  const w = leads();
  const ids = ['root'];
  const add = (id: string): string => { ids.push(id); return id; };
  w.online('root');
  let at = 'root';
  for (let left = crowd, i = 0; left > 0; i++, left -= 500) { const x = add(`x${i}`); for (let k = 0; k < Math.min(500, left); k++) w.join(at, x); at = x; }
  for (let p = 0; p < pairs; p++) {
    const [a, b] = [add(`a${p}`), add(`b${p}`)];
    w.join(at, a);
    w.join(at, b);
    for (let k = 0; k < cables; k++) w.join(a, b, WAN);
    at = a;
  }
  return siteWith({ templates: { full: fullType('full', (i) => ({ role: i < 12 ? 'lan' : 'wan' })) }, devices: ids.map((id) => gear(id)), cables: w.cables });
}
