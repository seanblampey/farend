// How the sample site came to be written down, by three made-up people over five weeks. Every line is worked out from real changes,
// so it is worded the way Farend words everything, and the last of them leaves exactly the site that is on the screen.
import { applyOps } from '../ops.ts';
import { describeOps } from '../ops.words.ts';
import { pastOf, type PastChange } from '../past-change.ts';
import type { Activity, Cable, Device, Op, Role, Site } from '../schema.ts';
import { demoSite } from './site.ts';

export const DEMO_PEOPLE: { id: string; name: string; role: Role }[] = [
  { id: 'tess', name: 'Tess Albury', role: 'admin' }, { id: 'marco', name: 'Marco Lund', role: 'editor' }, { id: 'jo', name: 'Jo Quist', role: 'editor' },
];
const [TESS, MARCO, JO] = DEMO_PEOPLE.map((p) => p.name);

/** What was different at first, until somebody put it right further on. */
const AT_FIRST: Record<string, Partial<Device>> = {
  core: { firmware: '7.0.25', ports: {} },
  storage: { place: { type: 'rack', rackId: 'rack-main', u: 6, side: 'front', offset: 0 } },
  ups: { notes: '' },
  'till-3': { name: 'Garden till' },
  music: { place: { type: 'room', roomId: 'room-taproom', spot: 'Behind the bar' } },
  'tank-control': { notes: '' },
  'cam-carpark': { status: 'confirmed', flag: '' },
};
/** Came later than the rest of their rack. */
const LATER = ['lte', 'blank-1', 'pack-ups'];

