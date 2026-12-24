// The sentences in History, read as somebody would who opens it next month. Undo says them too, and its own change is written down in the same words.
import { describe, expect, it } from 'vitest';
import { demoSite } from './demo/site.ts';
import { portsOf } from './faceplate.ts';
import { LIBRARY } from './library/index.ts';
import { dice } from './live/muddle.ts';
import { lookup, templateOf } from './lookup.ts';
import { makeCable, makeDevice, makePhoto, makeRack, makeRoom, placeEnd, portEnd } from './make.ts';
import { applyOps } from './ops.ts';
import { describeOps } from './ops.words.ts';
import type { DevicePatch, Op, PhotoOn, Place, PortNote, Site } from './schema.ts';

const sample = demoSite();
const there = lookup(sample);
/** What History says about these changes, and about taking them back. */
const say = (ops: Op[], site = sample): [string, string] => {
  const done = applyOps(site, ops);
  return [describeOps(site, done.site, ops), describeOps(done.site, applyOps(done.site, done.undo).site, done.undo)];
};
const after = (ops: Op[], site = sample): Site => applyOps(site, ops).site;

const roomId = (name: string): string => sample.rooms.find((r) => r.name === name)?.id ?? expect.fail(`no room called ${name}`);
const update = (id: string, patch: DevicePatch): Op => ({ op: 'device.update', id, patch });
const toRoom = (id: string | null, spot = ''): Place => ({ type: 'room', roomId: id, spot });
const toRack = (rackId: string, u: number, side: 'front' | 'rear' = 'front'): Place => ({ type: 'rack', rackId, u, offset: 0, side });
const port = (deviceId: string, portId: string, patch: Partial<PortNote>): Op => ({ op: 'port.update', deviceId, portId, patch });
const loft: Op = { op: 'room.add', room: makeRoom('Loft', 'loft') };
const till = makeDevice({ id: 'till-9', name: 'Till 9', kind: 'till', templateId: there.device.get('till-1')!.templateId, place: toRoom(roomId('Taproom'), 'Side window') });
const itsLead: Op = { op: 'cable.add', cable: makeCable({ id: 'lead-9', a: portEnd('core', 'lan-30'), b: portEnd('till-9', 'lan-1') }) };

describe('rooms', () => {
  it('have their own words, alone and among other changes', () => {
    expect(say([loft])).toEqual(['Added the room Loft', 'Removed the room Loft']);
    expect(say(['Loft', 'Shed', 'Cellar'].map((n) => ({ op: 'room.add', room: makeRoom(n) })))).toEqual(['Added 3 rooms', 'Removed 3 rooms']);
    expect(say([{ op: 'room.update', id: roomId('Office'), patch: { name: 'Front office' } }])).toEqual(['Renamed the room Office to Front office', 'Renamed the room Front office to Office']);
    expect(say(['Office', 'Taproom'].map((n) => ({ op: 'room.update', id: roomId(n), patch: { name: `${n} 2` } })))).toEqual(['Renamed 2 rooms', 'Renamed 2 rooms']);
    expect(say([{ op: 'room.update', id: roomId('Office'), patch: { name: 'Den' } }, { op: 'site.update', patch: { name: 'Elsewhere' } }])[0]).toBe('Renamed the room Office and changed the site details');
  });
  it('that come back say what went back into them', () => {
    expect(say([{ op: 'room.remove', id: roomId('Office') }])).toEqual(['Removed the room Office', 'Added the room Office and put 7 devices in it']);
    expect(say([{ op: 'room.remove', id: roomId('Packaging hall') }])[1]).toBe('Added the room Packaging hall and put Packaging cabinet and 4 devices in it');
    expect(say(['Comms cupboard', 'Office'].map((n) => ({ op: 'room.remove', id: roomId(n) })))).toEqual(['Removed 2 rooms', 'Added 2 rooms, and moved Main rack and 7 devices']);
  });
  it('that are new say what was put in them', () => {
    expect(say([loft, update('till-1', { place: toRoom('loft') })])).toEqual(['Added the room Loft and put Till 1 in it', 'Moved Till 1 and removed the room Loft']);
    expect(say([loft, { op: 'rack.update', id: 'rack-main', patch: { roomId: 'loft' } }])[0]).toBe('Added the room Loft and put Main rack in it');
    expect(say([loft, { op: 'device.add', device: { ...till, place: toRoom('loft') } }])).toEqual(['Added Till 9 and the room Loft', 'Removed Till 9 and the room Loft']);
    expect(say([loft, update('till-1', { notes: 'x' })])[0]).toBe('Added the room Loft and changed Till 1');
  });
});

