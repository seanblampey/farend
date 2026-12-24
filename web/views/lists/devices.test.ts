import { describe, expect, it } from 'vitest';
import { demoLive } from '../../../shared/demo/live.ts';
import { demoSite } from '../../../shared/demo/site.ts';
import { suggestions, type Suggestion } from '../../../shared/live.ts';
import { findModel } from '../../../shared/library/index.ts';
import { cord, device, siteOf } from '../../../shared/live/test-kit.ts';
import { emptyLive, makeCable, makeDevice, makeRack, portEnd } from '../../../shared/make.ts';
import { applyOps } from '../../../shared/ops.ts';
import type { Site } from '../../../shared/schema.ts';
import { EVERY_DEVICE, NOWHERE, confirmDevices, deviceRows, matchDevices, moveDevices, pluggedInto, rackDevices, removeDevices, siftDevices, watchDevices, type DeviceRow } from './devices.ts';

const site = demoSite();
const live = emptyLive(site.id);
const rows = deviceRows(site, live, []);
const row = (id: string, from = rows): DeviceRow => from.find((r) => r.id === id)!;
const names = (list: DeviceRow[]): string[] => list.map((r) => r.d.name);
const search = (q: string, s: Site = site): string[] => names(siftDevices(s, deviceRows(s, live, []), { ...EVERY_DEVICE, q }, matchDevices(s, live, q)).rows);

describe('what a device is plugged into', () => {
  const into = (id: string) => pluggedInto(site, site.devices.find((d) => d.id === id)!);
  it('follows its way to the internet through the panel', () => {
    expect(into('ap-taproom')).toEqual({ main: 'Core switch port 17', more: 'through Patch panel A port 17' });
    expect(into('core')).toEqual({ main: 'Firewall port LAN 1', more: '' });
    expect(into('pc-front').main).toBe('Front desk phone port PC');
  });
  it('says where the internet comes in', () => expect(into('nbn').main).toBe('Internet: Fibre to the premises, 250/100'));
  it('names the box in front of the main port, not the backup that comes straight in', () => {
    const two = siteOf([device('fw', 'firewall'), device('box', 'modem', { name: 'Fibre box' })], { cables: [cord('fw/wan-2', 'Internet: 4G'), cord('box/data-1', 'fw/wan-1'), cord('Internet: fibre', 'box/fiber-1')] });
    expect(pluggedInto(two, two.devices[0]).main).toMatch(/^Fibre box port /);
  });
  it('falls back on where the power comes from', () => {
    expect(into('pdu')).toEqual({ main: 'Battery backup outlet 1', more: '' });
    expect(into('pack-ups')).toEqual({ main: 'Wall socket beside the cabinet', more: '' });
  });
  it('says nothing about patch panels, shelves and things nobody has connected', () => {
    for (const id of ['panel-a', 'shelf-1']) expect(into(id)).toEqual({ main: '', more: '' });
    // It still feeds a switch, but what plugs into it isn't what it is plugged into.
    const { site: s } = applyOps(site, [{ op: 'cable.remove', id: 'power-pack-ups' }]);
    expect(pluggedInto(s, s.devices.find((d) => d.id === 'pack-ups')!)).toEqual({ main: '', more: '' });
  });
  it('says so when the trail stops at a panel', () => {
    const { site: s } = applyOps(site, [{ op: 'cable.remove', id: 'lead-core-17' }]);
    expect(pluggedInto(s, s.devices.find((d) => d.id === 'ap-taproom')!)).toEqual({ main: 'Stops at Patch panel A port 17', more: '' });
  });
});

