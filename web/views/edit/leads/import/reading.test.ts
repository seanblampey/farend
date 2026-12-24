import { describe, expect, it } from 'vitest';
import { cablesToCsv, devicesToCsv, gridOf } from '../../../../../shared/csv.ts';
import { demoSite } from '../../../../../shared/demo/site.ts';
import { applyOps } from '../../../../../shared/ops.ts';
import type { Op } from '../../../../../shared/schema.ts';
import { didDo, readSheet, tally, willDo, willHappen } from './reading.ts';

const site = demoSite();
const rows = (...all: string[]): string => all.join('\n');

describe('a list of cables', () => {
  const r = readSheet(site, rows(
    'From device,From port,To device,To port,Label,Colour,To place,Fitted by',
    'Core switch,19,Patch panel A,19,A-19,Green,,Kim',
    'Patch panel A,19 back,Bar TV,,A-19,Blue,Taproom,Kim',
    'Core switch,17,Bar TV,,,Blue,,Kim',
    'Core switch,99,Bar fridge,,,Blue,,Kim',
    'Patch panel C,12 back,,,,Grey,Forklift charger,Kim',
  ));
  it('lists the leads with the names they will have', () => {
    expect(r.leads).toHaveLength(3);
    expect(r.leads[0]).toMatchObject({ a: { name: 'Core switch', port: '19', back: false }, b: { name: 'Patch panel A', port: '19' }, color: '#2e9b57', label: 'A-19' });
    expect(r.leads[1]).toMatchObject({ a: { name: 'Patch panel A', back: true }, b: { name: 'Bar TV' } });
    expect(r.leads[2].b).toEqual({ type: 'place', name: 'Forklift charger', port: '', back: false });
  });
  it('lists new devices and where they go', () => {
    expect(r.devices).toMatchObject([{ name: 'Bar TV', kind: 'tv', where: 'Taproom' }]);
    expect(readSheet(site, 'From device,From port,To device\nCore switch,20,Bar TV').devices[0].where).toBe('');
  });
  it('gives the row and the reason for each problem', () => {
    expect(r.problems.map((p) => p.row)).toEqual([4, 5]);
    expect(r.problems[0]).toMatchObject({ words: 'Core switch, 17, Bar TV, Blue' });
    expect(r.problems[0].message).toMatch(/already has a cable/);
    expect(r.problems[1].message).toMatch(/called 99/);
  });
  it('shows the top of the sheet and what each column was read as', () => {
    expect(r.top).toBe(1);
    expect(r.columns.filter((c) => !c.as)).toEqual([{ i: 7, letter: 'H', heading: 'Fitted by', as: null, example: 'Kim' }]);
    expect(r.first.map((x) => x.n)).toEqual([2, 3, 4]);
    expect(r.first[0].cells).toEqual(['Core switch', '19', 'Patch panel A', '19', 'A-19', 'Green', '', 'Kim']);
  });
  it('changes nothing until it is told to', () => expect(applyOps(site, r.ops).site.cables).toHaveLength(site.cables.length + 3));
});

describe('cables already in the record', () => {
  const r = readSheet(site, rows(
    'From device,From port,To device,To port,Label,Type,Colour,Length,Speed,Power,VLAN,Notes,To IP',
    'Core switch,17,Patch panel A,17,B-1,Cat 6A,Pink,"2,5 m",100 Mb,7 W,Tills,Swapped in March,',
    'Core switch,20,Kegerator,1,,,,,,,,,10.20.0.77',
  ));
  it('says what each one changes from and to', () => {
    expect(r.changes[0]).toEqual({
      name: 'Cable A-17',
      what: 'Label B-1 instead of A-17, Cat 6A instead of Cat 6, pink instead of yellow, 2.5 m instead of 0.5 m, 100 Mb instead of 1 Gb, 7 W instead of 11.4 W, with notes',
    });
  });
  it('says so when only the shade is different', () => {
    const theirs = applyOps(site, [{ op: 'cable.update', id: 'lead-core-17', patch: { color: '#4caf50' } }]).site;
    expect(readSheet(theirs, rows('From device,From port,To device,To port,Colour', 'Core switch,17,Patch panel A,17,Green')).changes[0].what).toBe('A different green');
  });
  it('says only what is new where nobody had written it down', () => {
    const blank = applyOps(site, [{ op: 'cable.update', id: 'lead-core-17', patch: { kind: 'unknown', color: null } }]).site;
    expect(readSheet(blank, rows('From device,From port,To device,To port,Type,Colour', 'Core switch,17,Patch panel A,17,Cat 6A,Pink')).changes[0].what).toBe('Cat 6A, pink');
  });
  it('says which VLANs and addresses are filled in', () => {
    expect(r.changes[1]).toMatchObject({ name: 'Core switch port 17', what: 'VLAN Tills' });
    expect(r.changes).toHaveLength(2); // a new device arrives with its address, so that is no change
    expect(tally(r)).toEqual({ cables: 1, devices: 1, rooms: 0, racks: 0, changed: 1, vlans: 1, addresses: 0 });
  });
});