describe('racks', () => {
  it('are called by their names', () => {
    expect(say([{ op: 'rack.update', id: 'rack-main', patch: { name: 'Comms rack', order: 2 } }])).toEqual(['Renamed Main rack to Comms rack', 'Renamed Comms rack to Main rack']);
    expect(say([{ op: 'rack.update', id: 'rack-main', patch: { units: 27 } }])).toEqual(['Made Main rack 27 units tall', 'Made Main rack 24 units tall']);
    expect(say([{ op: 'rack.update', id: 'rack-main', patch: { roomId: null } }])).toEqual(['Moved Main rack out of Comms cupboard', 'Moved Main rack to Comms cupboard']);
    expect(say([{ op: 'rack.update', id: 'rack-main', patch: { notes: 'Key in the top drawer' } }])[0]).toBe('Changed the notes on Main rack');
    expect(say([{ op: 'rack.update', id: 'rack-main', patch: { depth: 450, kind: 'open' } }])[0]).toBe('Changed the kind and depth of Main rack');
    expect(say([{ op: 'rack.update', id: 'rack-main', patch: { depth: 450 } }])[0]).toBe('Set the depth of Main rack to 45 cm');
    expect(say([loft, { op: 'rack.add', rack: makeRack({ name: 'Spare rack', roomId: 'loft' }) }])).toEqual(['Added Spare rack and the room Loft', 'Removed Spare rack and the room Loft']);
  });
  it('say nothing about the numbers that keep them in their row', () => {
    const order = (id: string, n: number): Op => ({ op: 'rack.update', id, patch: { order: n } });
    expect(say([{ op: 'rack.add', rack: makeRack({ name: 'Spare rack', order: 1 }) }, order('rack-pack', 2)])).toEqual(['Added Spare rack', 'Removed Spare rack']);
    expect(say([order('rack-main', 1), order('rack-pack', 0)])[0]).toBe('Changed the order of the racks');
    expect(say([order('rack-main', 5)])[0]).toBe('Changed the order of the racks');
  });
  it('that come back get their gear back', () => {
    expect(say([{ op: 'photo.add', photo: makePhoto({ on: { type: 'rack', rackId: 'rack-main' }, width: 9, height: 9 }) }])[0]).toBe('Added a photo of Main rack');
    const pictured = after([{ op: 'photo.add', photo: makePhoto({ on: { type: 'rack', rackId: 'rack-main' }, width: 9, height: 9 }) }]);
    expect(say([{ op: 'rack.remove', id: 'rack-main' }], pictured)).toEqual(['Removed Main rack', 'Added Main rack and put 16 devices in it']);
  });
  it('that were filled in one go are emptied in one go', () => {
    const shelf = makeDevice({ name: 'Shelf', kind: 'shelf', templateId: sample.devices.find((d) => d.kind === 'shelf')!.templateId, place: toRack('new', 1) });
    const bare = after([{ op: 'rack.add', rack: makeRack({ id: 'new', name: 'New rack', units: 9 }) }]);
    const fill: Op[] = [{ op: 'rack.update', id: 'new', patch: { units: 12 } }, { op: 'device.add', device: shelf }, update('till-1', { place: toRack('new', 1) }), update('core', { place: toRack('new', 10) })];
    expect(say(fill, bare)).toEqual(['Put 2 devices in New rack and made it 12 units tall', 'Moved 2 devices out of New rack and made it 9 units tall']);
  });
});