type Step = { ago: number; at: string; who: string; ops: Op[] };
const inOrder = (site: Site): Step[] => {
  const cables = (...ids: string[]): Op[] => ids.map((id) => ({ op: 'cable.add', cable: site.cables.find((c) => c.id === id) as Cable }));
  const leads = (start: RegExp): Op[] => cables(...site.cables.map((c) => c.id).filter((id) => start.test(id)));
  const add = (which: (d: Device) => boolean): Op[] => site.devices.filter(which).map((d) => ({ op: 'device.add', device: { ...d, ...AT_FIRST[d.id] } }));
  const inRack = (id: string) => (d: Device): boolean => d.place.type === 'rack' && d.place.rackId === id && !LATER.includes(d.id);
  const inRooms = (...rooms: string[]) => (d: Device): boolean => d.place.type === 'room' && rooms.includes(d.place.roomId ?? '');
  /** Makes these what they are now. */
  const fix = (id: string, ...what: (keyof Device)[]): Op => {
    const d = site.devices.find((x) => x.id === id) as Device;
    return { op: 'device.update', id, patch: Object.fromEntries(what.map((k) => [k, d[k]])) };
  };
  const port = (portId: string): Op => ({ op: 'port.update', deviceId: 'core', portId, patch: (site.devices.find((d) => d.id === 'core') as Device).ports[portId] });
  return [
    { ago: 36, at: '09:20', who: TESS, ops: [] },
    { ago: 36, at: '09:31', who: TESS, ops: site.rooms.map((room) => ({ op: 'room.add', room })) },
    { ago: 36, at: '09:44', who: TESS, ops: [{ op: 'rack.add', rack: site.racks[0] }] },
    { ago: 36, at: '11:15', who: TESS, ops: add(inRack('rack-main')) },
    { ago: 36, at: '14:10', who: TESS, ops: add(inRooms('room-taproom', 'room-brewhouse', 'room-cold', 'room-dock', 'room-carpark')) },
    { ago: 35, at: '10:05', who: TESS, ops: leads(/^(lead-core|run-a)-(?!13$)/) },
    { ago: 35, at: '10:52', who: TESS, ops: leads(/^(lead-core|run-a)-13$/).map((o) => (o.op === 'cable.add' ? { ...o, cable: { ...o.cable, status: 'confirmed', flag: '' } } : o)) },
    { ago: 35, at: '11:40', who: TESS, ops: [...add(inRooms('room-office')), ...leads(/^(lead-office-switch-(?!11$)|run-b-|desk-)/)] },
    { ago: 35, at: '15:20', who: TESS, ops: cables('nbn-street') },
    { ago: 35, at: '15:22', who: TESS, ops: cables('firewall-nbn') },
    { ago: 35, at: '15:27', who: TESS, ops: cables('core-firewall') },
    { ago: 35, at: '16:03', who: TESS, ops: cables('uplink-office', 'server-1', 'server-2', 'storage-1', 'recorder-1', 'ups-1') },
    { ago: 35, at: '16:40', who: TESS, ops: leads(/^power-(?!lte|pack)/) },
    { ago: 33, at: '08:50', who: TESS, ops: [{ op: 'rack.add', rack: site.racks[1] }] },
    { ago: 33, at: '09:35', who: TESS, ops: [...add(inRack('rack-pack')), ...add(inRooms('room-packaging'))] },
    { ago: 33, at: '10:18', who: TESS, ops: leads(/^(lead-pack|run-c)-/) },
    { ago: 33, at: '10:24', who: TESS, ops: cables('uplink-pack') },
    { ago: 31, at: '16:05', who: MARCO, ops: [fix('till-3', 'name')] },
    { ago: 31, at: '16:08', who: MARCO, ops: [fix('music', 'place')] },
    { ago: 28, at: '09:30', who: JO, ops: [fix('tank-control', 'notes')] },
    { ago: 24, at: '10:15', who: TESS, ops: [...add((d) => d.id === 'lte'), ...cables('firewall-lte')] },
    { ago: 24, at: '10:21', who: TESS, ops: cables('lte-aerial') },
    { ago: 24, at: '10:26', who: TESS, ops: cables('power-lte') },
    { ago: 20, at: '13:45', who: TESS, ops: [fix('core', 'firmware')] },
    { ago: 17, at: '07:55', who: JO, ops: [fix('cam-carpark', 'status', 'flag')] },
    { ago: 17, at: '08:02', who: JO, ops: ['lead-core-13', 'run-a-13'].map((id) => { const c = site.cables.find((x) => x.id === id) as Cable; return { op: 'cable.update', id, patch: { status: c.status, flag: c.flag } }; }) },
    { ago: 12, at: '11:00', who: TESS, ops: [port('lan-48')] },
    { ago: 9, at: '14:30', who: TESS, ops: [fix('storage', 'place')] },
    { ago: 9, at: '14:41', who: TESS, ops: add((d) => d.id === 'blank-1') },
    { ago: 6, at: '09:10', who: TESS, ops: cables('lead-office-switch-11') },
    { ago: 4, at: '10:25', who: TESS, ops: [...add((d) => d.id === 'pack-ups'), ...leads(/^power-pack/)] },
    { ago: 3, at: '15:50', who: TESS, ops: [fix('ups', 'notes')] },
    { ago: 1, at: '08:35', who: MARCO, ops: [port('lan-24')] },
  ];
};

/** The time on a wall clock here, that many days before `now`. */
function when(now: string, { ago, at }: Step): string {
  const d = new Date(now);
  d.setDate(d.getDate() - ago);
  d.setHours(...(at.split(':').map(Number) as [number, number]), 0, 0);
  return d.toISOString();
}

/** Newest first, as Farend keeps it, with the site they add up to and what it takes to go back on each. */
export function demoPast(now: string): { site: Site; history: Activity[]; changes: Map<number, PastChange> } {
  const whole = demoSite();
  let site: Site = { ...whole, rooms: [], racks: [], devices: [], cables: [], version: 1 };
  const changes = new Map<number, PastChange>();
  const history = inOrder(whole).map((step, i): Activity => {
    const before = site;
    if (step.ops.length) {
      const { site: after, undo } = applyOps(before, step.ops);
      site = after;
      changes.set(i + 1, pastOf(undo, after));
    }
    return { id: i + 1, siteId: site.id, at: when(now, step), who: step.who, text: step.ops.length ? describeOps(before, site, step.ops) : 'Started this site', version: site.version, canUndo: changes.has(i + 1) };
  });
  return { site, history: history.reverse(), changes };
}
