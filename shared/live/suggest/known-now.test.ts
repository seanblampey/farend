import { describe, expect, it } from 'vitest';
import type { Device, Host, Site, SiteLive } from '../../schema.ts';
import { suggestions } from '../../live.ts';
import { CORE, CORE_HOST, cord, device, host, keyOf, live, mac, port, sayYes, scanned, seenLink, siteOf, view } from '../test-kit.ts';
import type { Suggestion } from '../types.ts';

/** What Farend writes down when it can't tell what something is. */
const box = (n: number, p: Partial<Device> = {}): Device => device(`d${n}`, 'other', { name: `Device at 10.20.0.${n}`, mac: mac(n), ip: `10.20.0.${n}`, status: 'to-confirm', ...p });
const laptop = (n: number, p: Partial<Host> = {}): Host => host({ mac: mac(n), ips: [`10.20.0.${n}`], kind: 'laptop', name: 'sam-laptop', because: ['The console says it runs Windows'], ...p });
const find = (site: Site, p: Partial<SiteLive>): Suggestion[] => {
  const found = suggestions(site, live({ lastScan: scanned(), ...p }));
  sayYes(site, found); // whatever else is checked, saying yes always works
  return found;
};
const core = { ...CORE, hostname: 'sbc-core' };
const titles = (list: Suggestion[]): string[] => list.map((s) => s.title);

describe('a box nobody could put a name to', () => {
  it('becomes what it is once the network can say, in one go', () => {
    const [s, ...more] = find(siteOf([box(61)]), { hosts: [laptop(61)] });
    expect(more).toEqual([]);
    expect(s).toMatchObject({
      kind: 'details', title: 'The network knows what Device at 10.20.0.61 is', detail: 'It looks like a laptop. It goes by sam-laptop.', because: ['The console says it runs Windows'],
      tone: 'tidy', confidence: 'certain', action: 'Update the record', about: { type: 'device', id: 'd61' },
    });
    const site = sayYes(siteOf([box(61)]), [s]);
    expect(site.devices[0]).toMatchObject({ kind: 'laptop', templateId: 'gen-laptop', name: 'sam-laptop', hostname: 'sam-laptop' });
    expect(suggestions(site, live({ hosts: [laptop(61)] }))).toEqual([]);
  });
  it('is at least called what it is when it has no name', () => {
    const [s] = find(siteOf([box(61)]), { hosts: [laptop(61, { name: '' })] });
    expect(s.detail).toBe('It looks like a laptop.');
    expect(sayYes(siteOf([box(61)]), [s]).devices[0]).toMatchObject({ kind: 'laptop', name: 'Laptop at 10.20.0.61' });
  });
  it('keeps the name somebody gave it, and everything they wrote', () => {
    const mine = box(61, { name: 'Thing under the stairs', notes: 'Hums at night', serial: 'X-1' });
    const [s] = find(siteOf([mine]), { hosts: [laptop(61, { maker: 'Sample Co', model: 'Slate 9', system: 'serial number SMP-1234' })] });
    expect(sayYes(siteOf([mine]), [s]).devices[0]).toMatchObject({ kind: 'laptop', name: 'Thing under the stairs', notes: 'Hums at night\nModel, as it gave it to the network: Sample Co Slate 9', serial: 'X-1', hostname: 'sam-laptop' });
  });
  it('notes down a model there is no drawing of, as it would for something new', () => {
    const [s] = find(siteOf([box(61)]), { hosts: [laptop(61, { maker: 'Sample Co', model: 'Slate 9' })] });
    expect(s.detail).toBe('It looks like a laptop. Its model is Sample Co Slate 9 and it goes by sam-laptop.');
    expect(sayYes(siteOf([box(61)]), [s]).devices[0]).toMatchObject({ templateId: 'gen-laptop', notes: 'Model, as it gave it to the network: Sample Co Slate 9' });
  });
  it('is left alone when nobody knows any better, and when somebody has chosen what it is', () => {
    expect(find(siteOf([box(61, { hostname: 'sam-laptop', name: 'Box' })]), { hosts: [laptop(61, { kind: 'other' })] })).toEqual([]);
    expect(find(siteOf([box(61, { kind: 'camera', templateId: 'gen-camera', hostname: 'sam-laptop', name: 'Box' })]), { hosts: [laptop(61)] })).toEqual([]);
    expect(find(siteOf([box(61)]), { hosts: [laptop(61, { mac: mac(99) })] }).filter((s) => s.title.includes('knows what'))).toEqual([]); // that address belongs to something else now
  });
  it('is still offered its name after a no, but not what it is', () => {
    const site = siteOf([box(61)]);
    const [s] = find(site, { hosts: [laptop(61)] });
    expect(titles(find(site, { hosts: [laptop(61)], dismissed: [s.id] }))).toEqual(['The network has a name for Device at 10.20.0.61']);
  });
  it('moves whatever is plugged into it to the socket with the same number', () => {
    const site = siteOf([core, box(3)], { cables: [cord('sw/lan-12', 'd3/lan-1')] });
    const [s] = find(site, { hosts: [CORE_HOST, host({ mac: mac(3), ips: ['10.20.0.3'], kind: 'switch', maker: 'Ubiquiti', model: 'USW-Flex-Mini', name: 'Garage switch' })] });
    expect(s.detail).toBe('It looks like a switch. Its model is Ubiquiti USW-Flex-Mini and it goes by Garage switch.');
    const after = sayYes(site, [s]);
    expect(after.devices.find((d) => d.id === 'd3')).toMatchObject({ kind: 'switch', templateId: 'ubnt-usw-flex-mini', name: 'Garage switch' });
    expect(after.cables[0].b).toMatchObject({ deviceId: 'd3', portId: 'up-1' }); // printed 1
    expect(Object.values(after.templates).flatMap((t) => t.groups.filter((g) => g.id === 'moving'))).toEqual([]);
  });
  it('stays as it is while something is plugged into it that what it seems to be has no socket for', () => {
    const site = siteOf([core, box(61)], { cables: [cord('sw/lan-1', 'd61/lan-1'), cord('sw/lan-2', 'd61/lan-2')] });
    expect(titles(find(site, { hosts: [CORE_HOST, laptop(61)] }))).toEqual(['The network has a name for Device at 10.20.0.61']);
  });
});

