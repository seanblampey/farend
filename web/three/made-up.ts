// For tests: sites with as much gear and as many cables as will fit. The gear is written out here, so that adding to the
// library never redraws the racks these tests lay cables on.
import { portsOf } from '../../shared/faceplate.ts';
import { isPanel, unitsHigh } from '../../shared/lookup.ts';
import { RACK_UNIT, makeCable, makeDevice, makeGroup, makeRack, makeSite, makeTemplate, portEnd } from '../../shared/make.ts';
import { whyNot } from '../../shared/ops.ts';
import type { Cable, CableKind, Device, PortGroup, RackKind, Site, Template } from '../../shared/schema.ts';
import { seeded } from './vec.ts';

const lan = (count: number, p: Partial<PortGroup> = {}): PortGroup => makeGroup({ id: 'lan', kind: 'rj45', count, ...p });
const sfp = makeGroup({ id: 'sfp', kind: 'sfp', count: 4, role: 'uplink' });
const usb = makeGroup({ id: 'usb', kind: 'usb', count: 2 });
const power = (count = 1): PortGroup => makeGroup({ id: 'power', kind: 'inlet', count, face: 'rear' });
const pack = makeGroup({ id: 'dc', kind: 'dc', count: 1, face: 'rear' });
const bolted = (id: string, kind: Template['kind'], units: number, depth: number, ...groups: PortGroup[]): Template =>
  makeTemplate({ id, maker: 'Test', model: id, kind, units, height: units * RACK_UNIT - 0.8, depth, groups });
const small = (id: string, kind: Template['kind'], [width, height, depth]: [number, number, number], ...groups: PortGroup[]): Template =>
  makeTemplate({ id, maker: 'Test', model: id, kind, form: 'desktop', width, height, depth, groups });

export const GEAR: Record<string, Template> = Object.fromEntries([
  bolted('switch-48', 'switch', 1, 330, lan(48, { rows: 2, block: 12 }), sfp, power()),
  bolted('switch-24', 'switch', 1, 200, lan(24, { rows: 2, block: 6 }), sfp, power()),
  bolted('firewall', 'firewall', 1, 220, lan(8), sfp, power()),
  bolted('panel-24', 'patch-panel', 1, 100, lan(24, { order: 'across', block: 6 })),
  bolted('panel-48', 'patch-panel', 2, 100, lan(48, { rows: 2, order: 'across', block: 6 })),
  bolted('panel-fibre', 'patch-panel', 1, 200, makeGroup({ id: 'lan', kind: 'fiber', count: 12, order: 'across' })),
  { ...bolted('panel-narrow', 'patch-panel', 1, 80, lan(12, { order: 'across' })), width: 254 },
  bolted('server', 'server', 1, 680, usb, lan(4, { face: 'rear' }), power(2)),
  bolted('server-tall', 'server', 2, 700, lan(4, { face: 'rear' }), power(2)),
  bolted('storage', 'storage', 2, 430, lan(4, { face: 'rear' }), power()),
  bolted('battery', 'ups', 2, 480, makeGroup({ id: 'out', kind: 'outlet', count: 6, rows: 2, order: 'across', face: 'rear' }), lan(1, { face: 'rear' }), power()),
  bolted('strip', 'pdu', 1, 60, makeGroup({ id: 'out', kind: 'outlet', count: 8 }), power()),
  bolted('tidy', 'cable-manager', 1, 70),
  bolted('brush', 'cable-manager', 1, 70),
  bolted('shelf', 'shelf', 1, 350),
  bolted('blank', 'blank', 1, 12),
  small('switch-8', 'switch', [158, 27, 101], lan(8), pack),
  small('switch-5', 'switch', [100, 26, 98], lan(5, { face: 'rear' }), pack),
  small('router', 'router', [212, 42, 158], lan(5), pack),
  small('modem', 'modem', [140, 40, 130], makeGroup({ id: 'coax', kind: 'coax', count: 1 }), lan(1), pack),
  small('phone', 'phone', [190, 60, 200], lan(2, { face: 'rear' }), pack),
  small('computer', 'computer', [180, 38, 180], usb, lan(1, { face: 'rear' }), pack),
  small('tower', 'storage', [168, 165, 230], lan(2, { face: 'rear' }), pack),
].map((t) => [t.id, t]));