describe('what there is to do', () => {
  it('starts with what people have said', () => {
    expect(row('cam-carpark').todo).toEqual([{ why: 'flagged', text: 'Drops out when it rains. Check the pole joint.' }]);
    expect(row('lte').todo).toEqual([{ why: 'confirm' }]);
    expect(row('core').todo).toEqual([]);
  });
  const say = (title: string, about: Suggestion['about'], tone: Suggestion['tone'], kind: Suggestion['kind'] = 'moved'): Suggestion => ({ id: title, kind, title, detail: '', because: [], confidence: 'certain', tone, ops: [], action: '', about });
  it('takes in what the network disagrees with, and gives every reason, the most pressing first', () => {
    const found = deviceRows(site, live, [
      say('Till 1 has moved', { type: 'device', id: 'till-1' }, 'look'), say('Till 1 is slow', { type: 'device', id: 'till-1' }, 'tidy'),
      say('Port 9 is slow', { type: 'port', deviceId: 'core', portId: 'lan-9' }, 'fault'), say('Car park camera has moved', { type: 'device', id: 'cam-carpark' }, 'look'),
      say('4G backup modem has moved', { type: 'device', id: 'lte' }, 'look'),
    ]);
    expect(row('till-1', found).todo).toEqual([{ why: 'finding', text: 'Till 1 has moved', fault: false }]);
    expect(row('core', found).todo).toEqual([{ why: 'finding', text: 'Port 9 is slow', fault: true }]);
    expect(row('cam-carpark', found).todo.map((t) => t.why)).toEqual(['flagged', 'finding']);
    expect(row('lte', found).todo.map((t) => t.why)).toEqual(['finding', 'confirm']);
  });
  it('says once that something has gone quiet, though the network says it too', () => {
    const now = demoLive(new Date().toISOString());
    const till = row('till-3', deviceRows(site, now, suggestions(site, now)));
    expect(till.todo.map((t) => t.why)).toEqual(['quiet']);
    const moved = say('Till 3 has moved', { type: 'device', id: 'till-3' }, 'look');
    expect(row('till-3', deviceRows(site, now, [say('Till 3 has stopped answering', { type: 'device', id: 'till-3' }, 'fault', 'quiet'), moved])).todo.map((t) => t.why)).toEqual(['quiet', 'finding']);
  });
});

describe('finding one', () => {
  it('takes names, rooms and addresses however they are typed', () => {
    expect(search('core')[0]).toBe('Core switch');
    expect(search('taproom')).toEqual(expect.arrayContaining(['Till 1', 'Taproom camera', 'Menu screen']));
    expect(search('10.20.0.117')).toEqual(['Taproom access point']);
    for (const mac of ['00:00:5e:00:53:01', '00-00-5E-00-53-01', '0000.5e00.5301', '00005E005301']) expect(search(mac)).toEqual(['Core switch']);
  });
  it('puts the best match first', () => expect(search('10.20.0.1')[0]).toBe('Firewall'));
  it('finds a device by one of its ports, but not everything with a port of that number', () => {
    expect(search('core 17')).toEqual(['Core switch']);
    expect(search('17').length).toBeLessThan(4);
  });
  it('knows the difference between nothing typed and nothing found', () => {
    expect(matchDevices(site, live, '  ')).toBeNull();
    expect(matchDevices(site, live, 'zzz')?.rank.size).toBe(0);
  });
});

