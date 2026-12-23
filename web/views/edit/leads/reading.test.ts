import { describe, expect, it } from 'vitest';
import { cablesToCsv, devicesToCsv } from '../../../../shared/csv.ts';
import { demoSite } from '../../../../shared/demo/site.ts';
import { applyOps } from '../../../../shared/ops.ts';
import type { Op } from '../../../../shared/schema.ts';
import { didDo, readSheet, tally, whyUnusable, willDo, willHappen } from './reading.ts';

const site = demoSite();
const sheet = `From device,From port,To device,To port,Label,Colour,To place,Fitted by
Core switch,19,Patch panel A,19,A-19,Green,,Kim
Patch panel A,19 back,Bar TV,,A-19,Blue,Taproom,Kim
Core switch,17,Bar TV,,,Blue,,Kim
Core switch,99,Bar fridge,,,Blue,,Kim
Patch panel C,12 back,,,,Grey,Forklift charger,Kim`;

describe('reading a sheet', () => {
  const r = readSheet(site, sheet);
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
  it('says which columns were used', () => expect(r.headings.filter((h) => !h.as)).toEqual([{ heading: 'Fitted by', as: null }]));
  it('changes nothing until it is told to', () => expect(applyOps(site, r.ops).site.cables).toHaveLength(site.cables.length + 3));
});

describe('what becomes of things already in the record', () => {
  const r = readSheet(site, `From device,From port,To device,To port,Label,Type,Colour,Length,Speed,Power,VLAN,Notes,To IP
Core switch,17,Patch panel A,17,B-1,Cat 6A,Pink,"2,5 m",100 Mb,7 W,Tills,Swapped in March,
Core switch,20,Kegerator,1,,,,,,,,,10.20.0.77`);
  it('says what each cable changes from and to', () => {
    const c = site.cables.find((x) => x.id === 'lead-core-17');
    expect(r.changes[0].name).toBe(`Cable ${c?.label}`);
    expect(r.changes[0].what).toBe('Label B-1 instead of A-17, Cat 6A instead of Cat 6, pink instead of yellow, 2.5 m instead of 0.5 m, 100 Mb instead of 1 Gb, 7 W instead of 11.4 W, with notes');
  });
  it('says which VLANs and addresses are filled in', () => {
    expect(r.changes[1]).toMatchObject({ name: 'Core switch port 17', what: 'VLAN Tills' });
    expect(r.changes).toHaveLength(2); // a new device arrives with its address, so that is no change
    expect(tally(r.ops)).toEqual({ cables: 1, devices: 1, changed: 1, vlans: 1, addresses: 0 });
  });
});

describe('a sheet with nothing to bring in', () => {
  it('finds nothing new in the site’s own sheet', () => {
    const r = readSheet(site, cablesToCsv(site));
    expect(willDo(tally(r.ops))).toBe('');
    expect(willHappen(r)).toEqual({ main: 'Nothing new', also: `All ${site.cables.length} cables are already in the record.` });
    expect(r.problems).toEqual([]);
    expect(whyUnusable(r)).toBeNull();
  });
  it('says so when every row has a problem', () => {
    const r = readSheet(site, 'From device,From port,To device\nCore switch,99,Bar TV');
    expect(willHappen(r)).toEqual({ main: 'None of these rows can be brought in yet', also: '' });
    expect(whyUnusable(r)).toBeNull();
  });
  it.each([
    ['no columns to go by', 'Room,Date,Price\nCellar,3 May,12', /can’t tell which columns.*From device/],
    ['headings and nothing else', cablesToCsv({ ...site, cables: [] }), /no rows under the headings.*Put one cable on each row/],
    ['devices and no cables', devicesToCsv(site), /^This looks like a list of devices.*Add a To device and a To port column/],
    ['nothing but names and addresses', 'Hostname,IP address,Location\nkeg-cam,10.20.0.77,Keg room', /^This looks like a list of devices/],
  ])('turns away a sheet with %s', (_name, text, words) => {
    const r = readSheet(site, text);
    expect(whyUnusable(r)).toMatch(words);
    expect(r.ops).toEqual([]);
  });
});

it('points at the row where a quote mark never closes', () => {
  const r = readSheet(site, 'From device,To device,To port\nCore switch,"Bar TV,1\nCore switch,Till,1');
  expect(r.problems).toMatchObject([{ row: 2, message: expect.stringMatching(/quote mark/) }]);
  expect(whyUnusable(r)).toBeNull();
});

it('says where it stopped when there is more than one change can carry', () => {
  const big = `From device,From port,To device\n${Array.from({ length: 5200 }, (_, i) => `Floor switch ${Math.floor(i / 48) + 1},${(i % 48) + 1},Desk ${i + 1}`).join('\n')}`;
  const first = readSheet(site, big);
  expect(first.stopsAt).toBeGreaterThan(2000);
  expect(first.problems).toEqual([]); // that is no fault of the row's
  expect(first.ops.length).toBeLessThanOrEqual(5000);
  const rest = readSheet(applyOps(site, first.ops).site, big);
  expect(rest.leads.length).toBeGreaterThan(0);
  expect(rest.problems).toEqual([]);
}, 30_000);

describe('the words for it', () => {
  const words = (cables: number, devices: number, changed = 0, vlans = 0, addresses = 0) => {
    const ops = Object.entries({ 'cable.add': cables, 'device.add': devices, 'cable.update': changed, 'port.update': vlans, 'device.update': addresses })
      .flatMap(([op, n]) => Array.from({ length: n }, () => ({ op }))) as Op[];
    const { main, also } = willHappen({ summary: '', ops });
    return [willDo(tally(ops)), didDo(tally(ops)), main, also];
  };
  it('counts what is new', () => {
    expect(words(34, 12)).toEqual(['Bring in 34 cables and 12 devices', 'Brought in 34 cables and 12 devices', '34 cables and 12 devices will be added', '']);
    expect(words(1, 0)).toEqual(['Bring in 1 cable', 'Brought in 1 cable', '1 cable will be added', '']);
    expect(words(4955, 1250)[0]).toBe('Bring in 4,955 cables and 1,250 devices');
  });
  it('counts what else changes', () => {
    expect(words(2, 0, 3, 1)[3]).toBe('3 cables already in the record will be updated and 1 VLAN will be written down.');
    expect(words(0, 0, 3)).toEqual(['Update 3 cables', 'Updated 3 cables', '3 cables already in the record will be updated', '']);
    expect(words(0, 0, 0, 2, 1)).toEqual(['Write down 2 VLANs and 1 address', 'Wrote down 2 VLANs and 1 address', '2 VLANs and 1 address will be written down', '']);
  });
});