describe('a list of devices', () => {
  const text = rows(
    'Name,Kind,Place,IP,Serial number,Notes,Bought',
    'Core switch,Switch,"Main rack, unit 22",10.20.0.99,,,2023',
    'Office printer,Printer,Office,10.20.0.70,PR-77,Toner is in the cupboard,2021',
    'Bar TV,TV,Beer garden,10.20.0.240,,,2024',
    'Kitchen TV,TV,Taproom,not known,,,2024',
  );
  const r = readSheet(site, text);
  it('lists what is new, and the rooms that come with it', () => {
    expect(r.about).toBe('devices');
    expect(r.devices).toMatchObject([{ name: 'Bar TV', kind: 'tv', where: 'Beer garden' }, { name: 'Kitchen TV', kind: 'tv', where: 'Taproom' }]);
    expect(r.rooms).toEqual(['Beer garden']);
    expect(r.guessed).toBe(false);
    expect(willDo(r)).toBe('Bring in 2 devices and update 1');
    expect(didDo(r)).toBe('Brought in 2 devices and updated 1');
    expect(willHappen(r)).toEqual({ main: '2 devices and 1 room will be added', also: '1 device already in the record will be updated.' });
  });
  it('fills in what the record didn’t know, and says so', () => expect(r.changes).toEqual([{ name: 'Office printer', what: 'Serial number PR-77, with notes' }]));
  it('leaves it to a person where the two differ', () => {
    expect(r.keep).toBe('record');
    expect(r.differs).toEqual([{ id: 'core:ip', device: 'Core switch', fact: 'ip', was: '10.20.0.2', now: '10.20.0.99', use: false, row: 2 }]);
    const turned = readSheet(site, text, { keep: 'record', flip: ['core:ip'] });
    expect(turned.differs[0].use).toBe(true);
    // It is shown as a choice already, so it isn't in the list of changes as well.
    expect(turned.changes).toEqual(r.changes);
    expect(willDo(turned)).toBe('Bring in 2 devices and update 2');
    expect(applyOps(site, turned.ops).site.devices.find((d) => d.id === 'core')?.ip).toBe('10.20.0.99');
  });
  it('says so when it had to guess what things are', () => {
    const plain = readSheet(site, 'Name,IP\nBar TV,10.20.0.240\nCellar camera 9,10.20.0.241');
    expect(plain.guessed).toBe(true);
    expect(plain.devices.map((d) => d.kind)).toEqual(['tv', 'camera']);
    expect(readSheet(site, 'Name,Model\nBar switch,USW-24-PoE').guessed).toBe(false);
  });
  it('counts something that changes places with something else once', () => {
    // The server and the recorder are next to each other in the main rack.
    const text = devicesToCsv(site);
    const [server, recorder] = ['server', 'recorder'].map((id) => { const d = site.devices.find((x) => x.id === id); return d?.place.type === 'rack' ? { name: d.name, u: d.place.u } : { name: '', u: 0 }; });
    const swap = (from: { name: string; u: number }, to: number, s: string): string => s.replace(new RegExp(`(${from.name},.*?Main rack, unit )${from.u}`), `$1${to}`);
    const swapped = readSheet(site, swap(server, recorder.u, swap(recorder, server.u, text)));
    expect(swapped.ops.length).toBeGreaterThan(2);
    expect(willDo(swapped)).toBe('Update 2 devices');
    expect(swapped.differs.map((d) => [d.fact, d.use])).toEqual([['place', true], ['place', true]]);
  });
});

