// Made-up sites for the test page: one with every kind of rack, one as big as the 3D has to stay smooth for, and one that shows
// every model in the library.
import { GENERIC } from '../../shared/library/generic.ts';
import { LIBRARY } from '../../shared/library/index.ts';
import { makeCable, makeDevice, makeRack, makeSite, placeEnd, portEnd } from '../../shared/make.ts';
import { faceplate } from '../../shared/faceplate.ts';
import type { Cable, Device, Rack, Site, Template } from '../../shared/schema.ts';
import { unitsHigh } from '../../shared/lookup.ts';
import { seeded } from './vec.ts';

const COLOURS = ['#2563c9', '#c9302c', '#2e9b57', '#e8711a', '#7b3fa0', '#e9edeb', '#3a4043', '#f2b705'];
const templates = Object.fromEntries(GENERIC.map((t) => [t.id, t])) as Record<string, Template>;
const of = (kind: string, form: 'rack' | 'desktop'): Template[] => GENERIC.filter((t) => t.kind === kind && (t.form === 'rack') === (form === 'rack'));

/** Fills a rack from the top with these kinds of gear. */
function fill(rack: Rack, kinds: string[]): Device[] {
  const out: Device[] = [];
  let u = rack.units;
  for (const [i, kind] of kinds.entries()) {
    const t = of(kind, 'rack').filter((x) => rack.inches === 19 || x.width <= 254)[i % 3] ?? of(kind, 'rack')[0];
    if (!t || (rack.inches === 10 && t.width > 254) || u - unitsHigh(t) < 0) continue;
    u -= unitsHigh(t);
    out.push(makeDevice({ id: `${rack.id}-${i}`, name: `${kind.replace('-', ' ')} ${i + 1}`, templateId: t.id, kind: t.kind, place: { type: 'rack', rackId: rack.id, u: u + 1, side: 'front', offset: 0 } }));
  }
  return out;
}
/** Joins free network jacks at random, but the same way every time. */
function join(site: Site, count: number, name: string): Cable[] {
  const r = seeded(name);
  const jacks = site.devices.flatMap((d) => faceplate(site.templates[d.templateId]).front.filter((j) => j.kind === 'rj45').map((j) => ({ d, j })));
  const out: Cable[] = [];
  const used = new Set<number>();
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    const a = Math.floor(r() * jacks.length);
    // Mostly to something close by, as in a real rack.
    const b = r() < 0.75 ? Math.min(jacks.length - 1, a + 12 + Math.floor(r() * 60)) : Math.floor(r() * jacks.length);
    if (a === b || used.has(a) || used.has(b) || jacks[a].d === jacks[b].d) continue;
    used.add(a); used.add(b);
    const n = out.length + 1;
    out.push(makeCable({ id: `c-${n}`, label: n % 3 ? '' : `L${n}`, color: COLOURS[Math.floor(r() * COLOURS.length)], a: portEnd(jacks[a].d.id, jacks[a].j.id), b: n % 9 ? portEnd(jacks[b].d.id, jacks[b].j.id) : placeEnd('Office') }));
  }
  return out;
}

/** Gives everything with an empty power socket a lead, to a free outlet in its own rack if there is one, or else to the wall. */
export function withPower(site: Site): Site {
  const taken = new Set(site.cables.flatMap((c) => [c.a, c.b]).map((e) => (e.type === 'port' ? `${e.deviceId}/${e.portId}` : '')));
  const sockets = site.devices.flatMap((d) => {
    const { front, rear } = faceplate(site.templates[d.templateId]);
    return d.place.type === 'rack' ? [...front, ...rear].map((j) => ({ d, j, rackId: d.place.type === 'rack' && d.place.rackId })) : [];
  }).filter((s) => !taken.has(`${s.d.id}/${s.j.id}`));
  const outlets = sockets.filter((s) => s.j.kind === 'outlet');
  const leads = sockets.filter((s) => s.j.kind === 'inlet' || s.j.kind === 'dc').map(({ d, j, rackId }, i) => {
    const at = d.kind === 'ups' || d.kind === 'pdu' ? -1 : outlets.findIndex((o) => o.rackId === rackId);
    const [to] = at < 0 ? [] : outlets.splice(at, 1);
    return makeCable({ id: `power-${i}`, kind: 'power', color: '#23282a', a: portEnd(d.id, j.id), b: to ? portEnd(to.d.id, to.j.id) : placeEnd('Wall socket') });
  });
  return { ...site, cables: [...site.cables, ...leads] };
}

