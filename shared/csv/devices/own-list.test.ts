// Farend's own list of devices: out to a spreadsheet, and back in again.
import { describe, expect, it } from 'vitest';
import { devicesToCsv, planCsv } from '../../csv.ts';
import { demoSite } from '../../demo/site.ts';
import { whereIs } from '../../lookup.ts';
import { makeDevice, makeRack } from '../../make.ts';
import { applyOps } from '../../ops.ts';
import type { Device, Op, Site } from '../../schema.ts';
import { empty, load, named } from '../test-kit.ts';

const site = demoSite();
const saved = devicesToCsv(site);
/** Changes one cell the way somebody would in Excel. `row` is a device's name, or its place in the list. */
function edit(text: string, ...changes: [row: string | number, head: string, now: string][]): string {
  const rows = text.trimEnd().split('\r\n').map((line) => [...line.replace('\ufeff', '').matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2]).replaceAll('""', '"')));
  for (const [row, head, now] of changes) {
    const at = typeof row === 'number' ? row : rows.findIndex((r) => r[0] === row);
    rows[at][rows[0].indexOf(head)] = now;
  }
  return rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c)).join(',')).join('\r\n');
}
const plain = (s: Site): Partial<Device>[] => s.devices.map(({ id: _id, templateId: _t, ports: _p, watch: _w, ...d }) => ({ ...d, place: undefined, where: whereIs(s, { ...d, id: '', templateId: '', ports: {}, watch: false }, true) }) as Partial<Device>);