describe('racks that are not in the record', () => {
  const text = 'Name,Kind,Rack,Unit\nLab switch,Switch,Lab rack,14\nLab server,Server,Lab rack,10';
  it('asks how tall each one is, and goes on without until then', () => {
    const r = readSheet(site, text);
    expect(r.racks).toEqual([{ name: 'Lab rack', top: 14, devices: 2, units: null }]);
    expect(willDo(r)).toBe('Bring in 2 devices');
    expect(r.devices.map((d) => d.where)).toEqual(['Lab rack, unit 14', 'Lab rack, unit 10']);
  });
  it('makes the rack once somebody has said', () => {
    const r = readSheet(site, text, { racks: { 'Lab rack': 24 } });
    expect(r.racks).toEqual([{ name: 'Lab rack', top: 14, devices: 2, units: 24 }]);
    expect(willHappen(r).main).toBe('2 devices and 1 rack will be added');
    const after = applyOps(site, r.ops).site;
    const rack = after.racks.find((x) => x.name === 'Lab rack');
    expect(rack?.units).toBe(24);
    expect(after.devices.filter((d) => d.place.type === 'rack' && d.place.rackId === rack?.id)).toHaveLength(2);
  });
});

describe('a sheet with nothing to bring in', () => {
  it.each([['cables', cablesToCsv(site), site.cables.length], ['devices', devicesToCsv(site), site.devices.length]])('finds nothing new in the site’s own list of %s', (about, text, n) => {
    const r = readSheet(site, text);
    expect(r).toMatchObject({ about, ops: [], problems: [], differs: [], remarks: [], racks: [] });
    expect(willDo(r)).toBe('');
    expect(willHappen(r)).toEqual({ main: 'Nothing new', also: `All ${n} ${about} are already in the record.` });
  });
  it('says so when every row has a problem', () => {
    const r = readSheet(site, 'From device,From port,To device\nCore switch,99,Bar TV');
    expect(willHappen(r)).toEqual({ main: 'None of these rows can be brought in yet', also: '' });
  });
  it.each([
    ['nothing in it at all', gridOf(''), 'empty', 'There is nothing in this sheet', /^$/],
    ['no columns to go by', 'Von,Nach\nCore switch,Till 9', 'columns', 'Say what the columns are', /two ends of each cable\. Pick them in the row of menus below\.$/],
    ['headings and nothing else', cablesToCsv({ ...site, cables: [] }), 'rows', 'There are no rows under the headings', /^Put one cable on each row/],
    ['headings for devices and nothing else', devicesToCsv({ ...site, devices: [] }), 'rows', 'There are no rows under the headings', /^Put one device on each row/],
  ] as const)('says what is in the way with %s', (_name, input, stuck, main, also) => {
    const r = readSheet(site, input);
    expect(r).toMatchObject({ stuck, ops: [] });
    expect(willDo(r)).toBe('');
    expect(willHappen(r)).toMatchObject({ main, also: expect.stringMatching(also) });
  });
  it('gets going once somebody has said what the columns are', () => {
    const text = 'Von,Buchse,Nach\nCore switch,20,Till 9';
    expect(readSheet(site, text, { columns: ['from.device', 'from.port', 'to.device'] }).leads).toMatchObject([{ a: { name: 'Core switch', port: '20' }, b: { name: 'Till 9' } }]);
    const devices = readSheet(site, text, { about: 'devices', columns: [null, null, 'device.name'] });
    expect(devices.devices).toMatchObject([{ name: 'Till 9', kind: 'till' }]);
    const name = readSheet(site, text, { about: 'devices' });
    expect(willHappen(name).also).toMatch(/the name of each device\. Pick it in the row/);
  });
  it('can take the first row for a cable instead of headings', () => {
    const text = 'Core switch,20,Till 9\nCore switch,24,Till 10';
    const r = readSheet(site, text, { headings: false, columns: ['from.device', 'from.port', 'to.device'] });
    expect(r.top).toBe(0);
    expect(r.leads).toHaveLength(2);
    expect(r.first[0]).toEqual({ n: 1, cells: ['Core switch', '20', 'Till 9'] });
  });
});