describe('filters', () => {
  it('counts what each choice would leave', () => {
    const all = siftDevices(site, rows, EVERY_DEVICE, null);
    expect(all.rows).toHaveLength(47);
    expect(all.kinds.find((k) => k.value === 'camera')).toEqual({ value: 'camera', label: 'Cameras', count: 6 });
    expect(all.rooms.find((r) => r.label === 'Comms cupboard')?.count).toBe(16); // what is in its rack counts too
    expect(all.todo).toEqual([{ value: 'any', label: 'Everything to do', count: 3 }, { value: 'flagged', label: 'Flagged', count: 1 }, { value: 'confirm', label: 'To confirm', count: 2 }]);
    const cameras = siftDevices(site, rows, { ...EVERY_DEVICE, kind: 'camera' }, null);
    expect(cameras.rooms.find((r) => r.label === 'Comms cupboard')?.count).toBe(0);
    expect(cameras.kinds.find((k) => k.value === 'till')?.count).toBe(3); // still there to switch to
    expect(names(siftDevices(site, rows, { ...EVERY_DEVICE, kind: 'camera', todo: 'any' }, null).rows)).toEqual(['Car park camera']);
  });
  it('finds what there is to do for one reason, though something else is more pressing', () => {
    const { site: s } = applyOps(site, [{ op: 'device.update', id: 'till-1', patch: { status: 'to-confirm' } }]);
    const found = deviceRows(s, live, [{ id: 'x', kind: 'moved', title: 'Till 1 has moved', detail: '', because: [], confidence: 'certain', tone: 'look', ops: [], action: '', about: { type: 'device', id: 'till-1' } }]);
    const left = siftDevices(s, found, { ...EVERY_DEVICE, todo: 'confirm' }, null);
    expect(names(left.rows).sort()).toEqual(['4G backup modem', 'Packaging battery backup', 'Till 1']);
    expect(left.todo.map((o) => [o.value, o.count])).toEqual([['any', 4], ['flagged', 1], ['finding', 1], ['confirm', 3]]);
  });
  it('has nothing to offer when there is nothing to do, but never takes away what is chosen', () => {
    const done = rows.map((r) => ({ ...r, todo: [] }));
    expect(siftDevices(site, done, EVERY_DEVICE, null).todo).toEqual([]);
    expect(siftDevices(site, done, { ...EVERY_DEVICE, todo: 'confirm' }, null).todo).toEqual([{ value: 'any', label: 'Everything to do', count: 0 }, { value: 'confirm', label: 'To confirm', count: 0 }]);
  });
  it('offers a way to find things with no room', () => {
    const { site: s } = applyOps(site, [{ op: 'device.update', id: 'printer', patch: { place: { type: 'room', roomId: null, spot: '' } } }]);
    const out = siftDevices(s, deviceRows(s, live, []), { ...EVERY_DEVICE, room: NOWHERE }, null);
    expect(names(out.rows)).toEqual(['Office printer']);
    expect(out.rooms.at(-1)).toEqual({ value: NOWHERE, label: 'No room yet', count: 1 });
    expect(siftDevices(site, rows, EVERY_DEVICE, null).rooms.some((r) => r.value === NOWHERE)).toBe(false);
  });
});