export const put = (id: string, templateId: string, rackId: string, u: number, offset = 0, side: 'front' | 'rear' = 'front'): Device =>
  makeDevice({ id, name: id, kind: GEAR[templateId].kind, templateId, place: { type: 'rack', rackId, u, offset, side } });
/** Joins two sockets, each written as 'device/port' or 'device/port/back', or takes a cable from one of them to somewhere else. */
export const lead = (id: string, from: string, to: string | null, kind: CableKind = 'cat6'): Cable => {
  const end = (at: string) => { const [deviceId, portId, side] = at.split('/'); return portEnd(deviceId, portId, side === 'back' ? 'back' : 'front'); };
  return makeCable({ id, a: end(from), b: to ? end(to) : { type: 'place', text: 'Somewhere' }, kind });
};

const KINDS: CableKind[] = ['cat6', 'cat6a', 'fiber-single', 'power', 'dac', 'coax'];
/** A site with racks of these kinds, the same every time for the same seed. */
export function madeUp(seed: string, kinds: RackKind[]): Site {
  const r = seeded(seed);
  const pick = <T>(list: T[]): T => list[Math.floor(r() * list.length)];
  const racks = kinds.map((kind, i) => makeRack({
    id: `rack-${i}`, name: `Rack ${i}`, kind, order: i, units: kind === 'shelf' ? 24 : pick([9, 12, 24, 42]),
    inches: kind === 'wall' && r() < 0.4 ? 10 : 19, depth: kind === 'shelf' ? 300 : pick([450, 600, 800, 1000]),
  }));
  const devices: Device[] = [];
  for (let i = 0; i < 40; i++) {
    const t = pick(Object.values(GEAR));
    const rack = pick(racks);
    const bolts = t.form === 'rack';
    const u = 1 + Math.floor(r() * rack.units);
    const offset = bolts ? 0 : Math.floor(r() * 200);
    const side = r() < 0.1 && rack.kind !== 'shelf' ? 'rear' : 'front';
    const d = put(`d-${i}`, t.id, rack.id, u, offset, side);
    if (rack.kind === 'shelf' && bolts) continue;
    const level = devices.flatMap((o) => (o.place.type === 'rack' && o.place.rackId === rack.id && o.place.u < u + unitsHigh(t) && u < o.place.u + unitsHigh(GEAR[o.templateId]) ? [{ ...o.place, t: GEAR[o.templateId] }] : []));
    // Gear on the back rails must leave room for whatever is in front of it, and nothing tall stands up through a shelf.
    if (level.some((o) => o.side !== side && (rack.kind === 'open' || o.t.depth + t.depth > rack.depth - 330))) continue;
    if (level.some((o) => (o.t.kind === 'shelf' || t.kind === 'shelf') && o.u !== u)) continue;
    if (!whyNot({ racks, devices, templates: GEAR }, d)) devices.push(d);
  }
  const free = devices.flatMap((d) => [...portsOf(GEAR[d.templateId]).keys()].flatMap((p) => (isPanel(d) ? [portEnd(d.id, p), portEnd(d.id, p, 'back')] : [portEnd(d.id, p)])));
  const cables: Cable[] = [];
  for (let i = 0; i < 60 && free.length > 1; i++) {
    const take = () => free.splice(Math.floor(r() * free.length), 1)[0];
    cables.push(makeCable({ id: `c-${i}`, a: take(), b: r() < 0.3 ? { type: 'place', text: 'Somewhere' } : take(), kind: pick(KINDS) }));
  }
  return makeSite({ name: seed, racks, templates: GEAR, devices, cables });
}