describe('a list of devices saved from Farend', () => {
  it('changes nothing when it comes straight back', () => {
    const plan = planCsv(site, saved);
    expect(plan).toMatchObject({ about: 'devices', ops: [], problems: [], differs: [], racks: [], remarks: [], stuck: null, stopsAt: null });
    expect(plan.summary).toBe('Nothing new. All 47 devices are already in the record');
  });
  it('goes into an empty site and comes out again word for word', () => {
    const { site: copy, plan } = load(empty, saved);
    expect(plan.problems).toEqual([]);
    expect(plan.summary).toBe('47 new devices and 7 new rooms');
    expect(devicesToCsv(copy)).toBe(saved);
    expect(copy.rooms.map((r) => r.name)).toEqual(['Taproom', 'Brewhouse', 'Cold store', 'Loading dock', 'Car park', 'Office', 'Packaging hall']);
    // Nobody has said how tall the racks are, so they are asked about and not made.
    expect(copy.racks).toEqual([]);
    expect(plan.racks).toEqual([{ name: 'Main rack', top: 24, devices: 16, units: null }, { name: 'Packaging cabinet', top: 9, devices: 4, units: null }]);
    expect(planCsv(copy, saved)).toMatchObject({ ops: [], problems: [], differs: [] });
  });
  it('puts everything back in its unit once somebody says how tall the racks are', () => {
    const { site: copy, plan } = load(empty, saved, { racks: { 'Main rack': 24, 'Packaging cabinet': 9 } });
    expect(plan.problems).toEqual([]);
    expect(plan.racks).toEqual([{ name: 'Main rack', top: 24, devices: 16, units: 24 }, { name: 'Packaging cabinet', top: 9, devices: 4, units: 9 }]);
    expect(plan.summary).toBe('47 new devices, 7 new rooms and 2 new racks');
    expect(copy.racks.map((r) => [r.name, r.units, r.kind])).toEqual([['Main rack', 24, 'floor'], ['Packaging cabinet', 9, 'wall']]);
    expect(devicesToCsv(copy)).toBe(saved);
    expect(copy.devices.filter((d) => d.place.type === 'rack')).toHaveLength(20);
    // Even after the devices have already come in without them.
    const late = load(load(empty, saved).site, saved, { racks: { 'Main rack': 24, 'Packaging cabinet': 9 } });
    expect(late.plan.differs).toEqual([]);
    expect(late.site.devices.filter((d) => d.place.type === 'rack')).toHaveLength(20);
    expect(devicesToCsv(late.site)).toBe(saved);
  });

  it('takes in five serial numbers somebody fixed in Excel, and shows each one', () => {
    const fixed = edit(saved, ['Core switch', 'Serial number', 'SAMPLE-CORE-02'], ['Office switch', 'Serial number', 'SAMPLE-OFF-01'], ['Till 1', 'Serial number', 'TILL-A'], ['Till 2', 'Serial number', 'TILL-B'], ['Firewall', 'Serial number', 'FW-9']);
    const { site: done, plan } = load(site, fixed);
    expect(plan.summary).toBe('Changes to 5 devices');
    expect(plan.ops).toHaveLength(5);
    expect(plan.differs).toEqual([{ id: 'core:serial', device: 'Core switch', fact: 'serial', was: 'SAMPLE-CORE-01', now: 'SAMPLE-CORE-02', use: true, row: 4 }]);
    expect(['Core switch', 'Office switch', 'Till 1', 'Till 2', 'Firewall'].map((n) => named(done, n).serial)).toEqual(['SAMPLE-CORE-02', 'SAMPLE-OFF-01', 'TILL-A', 'TILL-B', 'FW-9']);
    expect(devicesToCsv(done).trimEnd()).toBe(fixed.replace(/^/, '\ufeff'));
  });
  it('leaves the record as it is when somebody says so, for one thing or for all of them', () => {
    const older = edit(saved, ['Core switch', 'IP', '10.20.0.99'], ['Core switch', 'Hostname', 'old-name'], ['Till 1', 'IP', '10.20.0.98'], ['Till 1', 'Asset tag', 'A-1']);
    const ip = (s: Site): string[] => ['Core switch', 'Till 1'].map((n) => named(s, n).ip);
    const kept = load(site, older, { keep: 'record' });
    expect(kept.plan.differs.map((d) => [d.device, d.fact, d.was, d.now, d.use])).toEqual([['Core switch', 'ip', '10.20.0.2', '10.20.0.99', false], ['Core switch', 'hostname', 'sbc-core', 'old-name', false], ['Till 1', 'ip', '10.20.0.131', '10.20.0.98', false]]);
    expect(ip(kept.site)).toEqual(['10.20.0.2', '10.20.0.131']);
    expect(named(kept.site, 'Till 1').asset).toBe('A-1'); // a blank is filled in either way
    const one = load(site, older, { flip: ['core:ip'] });
    expect(ip(one.site)).toEqual(['10.20.0.2', '10.20.0.98']);
    expect(named(one.site, 'Core switch').hostname).toBe('old-name');
    expect(one.plan.differs.map((d) => d.use)).toEqual([false, true, true]);
    expect(ip(load(site, older, { keep: 'record', flip: ['core:ip'] }).site)).toEqual(['10.20.0.99', '10.20.0.131']);
    // A page needs to know which of the two it is showing.
    expect([load(site, older), kept].map((x) => x.plan.keep)).toEqual(['sheet', 'record']);
  });
  it('never rubs anything out because a cell is blank', () => {
    const blanked = edit(saved, ['Core switch', 'Serial number', ''], ['Core switch', 'IP', ''], ['Till 1', 'Place', ''], ['Till 1', 'Model', ''], ['Firewall', 'Notes', '']);
    expect(planCsv(site, blanked)).toMatchObject({ ops: [], differs: [], problems: [] });
  });
  it('lets a device that is fine again lose its flag', () => {
    const { site: done } = load(site, edit(saved, ['Car park camera', 'Status', 'Confirmed'], ['Car park camera', 'Flagged because', ''], ['Till 1', 'Status', 'Flagged'], ['Till 1', 'Flagged because', 'Drawer sticks']));
    expect(named(done, 'Car park camera')).toMatchObject({ status: 'confirmed', flag: '' });
    expect(named(done, 'Till 1')).toMatchObject({ status: 'flagged', flag: 'Drawer sticks' });
  });
  it('sees through what Excel does to numbers', () => {
    const [a, b] = [site.devices[0].id, site.devices[2].id];
    const odd = applyOps(site, [
      { op: 'device.update', id: a, patch: { serial: '0012', asset: '7.10', firmware: '1-2', hostname: '1234567890123456', notes: '1e5' } },
      { op: 'device.update', id: b, patch: { serial: '123456789012', asset: '3/4', firmware: '10.0' } },
    ]).site;
    const opened = edit(devicesToCsv(odd), [1, 'Serial number', '12'], [1, 'Asset tag', '7.1'], [1, 'Firmware', '1-Feb'], [1, 'Hostname', '1.23457E+15'], [1, 'Notes', '1.00E+05'], [3, 'Serial number', '1.23457E+11'], [3, 'Asset tag', '3-Apr'], [3, 'Firmware', '10']);
    expect(planCsv(odd, opened)).toMatchObject({ ops: [], differs: [], problems: [] });
    // The same numbers on something new can't be put right, so they go in as they are.
    expect(load(empty, opened).site.devices[0].serial).toBe('12');
  });

  it('finds a renamed device by its hardware address, or by its unit', () => {
    const { site: done, plan } = load(site, edit(saved, ['Till 1', 'Name', 'Front till'], [4, 'Name', 'Tidy under the core']));
    expect(plan.differs.map((d) => [d.device, d.fact, d.was, d.now])).toEqual([['Cable tidy', 'name', 'Cable tidy', 'Tidy under the core'], ['Till 1', 'name', 'Till 1', 'Front till']]);
    expect(done.devices).toHaveLength(site.devices.length);
    expect(named(done, 'Tidy under the core').place).toMatchObject({ u: 21 });
    expect(named(done, 'Front till').id).toBe(named(site, 'Till 1').id);
    // Something with nothing to go by but its unit.
    const panel = load(site, edit(saved, ['Patch panel B', 'Name', 'Panel for the office']));
    expect(named(panel.site, 'Panel for the office').id).toBe(named(site, 'Patch panel B').id);
  });
  it('keeps the cables with the right device when two are swapped round', () => {
    const [one, two] = [named(site, 'Till 1'), named(site, 'Till 2')];
    // Two names the wrong way round. Everything else still says which is which.
    const names = load(site, edit(saved, [22, 'Name', 'Till 2'], [23, 'Name', 'Till 1'])).site.devices;
    expect(names.find((d) => d.id === one.id)).toMatchObject({ name: 'Till 2', mac: one.mac, ip: one.ip });
    // Two hardware addresses the wrong way round.
    const macs = load(site, edit(saved, [22, 'Hardware address (MAC)', two.mac], [23, 'Hardware address (MAC)', one.mac])).site.devices;
    expect(macs.find((d) => d.id === one.id)).toMatchObject({ name: 'Till 1', mac: two.mac, ip: one.ip });
    expect(macs.find((d) => d.id === two.id)).toMatchObject({ name: 'Till 2', mac: one.mac, ip: two.ip });
  });
  it('tells things with one name apart by where they are', () => {
    const { site: done, plan } = load(site, edit(saved, [2, 'Notes', 'Top'], [4, 'Notes', 'Middle'], [18, 'Notes', 'Packaging']));
    expect(plan.problems).toEqual([]);
    expect(done.devices.filter((d) => d.name === 'Cable tidy').map((d) => [whereIs(done, d), d.notes])).toEqual([['Main rack, unit 23', 'Top'], ['Main rack, unit 21', 'Middle'], ['Packaging cabinet, unit 8', 'Packaging']]);
  });
  it('adds rows somebody typed underneath, however they typed them', () => {
    const { site: done, plan } = load(site, `${saved}Till 4,till,,,taproom,ok,,10.20.0.134,00-00-5E-00-53-40,,,,,,\r\nBar tablet,Tablet,Apple,iPad Air,Taproom,,,,,,,,,,\r\n`);
    expect(plan).toMatchObject({ problems: [], differs: [], summary: '2 new devices' });
    expect(named(done, 'Till 4')).toMatchObject({ kind: 'till', status: 'confirmed', ip: '10.20.0.134', mac: '00:00:5e:00:53:40', place: { type: 'room', roomId: 'room-taproom', spot: '' } });
    expect(done.templates[named(done, 'Bar tablet').templateId]).toMatchObject({ maker: 'Apple', model: 'iPad Air', kind: 'mobile' });
  });
  it('says so when something on record is not in the sheet, and leaves it there', () => {
    const short = saved.split('\r\n').filter((r) => !r.startsWith('Till')).join('\r\n');
    expect(planCsv(site, short)).toMatchObject({ ops: [], remarks: ['3 devices in the record are not in this sheet. They stay as they are.'] });
  });

  it('lets two things in a rack change places', () => {
    const { site: done, plan } = load(site, edit(saved, ['Core switch', 'Place', 'Main rack, unit 19'], ['Office switch', 'Place', 'Main rack, unit 22']));
    expect(plan.problems).toEqual([]);
    expect(plan.differs.map((d) => [d.device, d.was, d.now])).toEqual([['Core switch', 'Main rack, unit 22', 'Main rack, unit 19'], ['Office switch', 'Main rack, unit 19', 'Main rack, unit 22']]);
    expect([named(done, 'Core switch').place, named(done, 'Office switch').place]).toMatchObject([{ rackId: 'rack-main', u: 19 }, { rackId: 'rack-main', u: 22 }]);
  });
  it('leaves something where it is when its new unit is taken', () => {
    const { site: done, plan } = load(site, edit(saved, ['Core switch', 'Place', 'Main rack, unit 24'], ['Core switch', 'Asset tag', 'A-7']));
    expect(plan.problems).toEqual([{ row: 4, message: 'Patch panel A is already in unit 24 of Main rack. Core switch stays where it is.' }]);
    expect(named(done, 'Core switch')).toMatchObject({ asset: 'A-7', place: { u: 22 } });
  });
  it('knows that two things in one unit are at the front and at the back', () => {
    const back = applyOps(site, [{ op: 'device.add', device: makeDevice({ name: 'Rear strip', kind: 'pdu', templateId: 'gen-pdu-1u', place: { type: 'rack', rackId: 'rack-main', u: 22, offset: 0, side: 'rear' } }) }]).site;
    expect(planCsv(back, devicesToCsv(back))).toMatchObject({ ops: [], problems: [] });
    const { site: copy, plan } = load(empty, devicesToCsv(back), { racks: { 'Main rack': 24, 'Packaging cabinet': 9 } });
    expect(plan.problems).toEqual([]);
    expect([named(copy, 'Rear strip').place, named(copy, 'Core switch').place]).toMatchObject([{ u: 22, side: 'rear' }, { u: 22, side: 'front' }]);
    // Saying so moves something to the other side, and no longer saying so brings it to the front.
    const over = load(back, edit(devicesToCsv(back), ['Rear strip', 'Place', 'Main rack, unit 10'], ['Core switch', 'Place', 'Main rack, unit 9 at the back']));
    expect(over.plan.problems).toEqual([]);
    expect([named(over.site, 'Rear strip').place, named(over.site, 'Core switch').place]).toMatchObject([{ u: 10, side: 'front' }, { u: 9, side: 'rear' }]);
  });
  it('says nothing about the back of a set of shelves, where everything faces the room', () => {
    const rack = makeRack({ id: 'k', name: 'Cupboard shelves', kind: 'shelf', units: 6 });
    const strip = makeDevice({ name: 'Rear strip', kind: 'pdu', templateId: 'gen-pdu-1u', place: { type: 'rack', rackId: 'k', u: 2, offset: 0, side: 'rear' } });
    const shelves = applyOps(site, [{ op: 'rack.add', rack }, { op: 'device.add', device: strip }]).site;
    expect(devicesToCsv(shelves)).not.toContain('at the back');
    expect(planCsv(shelves, devicesToCsv(shelves))).toMatchObject({ ops: [], problems: [] });
    const moved = load(shelves, edit(devicesToCsv(shelves), ['Rear strip', 'Place', 'Cupboard shelves, unit 3']));
    expect(named(moved.site, 'Rear strip').place).toMatchObject({ u: 3, side: 'rear' });
  });
  it('changes what something is, and keeps its cables', () => {
    const { site: done, plan } = load(site, edit(saved, ['Core switch', 'Maker', 'Sample Works'], ['Core switch', 'Model', 'SW-48'], ['Dock camera', 'Kind', 'Sensor'], ['Patch panel A', 'Kind', 'Switch']));
    expect(done.templates[named(done, 'Core switch').templateId]).toMatchObject({ maker: 'Sample Works', model: 'SW-48' });
    expect(done.cables).toHaveLength(site.cables.length);
    expect(named(done, 'Dock camera').kind).toBe('sensor');
    expect(plan.problems).toEqual([{ row: 2, message: 'Patch panel A has cables on its back, so it stays a patch panel.' }]);
    expect(named(done, 'Patch panel A').kind).toBe('patch-panel');
  });
});