describe('devices', () => {
  it('say where they went', () => {
    expect(say([update('recorder', { place: toRoom(roomId('Office'), 'Under the desk') })])).toEqual(['Moved Camera recorder to Office, under the desk', 'Moved Camera recorder to unit 14 of Main rack']);
    expect(say([update('recorder', { place: toRoom(null) })])[0]).toBe('Moved Camera recorder out of Main rack');
    expect(say([update('till-1', { place: toRoom(null) })])[0]).toBe('Moved Till 1 out of Taproom');
    expect(say([update('till-1', { place: toRoom(null, 'Shed') })])[0]).toBe('Moved Till 1 to Shed');
    expect(say(['till-1', 'printer', 'recorder'].map((id) => update(id, { place: toRoom(roomId('Brewhouse')) })))).toEqual(['Moved 3 devices to Brewhouse', 'Moved 3 devices']);
  });
  it('that are new say what they are plugged into', () => {
    expect(say([{ op: 'device.add', device: till }, itsLead])).toEqual(['Added Till 9 and connected it to Core switch port 30', 'Removed Till 9 and its cable']);
    expect(say([loft, { op: 'device.add', device: { ...till, place: toRoom('loft') } }, itsLead])[0]).toBe('Added Till 9, its cable and the room Loft');
  });
  it('that are gone took their cables with them', () => {
    expect(say([{ op: 'device.remove', id: 'core' }])).toEqual(['Removed Core switch and its 25 cables', 'Added Core switch and its 25 cables']);
    expect(say([{ op: 'device.remove', id: 'till-1' }])).toEqual(['Removed Till 1 and its cable', 'Added Till 1 and connected it to Patch panel A port 1']);
    expect(say(['till-1', 'till-2', 'printer'].map((id) => ({ op: 'device.remove', id })))).toEqual(['Removed 3 devices and 3 cables', 'Added 3 devices and 3 cables']);
    expect(say([{ op: 'cable.remove', id: 'lead-core-17' }, { op: 'device.remove', id: 'till-1' }])[0]).toBe('Removed Till 1 and 2 cables');
  });
  it('with a shelf under them are told without it, but a shelf counts among several', () => {
    const shelf: Op = { op: 'device.add', device: makeDevice({ name: 'Shelf', kind: 'shelf', templateId: sample.devices.find((d) => d.kind === 'shelf')!.templateId, place: toRoom(null) }) };
    expect(say([shelf, { op: 'device.add', device: till }])).toEqual(['Added Till 9', 'Removed Till 9']);
    expect(say([shelf, { op: 'device.add', device: till }, { op: 'device.add', device: { ...till, id: 'till-10', name: 'Till 10' } }])).toEqual(['Added 3 devices', 'Removed 3 devices']);
  });
  it('say what they turned out to be', () => {
    const model = LIBRARY.find((t) => t.id === 'gen-switch-48-poe')!;
    expect(say([{ op: 'template.put', template: model }, update('till-1', { templateId: there.device.get('menu-screen')!.templateId })])[0]).toBe('Changed the equipment type of Till 1 to Screen');
  });
  it('are only confirmed or flagged when that is all that was done', () => {
    expect(say([update('till-1', { status: 'flagged', flag: 'Screen flickers' })])).toEqual(['Flagged Till 1: Screen flickers', 'Confirmed Till 1']);
    expect(say([update('lte', { status: 'confirmed', flag: '' })])).toEqual(['Confirmed 4G backup modem', 'Marked 4G backup modem as still to confirm']);
    expect(say([update('till-1', { status: 'confirmed', ip: '10.20.0.9' })])[0]).toBe('Set the address of Till 1 to 10.20.0.9');
    expect(say(['till-1', 'till-2'].map((id) => update(id, { status: 'flagged', flag: 'Old model' })))[0]).toBe('Flagged 2 devices: Old model');
  });
  it('say what was written down about them', () => {
    expect(say([update('till-1', { ip: '10.20.0.9' })])).toEqual(['Set the address of Till 1 to 10.20.0.9', 'Set the address of Till 1 to 10.20.0.131']);
    expect(say([update('till-1', { asset: '1042' })])).toEqual(['Set the asset number of Till 1 to 1042', 'Cleared the asset number of Till 1']);
    expect(say([update('till-1', { notes: 'The key is with Priya' })])).toEqual(['Changed the notes on Till 1', 'Cleared the notes on Till 1']);
    expect(say([update('till-1', { ip: '10.20.0.9', mac: '00:00:5e:00:53:99', hostname: 'pos-1' })])[0]).toBe('Changed the address, MAC and network name of Till 1');
    expect(say([update('till-1', { firmware: '7'.repeat(100) })])[0]).toBe('Changed the firmware of Till 1');
    expect(say([update('till-1', { kind: 'tv' })])[0]).toBe('Set the kind of Till 1 to TV or streamer');
  });
  it('leave out what was sent along but had not changed', () => {
    const { ip, mac, notes } = there.device.get('till-1')!;
    expect(say([update('till-1', { ip, mac, notes, serial: 'SN-5' })])[0]).toBe('Set the serial number of Till 1 to SN-5');
    expect(say([update('till-1', { ip })])[0]).toBe('Changed Till 1');
  });
  it('go on watch and come off it', () => {
    expect(say([update('till-1', { watch: false })])).toEqual(['Took Till 1 off watch', 'Put Till 1 on watch']);
    expect(say(['till-1', 'till-2'].map((id) => update(id, { watch: false })))[0]).toBe('Took 2 devices off watch');
  });
});

