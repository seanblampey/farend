// Ready-made starting points for a new site.
import { demoSite } from './demo/site.ts';
import { GENERIC } from './library/generic.ts';
import { internetEnd, makeCable, makeDevice, makeRack, makeRoom, makeSite, newId, nowIso, portEnd } from './make.ts';
import { applyOps } from './ops.ts';
import type { Starter } from './routes.ts';
import type { CableEnd, CableKind, Op, Place, Rack, Site, Template } from './schema.ts';
import { JACKETS } from './words.ts';

export const STARTERS: { id: Starter; name: string; about: string }[] = [
  { id: 'blank', name: 'Empty site', about: 'One empty wall cabinet, ready for your own gear.' },
  { id: 'home', name: 'Home', about: 'A shelf with an internet box, a router, a small switch and Wi-Fi.' },
  { id: 'office', name: 'Small office', about: 'A wall cabinet with a patch panel, a PoE switch, a firewall and a battery backup.' },
  { id: 'sample', name: 'Sample brewery', about: 'The full sample site, to look around in.' },
];

type About = { name: string; code: string; address: string };
type Colour = (typeof JACKETS)[number]['name'];
const hex = (name: Colour): string => (JACKETS.find((j) => j.name === name) as (typeof JACKETS)[number]).hex;

/** Collects the pieces, so each site below reads like a packing list. */
function packing() {
  const ops: Op[] = [];
  const types = new Set<string>();
  const device = (name: string, templateId: string, place: Place): string => {
    const template = GENERIC.find((t) => t.id === templateId) as Template;
    if (!types.has(templateId)) { types.add(templateId); ops.push({ op: 'template.put', template }); }
    const it = makeDevice({ name, templateId, kind: template.kind, place });
    ops.push({ op: 'device.add', device: it });
    return it.id;
  };
  return {
    ops,
    room(name: string): string { const room = makeRoom(name); ops.push({ op: 'room.add', room }); return room.id; },
    rack(p: Partial<Rack> & { name: string }): string { const rack = makeRack(p); ops.push({ op: 'rack.add', rack }); return rack.id; },
    inRack: (rackId: string, u: number, name: string, templateId: string, offset = 0): string => device(name, templateId, { type: 'rack', rackId, u, offset, side: 'front' }),
    inRoom: (roomId: string, spot: string, name: string, templateId: string): string => device(name, templateId, { type: 'room', roomId, spot }),
    cable(a: CableEnd, b: CableEnd, colour: Colour, label = '', kind: CableKind = 'cat6'): void {
      ops.push({ op: 'cable.add', cable: makeCable({ a, b, kind, label, color: hex(colour) }) });
    },
  };
}

const STARTING_POINT = 'This is a starting point, not a record of your own gear yet. Rename, move or remove whatever is different at your place, then confirm each device and cable as you check it.';
const STREET = internetEnd('Line from the street');

function blank(): Op[] {
  const p = packing();
  p.rack({ name: 'Main rack', roomId: p.room('Comms cupboard'), kind: 'wall', units: 12 });
  return p.ops;
}