const ORDER = ['patch-panel', 'cable-manager', 'switch', 'cable-manager', 'patch-panel', 'switch', 'cable-manager', 'router', 'firewall', 'switch', 'server', 'server', 'storage', 'pdu', 'ups'];
export function bigSite(): Site {
  const racks = [1, 2, 3].map((n) => makeRack({ id: `r${n}`, name: `Rack ${n}`, units: 42, kind: 'floor', order: n }));
  const site = makeSite({ name: 'Big site', racks, templates, devices: racks.flatMap((r) => fill(r, ORDER)) });
  return { ...site, cables: join(site, 200, 'big') };
}
export function mixedSite(): Site {
  const racks = [
    makeRack({ id: 'open', name: 'Open frame', units: 20, kind: 'open', order: 1 }),
    makeRack({ id: 'small', name: 'Little rack', units: 9, kind: 'wall', inches: 10, depth: 300, order: 2 }),
    makeRack({ id: 'shelf', name: 'Hall cupboard', units: 16, kind: 'shelf', depth: 320, order: 3 }),
  ];
  const stand = (id: string, kind: string, u: number, offset: number, n = 0): Device[] => {
    const t = of(kind, 'desktop')[n];
    return t ? [makeDevice({ id, name: id, templateId: t.id, kind: t.kind, place: { type: 'rack', rackId: 'shelf', u, side: 'front', offset } })] : [];
  };
  const devices = [
    ...fill(racks[0], ORDER.slice(0, 12)), ...fill(racks[1], ['patch-panel', 'switch', 'router', 'blank']),
    ...stand('Internet box', 'modem', 9, 20), ...stand('Router', 'router', 9, 230), ...stand('Switch', 'switch', 4, 30), ...stand('Storage', 'storage', 4, 290),
  ];
  const site = makeSite({ name: 'Mixed site', racks, templates, devices });
  return { ...site, cables: join(site, 34, 'mixed') };
}

/** Every model in the library, three racks to a page: first the ones that bolt in, then the small ones on shelves. */
export function librarySite(page: number): Site {
  const [room, apart] = [440, 16];
  const small: Template[][] = [];
  let across = room;
  for (const t of LIBRARY) if (t.form !== 'rack' && t.width <= room) {
    if (across + t.width > room) { small.push([]); across = 0; }
    small[small.length - 1].push(t);
    across += t.width + apart;
  }
  const racks: Rack[] = [];
  const devices: Device[] = [];
  const stack = (kind: Rack['kind'], rows: Template[][], spare: number): void => {
    let free = 0;
    for (const row of rows) {
      const high = Math.max(...row.map(unitsHigh));
      if (free < high) { racks.push(makeRack({ id: `r${racks.length + 1}`, name: `Library ${racks.length + 1}`, units: 42, kind, order: racks.length })); free = 42; }
      free -= high;
      let offset = 0;
      for (const t of row) {
        devices.push(makeDevice({ id: t.id, name: t.model, templateId: t.id, kind: t.kind, place: { type: 'rack', rackId: racks[racks.length - 1].id, u: free + 1, side: 'front', offset } }));
        offset += t.width + apart;
      }
      free -= spare;
    }
  };
  stack('floor', LIBRARY.filter((t) => t.form === 'rack').map((t) => [t]), 0);
  stack('shelf', small, 1);
  const shown = racks.slice(page * 3, page * 3 + 3);
  const here = devices.filter((d) => d.place.type === 'rack' && shown.some((r) => d.place.type === 'rack' && r.id === d.place.rackId));
  return makeSite({ name: 'Library', racks: shown, templates: Object.fromEntries(LIBRARY.map((t) => [t.id, t])), devices: here });
}