describe('ports', () => {
  it('sound like ports, even when there is only one', () => {
    expect(say([port('till-1', 'lan-1', { note: 'Loose clip' })])).toEqual(['Changed the note on the port on Till 1', 'Cleared the note on the port on Till 1']);
    expect(say([port('core', 'lan-17', { vlan: '20' })])[0]).toBe('Set the VLAN of Core switch port 17 to 20');
    expect(say([port('core', 'lan-30', { off: true })])).toEqual(['Marked Core switch port 30 as turned off', 'Marked Core switch port 30 as turned on']);
    const power = [...portsOf(templateOf(sample, there.device.get('ups')!)).values()].find((p) => p.kind === 'inlet')!;
    expect(say([port('ups', power.id, { note: 'From the grey box' })])[0]).toBe('Changed the note on the power inlet on Battery backup');
    expect(say([1, 2, 3].map((n) => port('core', `lan-${n}`, { vlan: '20' })))[0]).toBe('Set the VLAN of 3 ports to 20');
    expect(say([1, 2, 3].map((n) => port('core', `lan-${n}`, { vlan: `${n}0` })))[0]).toBe('Changed the VLAN of 3 ports');
    expect(say([port('core', 'lan-1', { vlan: '20' }), port('core', 'lan-2', { note: 'x' })])[0]).toBe('Changed 2 ports');
  });
  it('are called by their number when they get a name', () => {
    expect(say([port('core', 'lan-17', { label: 'Bar TV' })])).toEqual(['Labelled Core switch port 17 as Bar TV', 'Took the label Bar TV off Core switch port 17']);
    expect(say([port('till-1', 'lan-1', { label: 'Pay desk' })])).toEqual(['Labelled the port on Till 1 as Pay desk', 'Took the label Pay desk off the port on Till 1']);
  });
});

it('the site’s own details are named', () => {
  expect(say([{ op: 'site.update', patch: { address: '1 High Street' } }])[0]).toBe('Set the address of the site to 1 High Street');
  expect(say([{ op: 'site.update', patch: { notes: 'Ring first' } }])[0]).toBe('Changed the notes on the site');
});