function home(): Op[] {
  const p = packing();
  const [cupboard, lounge, hall, study] = ['Hall cupboard', 'Lounge room', 'Hallway', 'Study'].map(p.room);
  const shelves = p.rack({ name: 'Shelves', roomId: cupboard, kind: 'shelf', units: 8, depth: 300 });
  // Top shelf: the internet side. Bottom shelf: the switch and what it feeds.
  const box = p.inRack(shelves, 6, 'Internet box', 'gen-modem-fiber', 20);
  const router = p.inRack(shelves, 6, 'Router', 'gen-router', 240);
  const storage = p.inRack(shelves, 1, 'Storage', 'gen-storage', 20);
  const sw = p.inRack(shelves, 1, 'Switch', 'gen-switch-8-poe', 220);
  const loungeAp = p.inRoom(lounge, 'Ceiling', 'Lounge access point', 'gen-ap');
  const hallAp = p.inRoom(hall, 'Ceiling', 'Hallway access point', 'gen-ap');
  const tv = p.inRoom(lounge, 'On the wall', 'Lounge TV', 'gen-tv');
  const computer = p.inRoom(study, 'Desk', 'Study computer', 'gen-computer');

  p.cable(portEnd(box, 'fiber-1'), STREET, 'Yellow', 'STREET', 'fiber-single');
  p.cable(portEnd(router, 'wan-1'), portEnd(box, 'data-1'), 'Red', 'INTERNET');
  p.cable(portEnd(sw, 'up-1'), portEnd(router, 'lan-1'), 'Red', 'ROUTER');
  p.cable(portEnd(sw, 'lan-1'), portEnd(loungeAp, 'lan-1'), 'Yellow', 'LOUNGE WI-FI');
  p.cable(portEnd(sw, 'lan-2'), portEnd(hallAp, 'lan-1'), 'Yellow', 'HALL WI-FI');
  p.cable(portEnd(sw, 'lan-3'), portEnd(tv, 'lan-1'), 'Blue', 'LOUNGE TV');
  p.cable(portEnd(sw, 'lan-4'), portEnd(computer, 'lan-1'), 'Blue', 'STUDY');
  p.cable(portEnd(sw, 'lan-8'), portEnd(storage, 'lan-1'), 'Black', 'STORAGE');
  return p.ops;
}

function office(): Op[] {
  const p = packing();
  const [cupboard, reception, desks, meeting, outside] = ['Comms cupboard', 'Reception', 'Main office', 'Meeting room', 'Outside'].map(p.room);
  const cabinet = p.rack({ name: 'Wall cabinet', roomId: cupboard, kind: 'wall', units: 12, depth: 600 });
  const panel = p.inRack(cabinet, 12, 'Patch panel A', 'gen-panel-24');
  p.inRack(cabinet, 11, 'Cable tidy', 'gen-tidy-1u');
  const sw = p.inRack(cabinet, 10, 'Main switch', 'gen-switch-24-poe');
  p.inRack(cabinet, 8, 'Shelf', 'gen-shelf-1u');
  const box = p.inRack(cabinet, 8, 'Internet box', 'gen-modem-fiber', 34);
  const firewall = p.inRack(cabinet, 8, 'Firewall', 'gen-firewall', 240);
  const ups = p.inRack(cabinet, 1, 'Battery backup', 'gen-ups-2u');

  let jack = 0;
  /** A lead from the switch to the panel, and the cable in the wall from the back of the panel out to the device. */
  const run = (deviceId: string, colour: Colour): string => {
    const label = `A-${String(++jack).padStart(2, '0')}`;
    p.cable(portEnd(sw, `lan-${jack}`), portEnd(panel, `p-${jack}`), colour, label);
    p.cable(portEnd(panel, `p-${jack}`, 'back'), portEnd(deviceId, 'lan-1'), 'Blue', label);
    return deviceId;
  };
  run(p.inRoom(reception, 'Ceiling', 'Reception access point', 'gen-ap'), 'Yellow');
  run(p.inRoom(desks, 'Ceiling, middle of the room', 'Office access point', 'gen-ap'), 'Yellow');
  run(p.inRoom(outside, 'Above the front door', 'Front door camera', 'gen-camera'), 'Green');
  const phone = run(p.inRoom(reception, 'Front desk', 'Reception phone', 'gen-phone'), 'Grey');
  run(p.inRoom(meeting, 'Table', 'Meeting room phone', 'gen-phone'), 'Grey');
  run(p.inRoom(desks, 'Beside the door', 'Printer', 'gen-printer'), 'Grey');
  run(p.inRoom(meeting, 'On the wall', 'Meeting room screen', 'gen-tv'), 'Blue');
  run(p.inRoom(desks, 'First desk', 'Desk 1 computer', 'gen-computer'), 'Blue');
  run(p.inRoom(desks, 'Second desk', 'Desk 2 computer', 'gen-computer'), 'Blue');
  // This one plugs in through the phone on the same desk.
  p.cable(portEnd(phone, 'pc-1'), portEnd(p.inRoom(reception, 'Front desk', 'Reception computer', 'gen-computer'), 'lan-1'), 'Blue');

  p.cable(portEnd(box, 'fiber-1'), STREET, 'Yellow', 'STREET', 'fiber-single');
  p.cable(portEnd(firewall, 'wan-1'), portEnd(box, 'data-1'), 'Red', 'INTERNET');
  p.cable(portEnd(sw, 'lan-24'), portEnd(firewall, 'lan-1'), 'Red', 'FIREWALL');
  p.cable(portEnd(sw, 'lan-23'), portEnd(ups, 'net-1'), 'Black', 'BATTERY BACKUP');
  return p.ops;
}