it('points at the row where a quote mark never closes', () => {
  const r = readSheet(site, 'From device,To device,To port\nCore switch,"Bar TV,1\nCore switch,Till,1');
  expect(r.problems).toMatchObject([{ row: 2, message: expect.stringMatching(/quote mark/) }]);
  expect(r.stuck).toBeNull();
});

it('says where it stopped when there is more than one change can carry', () => {
  const big = `From device,From port,To device\n${Array.from({ length: 4600 }, (_, i) => `Floor switch ${Math.floor(i / 48) + 1},${(i % 48) + 1},Desk ${i + 1}`).join('\n')}`;
  const first = readSheet(site, big);
  expect(first.stopsAt).toBeGreaterThan(2000);
  expect(first.problems).toEqual([]); // that is no fault of the row's
  expect(first.ops.length).toBeLessThanOrEqual(5000);
  const rest = readSheet(applyOps(site, first.ops).site, big);
  expect(rest.leads.length).toBeGreaterThan(0);
  expect(rest.problems).toEqual([]);
}, 30_000);

describe('the words for it', () => {
  const NAMES = { cables: 'cable.add', devices: 'device.add', rooms: 'room.add', racks: 'rack.add', changed: 'cable.update', vlans: 'port.update', moved: 'device.update' } as const;
  const words = (about: 'cables' | 'devices', n: Partial<Record<keyof typeof NAMES, number>>): string[] => {
    const ops = Object.entries(n).flatMap(([what, many]) => Array.from({ length: many }, (_, i) => ({ op: NAMES[what as keyof typeof NAMES], id: `${i}` }))) as unknown as Op[];
    const { main, also } = willHappen({ about, summary: '', ops, stuck: null, problems: [] });
    return [willDo({ about, ops }), didDo({ about, ops }), main, also];
  };
  it('counts what is new', () => {
    expect(words('cables', { cables: 34, devices: 12 })).toEqual(['Bring in 34 cables and 12 devices', 'Brought in 34 cables and 12 devices', '34 cables and 12 devices will be added', '']);
    expect(words('cables', { cables: 1 })).toEqual(['Bring in 1 cable', 'Brought in 1 cable', '1 cable will be added', '']);
    expect(words('cables', { cables: 4955, devices: 1250 })[0]).toBe('Bring in 4,955 cables and 1,250 devices');
    expect(words('devices', { devices: 9, rooms: 2, racks: 1 })).toEqual(['Bring in 9 devices', 'Brought in 9 devices', '9 devices, 2 rooms and 1 rack will be added', '']);
  });
  it('counts what else changes', () => {
    expect(words('cables', { cables: 2, changed: 3, vlans: 1 })).toEqual(['Bring in 2 cables and update 3', 'Brought in 2 cables and updated 3', '2 cables will be added', '3 cables already in the record will be updated and 1 VLAN will be written down.']);
    expect(words('cables', { cables: 34, devices: 12, changed: 3 }).slice(0, 2)).toEqual(['Bring in 34 cables and 12 devices, and update 3 cables', 'Brought in 34 cables and 12 devices, and updated 3 cables']);
    expect(words('cables', { changed: 3 })).toEqual(['Update 3 cables', 'Updated 3 cables', '3 cables already in the record will be updated', '']);
    expect(words('cables', { vlans: 2, moved: 1 })).toEqual(['Write down 2 VLANs and 1 address', 'Wrote down 2 VLANs and 1 address', '2 VLANs and 1 address will be written down', '']);
    expect(words('devices', { devices: 1, moved: 1200 }).slice(0, 2)).toEqual(['Bring in 1 device and update 1,200', 'Brought in 1 device and updated 1,200']);
    expect(words('devices', { moved: 1 })).toEqual(['Update 1 device', 'Updated 1 device', '1 device already in the record will be updated', '']);
    expect(words('devices', { racks: 1, rooms: 1 })).toEqual(['Add 1 room and 1 rack', 'Added 1 room and 1 rack', '1 room and 1 rack will be added', '']);
  });
  it('has nothing to say when there is nothing', () => expect(words('devices', {})).toEqual(['', '', 'None of these rows can be brought in yet', '']));
});