describe('cables', () => {
  const set = (id: string, patch: Extract<Op, { op: 'cable.update' }>['patch']): Op => ({ op: 'cable.update', id, patch });
  const [lead, till9] = ['lead-core-17', after([{ op: 'device.add', device: till }])];
  it('do not sound as if one end had turned into the other', () => {
    expect(say([{ op: 'cable.update', id: lead, patch: { label: 'A-99' } }])[0]).toBe('Labelled the cable between Core switch port 17 and Patch panel A port 17 as A-99');
    expect(say([{ op: 'cable.update', id: lead, patch: { label: '' } }])[0]).toBe(`Took the label ${there.cable.get(lead)!.label} off the cable between Core switch port 17 and Patch panel A port 17`);
    expect(say([{ op: 'cable.update', id: lead, patch: { status: 'confirmed', flag: '' } }])[0]).toBe('Confirmed the cable between Core switch port 17 and Patch panel A port 17');
    expect(say([{ op: 'cable.update', id: lead, patch: { status: 'flagged', flag: 'Clip broken' } }])[0]).toBe('Flagged the cable between Core switch port 17 and Patch panel A port 17: Clip broken');
  });
  it('say what was written down about them, and the same for several in one go', () => {
    const ids = sample.cables.filter((c) => c.color !== '#7a4fbf').slice(0, 12).map((c) => c.id);
    const it = 'the cable between Core switch port 17 and Patch panel A port 17';
    expect(say([set(lead, { color: '#7a4fbf' })])[0]).toBe(`Set the colour of ${it} to purple`);
    expect(say([set(lead, { color: '#4caf50' })])[0]).toBe(`Set the colour of ${it} to green`); // a shade of NetBox's own
    expect(say([set(lead, { meters: 2.5 })])[0]).toBe(`Set the length of ${it} to 2.5 m`);
    expect(say([set(lead, { kind: 'cat6a', color: '#7a4fbf' })])[0]).toBe(`Changed the type and colour of ${it}`);
    expect(say([set(lead, { kind: 'fiber-multi' })])[0]).toBe(`Set the type of ${it} to fibre, multi-mode`);
    expect(say([set(lead, { kind: 'unknown' })])).toEqual([`Cleared the type of ${it}`, `Set the type of ${it} to Cat 6`]);
    expect(say([set(lead, { color: null })])).toEqual([`Cleared the colour of ${it}`, `Set the colour of ${it} to yellow`]);
    expect(say(ids.map((id) => set(id, { color: '#7a4fbf' })))).toEqual(['Set the colour of 12 cables to purple', 'Changed the colour of 12 cables']);
    expect(say(ids.map((id) => set(id, { status: 'flagged', flag: 'Check these' })))[0]).toBe('Flagged 12 cables: Check these');
  });
  it('go to the internet, whichever way round they were written down', () => {
    const [out, there] = [{ type: 'internet' as const, text: 'Street fibre' }, portEnd('till-9', 'lan-1')];
    for (const [a, b] of [[out, there], [there, out]]) {
      const cable = makeCable({ id: 'street', a, b });
      expect(say([{ op: 'cable.add', cable }], till9)).toEqual(['Connected Till 9 to the internet (Street fibre)', 'Unplugged Till 9 from the internet (Street fibre)']);
      expect(say([set('street', { notes: 'x' })], after([{ op: 'cable.add', cable }], till9))[0]).toBe('Changed the notes on the cable between Till 9 and the internet (Street fibre)');
    }
    expect(say([{ op: 'cable.add', cable: makeCable({ a: there, b: { ...out, text: 'Internet' } }) }], till9)[0]).toBe('Connected Till 9 to the internet');
  });
  it('that moved say from where to where', () => {
    expect(say([{ op: 'cable.update', id: lead, patch: { b: portEnd('till-9', 'lan-1') } }], till9)).toEqual([
      'Connected Core switch port 17 to Till 9 instead of Patch panel A port 17', 'Connected Core switch port 17 to Patch panel A port 17 instead of Till 9']);
    // The network found it somewhere else, so it has to be checked again. Taking that back brings 'confirmed' with it.
    expect(say([{ op: 'cable.update', id: lead, patch: { a: portEnd('core', 'lan-30'), status: 'to-confirm' } }])).toEqual([
      'Connected Patch panel A port 17 to Core switch port 30 instead of Core switch port 17', 'Connected Patch panel A port 17 to Core switch port 17 instead of Core switch port 30']);
    expect(say([{ op: 'cable.update', id: lead, patch: { a: portEnd('core', 'lan-30'), b: placeEnd('Wall') } }])[0]).toBe('Connected Core switch port 30 to Wall instead of Core switch port 17 to Patch panel A port 17');
  });
});