/** The sample site with new ids all through it, so it can sit beside the original. */
function sample(about: About, at: string): Site {
  const site = demoSite();
  const fresh = new Map([
    ...site.rooms.map((x) => [x.id, newId('r')] as const), ...site.racks.map((x) => [x.id, newId('k')] as const),
    ...site.devices.map((x) => [x.id, newId('d')] as const), ...site.cables.map((x) => [x.id, newId('c')] as const),
  ]);
  const to = (id: string): string => fresh.get(id) ?? id;
  const end = (e: CableEnd): CableEnd => (e.type === 'port' ? { ...e, deviceId: to(e.deviceId) } : e);
  const place = (x: Place): Place => (x.type === 'rack' ? { ...x, rackId: to(x.rackId) } : { ...x, roomId: x.roomId && to(x.roomId) });
  return {
    ...site, ...about, id: newId('s'), createdAt: at, updatedAt: at,
    rooms: site.rooms.map((r) => ({ ...r, id: to(r.id) })),
    racks: site.racks.map((r) => ({ ...r, id: to(r.id), roomId: r.roomId && to(r.roomId) })),
    devices: site.devices.map((d) => ({ ...d, id: to(d.id), place: place(d.place) })),
    cables: site.cables.map((c) => ({ ...c, id: to(c.id), a: end(c.a), b: end(c.b) })),
  };
}

const NOTES: Record<'blank' | 'home' | 'office', string> = {
  blank: '',
  home: `${STARTING_POINT}\n\nLead colours: red is the internet side, yellow is Wi-Fi, blue is screens and computers, black is storage.`,
  office: `${STARTING_POINT}\n\nLead colours: red is the internet side, yellow is Wi-Fi, green is cameras, grey is phones and printers, blue is desks and screens, black is the battery backup.`,
};

/** A new site to start from, with ids of its own. */
export function starterSite(starter: Starter, about: About): Site {
  const at = nowIso();
  if (starter === 'sample') return sample(about, at);
  // Built with the same checks as any other change, so nothing can start out overlapping or plugged into thin air.
  return applyOps(makeSite({ ...about, notes: NOTES[starter], createdAt: at }), { blank, home, office }[starter](), at).site;
}

/** Builds a site again from nothing, so one that came out of a file gets the same checks as any other change. Throws an OpError when it doesn't add up. */
export function rebuildSite(from: Site, at: string = nowIso()): Site {
  const ops: Op[] = [
    ...Object.values(from.templates).map((template): Op => ({ op: 'template.put', template })),
    ...from.rooms.map((room): Op => ({ op: 'room.add', room })),
    ...from.racks.map((rack): Op => ({ op: 'rack.add', rack })),
    ...from.devices.map((device): Op => ({ op: 'device.add', device })),
    ...from.cables.map((cable): Op => ({ op: 'cable.add', cable })),
    ...from.photos.map((photo): Op => ({ op: 'photo.add', photo })),
  ];
  return { ...applyOps({ ...from, rooms: [], racks: [], templates: {}, devices: [], cables: [], photos: [] }, ops, at).site, version: 1 };
}