describe('any list of devices', () => {
  // The same every time, so a failure can be looked at.
  let seed = 7;
  const next = (): number => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)];
  const WORDS = ['Till', 'None', 'Unknown', '-', 'n/a', 'Total', 'Total: 2', '2 devices', 'Page 1 of 3', 'Name', '=1+1', "'quoted", 'a;b', 'a,b', 'say "hi"', 'Rack 1, unit 3', '12', '0012', '1-2', '?', 'Spare', 'Café', '東京', 'x\ny', 'Desk, by the wall', 'TRUE', '#N/A', '10.20.0.5', '+61 400', 'é', 'é', 'Internet', 'Wall', 'on', '1.0', 'Not placed yet?'];
  const word = (): string => (next() < 0.5 ? '' : pick(WORDS));

  it('comes back just as it went, whatever is in it', () => {
    for (let round = 0; round < 60; round++) {
      const ops: Op[] = [...Array(3).keys()].map((i): Op => ({ op: 'room.add', room: { id: `r${i}`, name: pick(['Bar', 'Shed, north', 'Office', 'None', 'Rack room']) + (i || '') } }));
      ops.push({ op: 'rack.add', rack: makeRack({ id: 'k1', name: pick(['Main rack', 'A', 'Rack 1, left', 'None', 'Office']), units: 40 }) });
      const model = pick(site.devices).templateId;
      ops.push({ op: 'template.put', template: site.templates[model] });
      for (let i = 0; i < 12; i++) {
        const place: Device['place'] = next() < 0.3 && i < 8 && site.templates[model].units === 1 ? { type: 'rack', rackId: 'k1', u: 1 + i * 4, offset: 0, side: 'front' } : { type: 'room', roomId: next() < 0.6 ? `r${Math.floor(next() * 3)}` : null, spot: word().replace(/\n/g, ' ') };
        ops.push({ op: 'device.add', device: makeDevice({
          name: `${pick(WORDS)}${next() < 0.7 ? ` ${i}` : ''}`.replace(/\n/g, ' '), kind: pick(['switch', 'camera', 'other', 'till', 'blank']), templateId: model, place, status: pick(['confirmed', 'to-confirm', 'flagged']), flag: word().replace(/\n/g, ' '),
          ip: next() < 0.4 ? `10.20.0.${Math.floor(next() * 200) + 1}` : '', mac: next() < 0.4 ? `00:00:5e:00:53:${Math.floor(next() * 255).toString(16).padStart(2, '0')}` : '', hostname: word(), serial: word(), asset: word(), firmware: word(), notes: word() + (next() < 0.2 ? '\n' : ''), link: next() < 0.2 ? 'https://10.20.0.1/x?a=1,2' : '',
        }) });
      }
      const s = applyOps(empty, ops).site;
      const text = devicesToCsv(s);
      const again = planCsv(s, text);
      expect(again.ops, `round ${round}`).toEqual([]);
      expect(again.differs).toEqual([]);
      expect(again.problems).toEqual([]);
      const copy = load(empty, text);
      expect(devicesToCsv(copy.site), `round ${round}`).toBe(text);
      expect(plain(copy.site)).toEqual(plain(s));
      expect(planCsv(copy.site, text).ops).toEqual([]);
    }
  });
});