describe('changing several at once', () => {
  const some = (...ids: string[]) => ids.map((id) => row(id));
  it('leaves alone what is already right', () => {
    expect(confirmDevices(some('core', 'lte', 'cam-carpark'))).toMatchObject({ said: '2 devices confirmed', ops: [{ id: 'lte' }, { id: 'cam-carpark', patch: { status: 'confirmed', flag: '' } }] });
    expect(confirmDevices(some('core')).ops).toEqual([]);
    expect(moveDevices(some('till-1', 'printer'), { id: 'room-taproom', name: 'Taproom' })).toMatchObject({ said: '1 device moved to Taproom', ops: [{ id: 'printer' }] });
  });
  it('goes into a rack in one change, from whatever room it came with', () => {
    const inRoom = { type: 'room', roomId: 'office', spot: 'Under the desk' } as const;
    const [main, other] = [makeRack({ id: 'main', name: 'Main rack', units: 4 }), makeRack({ id: 'other', name: 'Second rack' })];
    const s = siteOf([...[1, 2, 3].map((n) => device(`sw-${n}`, 'switch', { name: `Switch ${n}`, templateId: 'gen-switch-24', place: inRoom })), device('ups', 'ups', { name: 'Battery', templateId: 'gen-ups-2u', place: inRoom })],
      { rooms: [{ id: 'office', name: 'Office' }], racks: [main, other] });
    const all = (now: Site) => deviceRows(now, live, []);
    const first = rackDevices(s, all(s), main);
    expect(first.said).toBe('3 devices put in Main rack. 1 didn’t fit');
    const { site: after, undo } = applyOps(s, first.ops);
    expect(after.devices.map((d) => (d.place.type === 'rack' ? d.place.u : d.place.spot))).toEqual([4, 3, 2, 'Under the desk']);
    expect(applyOps(after, undo).site.devices).toEqual(s.devices);
    // Again, now that there is no room for the last one, and what is in there stays where it is.
    expect(rackDevices(after, all(after), main)).toMatchObject({ ops: [], nothing: 'There is no room for it in Main rack' });
    expect(rackDevices(after, all(after).slice(0, 3), main)).toMatchObject({ ops: [], nothing: 'They are all in Main rack already' });
    expect(rackDevices(after, all(after), other).said).toBe('4 devices put in Second rack');
  });
  it('only watches what can go quiet', () => {
    expect(watchDevices(some('panel-a', 'printer', 'core'), true)).toMatchObject({ said: 'Watching 1 device', ops: [{ id: 'printer', patch: { watch: true } }] });
    expect(watchDevices(some('panel-a', 'printer', 'core'), false)).toMatchObject({ said: 'No longer watching 1 device', ops: [{ id: 'core' }] });
  });
  it('takes in a power strip only when it has a network port to answer on', () => {
    const template = findModel('APC', 'AP7920B')!;
    const smart = applyOps(site, [{ op: 'template.put', template }, { op: 'device.update', id: 'pdu', patch: { templateId: template.id } }]).site;
    const [plain, networked] = [row('pdu'), row('pdu', deviceRows(smart, live, []))];
    expect([plain.now, networked.now]).toEqual([null, 'unknown']);
    expect(watchDevices([plain], true).ops).toEqual([]);
    expect(watchDevices([networked], true)).toMatchObject({ said: 'Watching 1 device', ops: [{ id: 'pdu', patch: { watch: true } }] });
  });
  it('is one change that can be undone, and says how many cables go too', () => {
    const { ops, said } = removeDevices(site, some('till-1', 'till-2', 'ap-taproom', 'shelf-1'));
    expect(said).toBe('4 devices and 3 cables removed');
    const done = applyOps(site, ops);
    expect(done.site.devices).toHaveLength(43);
    const back = applyOps(done.site, done.undo).site;
    expect([back.devices.length, back.cables.length]).toEqual([47, site.cables.length]);
  });
  it('counts a cable between two of them once', () => {
    expect(removeDevices(site, some('ups', 'pdu')).said).toBe('2 devices and 11 cables removed');
  });
});

it('fills a rack from thousands of devices without a wait', () => {
  const s = siteOf(Array.from({ length: 5000 }, (_, i) => device(`d${i}`, i % 2 ? 'switch' : 'router', { name: `Box ${i}` })), { racks: [makeRack({ id: 'main', name: 'Main rack', units: 48 })] });
  const start = performance.now();
  const { said } = rackDevices(s, deviceRows(s, live, []), s.racks[0]);
  expect(performance.now() - start).toBeLessThan(2000);
  expect(said).toMatch(/^\d+ devices (?:and \d+ shelves )?put in Main rack\. 4,\d+ didn’t fit$/);
});

it('stays quick with 5,000 devices', () => {
  const [sw] = site.devices.filter((d) => d.id === 'core');
  const devices = Array.from({ length: 5000 }, (_, i) => makeDevice({ id: `d${i}`, name: `Till ${i}`, templateId: 'gen-till', kind: 'till', place: { type: 'room', roomId: site.rooms[i % 8].id, spot: '' }, ip: `10.20.${i >> 8}.${i & 255}` }));
  const big: Site = { ...site, id: 'big', devices: [sw, ...devices], cables: devices.slice(0, 48).map((d, i) => makeCable({ id: `c${i}`, a: portEnd('core', `lan-${i + 1}`), b: portEnd(d.id, 'lan-1') })) };
  const start = performance.now();
  const all = deviceRows(big, live, []);
  siftDevices(big, all, { ...EVERY_DEVICE, q: 'till 49' }, matchDevices(big, live, 'till 49'));
  expect(performance.now() - start).toBeLessThan(1500); // the first search gathers every word; later ones are far quicker
});