describe('the cables of such a box', () => {
  const garage = host({ mac: mac(3), ips: ['10.20.0.3'], kind: 'switch', maker: 'Ubiquiti', model: 'USW-Flex-Mini', name: 'Garage switch' });
  const [printer, games] = [host({ mac: mac(31), ips: ['10.20.0.31'], kind: 'printer', name: 'Printer' }), host({ mac: mac(32), ips: ['10.20.0.32'], kind: 'tv', name: 'Games console' })];
  const both = {
    hosts: [CORE_HOST, garage, printer, games],
    switches: [
      view(CORE_HOST.key, [port(12, { up: true, macs: [garage.mac, printer.mac, games.mac] })]),
      view(garage.key, [port(1, { up: true, macs: [CORE_HOST.mac] }), port(2, { up: true, macs: [printer.mac] }), port(3, { up: true, macs: [games.mac] })], { maker: 'Ubiquiti', model: 'USW-Flex-Mini', serial: 'SMP-0003' }),
    ],
    links: [seenLink(CORE_HOST.key, 12, garage.key, { confidence: 'certain', farPort: 'Port 1' }), seenLink(garage.key, 1, CORE_HOST.key, { confidence: 'certain', farPort: 'Port 12' }), seenLink(garage.key, 2, printer.key), seenLink(garage.key, 3, games.key)],
  };
  const site = siteOf([core, box(3), device('games', 'tv', { name: 'Games console', mac: mac(32), ip: '10.20.0.32' })]);
  const joins = (s: Site): string[] => s.cables.map((c) => [c.a, c.b].map((e) => (e.type === 'port' ? `${e.deviceId}/${e.portId}` : '')).sort().join(' to ')).sort();

  it('wait until it is drawn as what it is, or they would land in the wrong sockets', () => {
    const first = find(site, both);
    expect(titles(first)).toEqual(['Printer is on the network but not in the record', 'The network knows what Device at 10.20.0.3 is']);
    expect(first[1].detail).toBe('It looks like a switch. Its model is Ubiquiti USW-Flex-Mini, its serial number is SMP-0003 and it goes by Garage switch. Its cables can go in the record after that.');
    expect(first[0].ops.filter((o) => o.op === 'cable.add')).toEqual([]);
    const known = sayYes(site, first);
    const then = find(known, both);
    expect(titles(then)).toEqual(['Core switch is plugged into Garage switch port 1 PoE in', 'Games console is plugged into Garage switch port 3', 'Printer is plugged into Garage switch port 2']);
    const [d3, p] = ['d3', known.devices.find((d) => d.name === 'Printer')!.id];
    const done = sayYes(known, then);
    expect(joins(done)).toEqual([`${d3}/lan-1 to ${p}/lan-1`, `${d3}/lan-2 to games/lan-1`, `${d3}/up-1 to sw/lan-12`].map((x) => x.split(' to ').sort().join(' to ')).sort());
  });
  it('are not mentioned when they are all in the record', () => {
    const done = siteOf([core, box(3)], { cables: [cord('sw/lan-12', 'd3/lan-1')] });
    const [s] = find(done, { ...both, hosts: [CORE_HOST, garage], links: both.links.slice(0, 2) });
    expect(s.detail).toMatch(/goes by Garage switch\.$/);
  });
  it('are left where they are while something else would move one of them', () => {
    // The record has the box on port 12, where the switch now sees a camera.
    const moved = siteOf([core, box(61), device('cam', 'camera', { name: 'Yard camera', mac: mac(60), ip: '10.20.0.60', hostname: 'cam' })], { cables: [cord('sw/lan-12', 'd61/lan-2')] });
    const now = { hosts: [CORE_HOST, laptop(61), host({ mac: mac(60), ips: ['10.20.0.60'], kind: 'camera', name: 'cam' })], switches: [view(CORE_HOST.key, [port(12, { up: true, macs: [mac(60)] })])], links: [seenLink(CORE_HOST.key, 12, keyOf(mac(60)), { confidence: 'certain' })] };
    const [s, ...more] = find(moved, now);
    expect(titles([s, ...more])).toEqual(['Core switch port 12 goes to Yard camera, not Device at 10.20.0.61']);
    expect(titles(find(sayYes(moved, [s]), now))).toEqual(['The network knows what Device at 10.20.0.61 is']);
    // Nobody is going to say yes to it after a no, so there is nothing to wait for.
    expect(titles(find(moved, { ...now, dismissed: [s.id] }))).toEqual(['The network knows what Device at 10.20.0.61 is']);
  });
  it('do not wait once somebody has said no', () => {
    const [, s] = find(site, both);
    expect(titles(find(site, { ...both, dismissed: [s.id] }))).toEqual([
      'Printer is on the network but not in the record', 'Core switch is plugged into Device at 10.20.0.3 port 1', 'The network knows the model and serial number of Device at 10.20.0.3',
    ]);
  });
});