it('photos say what they are of', () => {
  const on: [PhotoOn, string][] = [
    [{ type: 'site' }, 'the site'], [{ type: 'device', deviceId: 'core' }, 'Core switch'], [{ type: 'port', deviceId: 'core', portId: 'lan-17' }, 'Core switch port 17'],
    [{ type: 'port', deviceId: 'till-1', portId: 'lan-1' }, 'the port on Till 1'], [{ type: 'cable', cableId: 'lead-core-17' }, 'the cable between Core switch port 17 and Patch panel A port 17'],
  ];
  for (const [subject, words] of on) {
    const photo = makePhoto({ id: 'pic', on: subject, width: 9, height: 9 });
    expect(say([{ op: 'photo.add', photo }])).toEqual([`Added a photo of ${words}`, `Removed a photo of ${words}`]);
    expect(say([{ op: 'photo.update', id: 'pic', patch: { caption: 'Before the tidy-up' } }], after([{ op: 'photo.add', photo }]))[0]).toBe(`Changed the caption on a photo of ${words}`);
  }
});

describe('several sorts of change at once', () => {
  it('read as one sentence', () => {
    const more: Op = { op: 'device.add', device: { ...till, id: 'till-10', name: 'Till 10' } };
    expect(say([{ op: 'device.add', device: till }, update('core', { notes: 'x' }), { op: 'cable.remove', id: 'lead-core-17' }])[0]).toBe('Added Till 9, changed Core switch and removed 1 cable');
    expect(say([{ op: 'device.add', device: till }, more, itsLead, port('core', 'lan-30', { vlan: '20' }), port('core', 'lan-17', { vlan: '20' }), { op: 'cable.update', id: 'lead-core-17', patch: { label: 'A-99' } }])).toEqual([
      'Added 2 devices and 1 cable, and changed 1 cable and 2 ports', 'Changed 1 cable and 2 ports, and removed 2 devices and 1 cable']);
    expect(say([loft, { op: 'device.add', device: till }, more, itsLead, { op: 'rack.remove', id: 'rack-pack' }, { op: 'device.remove', id: 'printer' }])[0]).toBe('Added 2 devices, 1 cable and the room Loft, and removed Packaging cabinet, Office printer and its cable');
  });

  /** One change of any sort to what was there to begin with. */
  const makers: ((s: Site, d: ReturnType<typeof dice>) => Op)[] = [
    (_, d) => ({ op: 'site.update', patch: d.pick([{ name: 'Elsewhere' }, { address: '1 High Street' }]) }),
    (_, d) => ({ op: 'room.add', room: makeRoom(d.pick(['Loft', 'Shed', 'Cellar'])) }),
    (s, d) => ({ op: 'room.update', id: d.pick(s.rooms).id, patch: { name: d.pick(['Den', 'Back room']) } }),
    (s, d) => ({ op: 'room.remove', id: d.pick(s.rooms).id }),
    (s, d) => ({ op: 'rack.add', rack: makeRack({ name: d.pick(['Spare rack', 'Wall cabinet 2']), roomId: d.pick(s.rooms).id }) }),
    (s, d) => ({ op: 'rack.update', id: d.pick(s.racks).id, patch: d.pick([{ name: 'Comms rack' }, { units: 42 }, { roomId: null }, { roomId: d.pick(s.rooms).id }, { order: 4 }, { notes: 'x' }]) }),
    (s, d) => ({ op: 'rack.remove', id: d.pick(s.racks).id }),
    (s, d) => ({ op: 'template.put', template: d.pick(Object.values(s.templates)) }),
    (_, d) => ({ op: 'device.add', device: { ...till, id: `new-${d.under(1e6)}`, name: d.pick(['Till 9', 'Till 10']) } }),
    (s, d) => update(d.pick(s.devices).id, d.pick<DevicePatch>([{ name: 'New name' }, { ip: '10.20.0.9' }, { place: toRoom(d.pick(s.rooms).id, d.pick(['', 'By the door'])) }, { place: toRoom(null) }, { status: 'confirmed', flag: '' }, { status: 'flagged', flag: 'x' }, { status: 'to-confirm' }])),
    (s, d) => ({ op: 'device.remove', id: d.pick(s.devices).id }),
    (s, d) => { const at = d.pick(s.devices.filter((x) => portsOf(templateOf(s, x)).size)); return port(at.id, d.pick([...portsOf(templateOf(s, at)).keys()]), d.pick([{ label: 'Bar TV' }, { label: '' }, { vlan: '20' }, { off: true }])); },
    (_, d) => ({ op: 'cable.add', cable: makeCable({ a: portEnd('core', `lan-${1 + d.under(48)}`), b: placeEnd('Wall jack') }) }),
    (s, d) => ({ op: 'cable.update', id: d.pick(s.cables).id, patch: d.pick([{ label: 'X-1' }, { status: 'confirmed' as const }, { b: placeEnd('Wall jack') }, { a: portEnd('core', `lan-${1 + d.under(48)}`) }]) }),
    (s, d) => ({ op: 'cable.remove', id: d.pick(s.cables).id }),
    (s, d) => ({ op: 'photo.add', photo: makePhoto({ on: d.pick<PhotoOn>([{ type: 'site' }, { type: 'device', deviceId: d.pick(s.devices).id }, { type: 'rack', rackId: d.pick(s.racks).id }]), width: 9, height: 9 }) }),
    (s, d) => ({ op: 'photo.update', id: d.pick(s.photos).id, patch: { caption: 'x' } }),
    (s, d) => ({ op: 'photo.remove', id: d.pick(s.photos).id }),
  ];
  it('always say something that makes sense', () => {
    const pictured = after([0, 1, 2].map((i) => ({ op: 'photo.add', photo: makePhoto({ on: { type: 'device', deviceId: sample.devices[i].id }, width: 9, height: 9 }) })));
    const heard = new Set<string>();
    for (let seed = 1; seed <= 3000; seed++) {
      const d = dice(seed);
      let site = pictured;
      const ops: Op[] = [];
      for (let i = 1 + d.under(5); i > 0; i--) {
        const op = d.pick(makers)(pictured, d);
        try { site = after([op], site); ops.push(op); } catch { /* refused, because the one before took it away or put something in its place */ }
      }
      if (!ops.length) continue;
      for (const words of say(ops, pictured)) {
        const what = `seed ${seed}: ${words}\n${JSON.stringify(ops)}`;
        expect(words, what).toMatch(/^[A-Z].*\S$/);
        expect(words, what).not.toMatch(/undefined|null|NaN|object|  | ,|\ban? (device|rack|room)\b|Made some changes|\b1 (devices|cables|ports|racks|rooms|photos)\b/);
        if (ops.some((o) => o.op.startsWith('room.'))) expect(words, what).toMatch(/\brooms?\b/);
        heard.add(words.replace(/\d+/g, '#'));
      }
    }
    expect(heard.size).toBeGreaterThan(1000);
  });
});
