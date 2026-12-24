import { describe, expect, it } from 'vitest';
import { cablesToCsv, planCsv } from '../csv.ts';
import { demoSite } from '../demo/site.ts';
import { portsOf } from '../faceplate.ts';
import { LIBRARY } from '../library/index.ts';
import { templateOf } from '../lookup.ts';
import { makeDevice } from '../make.ts';
import { applyOps } from '../ops.ts';
import type { Site } from '../schema.ts';
import { empty, lines, load, named, wired } from './test-kit.ts';

const site = demoSite();
const SEVERAL = 'This row is about several ports. Give each cable its own row.';
const sheet = (device: string, ...ports: string[]): string => lines('Device,Port,Far end', ...ports.map((p, i) => `${device},"${p}",Laptop ${i + 1}`));
/** Which port each cable ended up in, by the name the site shows for it. */
const ends = (s: Site): string[] => wired(s).map((w) => w.replace(/( back)? to Laptop \d+$/, ''));

describe('rows about several ports', () => {
  it.each(['1-4', '5 - 8', '9–12', '19 & 20', '21,22', '23+24', '1, 2 and 3', '1 to 4', '1..4', 'Ports 1-4', 'Gi1/0/1-4', 'Gi1/0/1 - Gi1/0/4', '1-4 front'])('asks for a row for each cable when the port is “%s”', (ports) => {
    expect(planCsv(empty, sheet('SW1', ports))).toMatchObject({ ops: [], problems: [{ row: 2, message: SEVERAL }] });
    expect(planCsv(site, sheet('Core switch', ports.replace(/\d+/g, (n) => (Number(n) > 1 ? `${Number(n) + 28}` : '30'))))).toMatchObject({ ops: [], problems: [{ row: 2, message: SEVERAL }] });
  });
  it('says so whichever end the ports are on, and carries on with the rest', () => {
    const { site: s, plan } = load(empty, lines('From device,From port,To device,To port', 'SW1,1-4,PP-A,1-4', 'SW1,5,PP-A,5', 'SW1,6,PP-A,7-9'));
    expect(plan.problems).toEqual([{ row: 2, message: SEVERAL }, { row: 4, message: SEVERAL }]);
    expect(wired(s)).toEqual(['SW1 port 5 to PP-A port 5']);
    // The sheet still says how big the panel is, so the rows fit once they are written out.
    expect(portsOf(templateOf(s, named(s, 'PP-A'))).has('p-9')).toBe(true);
  });
  it('knows a slot and a port when it sees one', () => {
    for (const ports of [['1-1', '1-2', '1-3', '1-12'], ['1-1'], ['2-1', '1-4'], ['1-04', '1-05'], ['3/4'], ['PP1-07']]) {
      const { site: s, plan } = load(empty, sheet('PP1', ...ports));
      expect(plan.problems, ports.join()).toEqual([]);
      expect(s.cables.length, ports.join()).toBe(ports.length);
    }
    // One panel in the sheet shows how the rest are numbered.
    const { plan } = load(empty, lines('Panel,Port,Far end', 'PP1,1-1,Laptop 1', 'PP1,1-2,Laptop 2', 'PP2,1-3,Laptop 3'));
    expect(plan.problems).toEqual([]);
  });
  it('takes a port somebody really called that', () => {
    const labelled = applyOps(site, [{ op: 'port.update', deviceId: 'core', portId: 'lan-30', patch: { label: '29-32' } }]).site;
    const { site: s, plan } = load(labelled, sheet('Core switch', '29-32'));
    expect(plan.problems).toEqual([]);
    expect(s.cables.at(-1)?.a).toMatchObject({ portId: 'lan-30' });
  });
});

describe('ports on stacks and modules', () => {
  /** Every name has a jack to itself, it reads back the same, and nothing is refused. */
  const check = (text: string, want?: string[]): Site => {
    const { site: s, plan } = load(empty, text);
    expect(plan.problems, text).toEqual([]);
    if (want) expect(ends(s), text).toEqual(want);
    expect(planCsv(s, text), text).toMatchObject({ ops: [], problems: [] });
    expect(planCsv(s, cablesToCsv(s)), text).toMatchObject({ ops: [], problems: [] });
    return s;
  };
  it('gives each switch in a stack ports of its own, with the names from the sheet', () => {
    check(sheet('SW1', 'Gi1/0/1', 'Gi2/0/1'), ['SW1 port Gi1/0/1', 'SW1 port Gi2/0/1']);
    const s = check(sheet('SW1', 'Gi1/0/1', 'Gi1/0/24', 'Gi2/0/1', 'Gi2/0/24'));
    expect(Object.entries(named(s, 'SW1').ports).map(([id, p]) => [id, p.label])).toEqual([['lan-1', 'Gi1/0/1'], ['lan-24', 'Gi1/0/24'], ['lan-25', 'Gi2/0/1'], ['lan-48', 'Gi2/0/24']]);
  });
  it('gives each module ports of its own', () => {
    check(sheet('SW1', 'A1', 'B1'), ['SW1 port A1', 'SW1 port B1']);
    check(sheet('Panel', '1A', '1B', '2A', '2B'), ['Panel port 1A', 'Panel port 1B', 'Panel port 2A', 'Panel port 2B']);
    // Only one letter is just how the ports are numbered.
    expect(named(check(sheet('SW1', 'A1', 'A2', 'A3')), 'SW1').ports).toEqual({});
  });
  it('keeps the names a maker uses for its slower and faster ports', () => {
    const s = check(sheet('EX1', 'ge-0/0/0', 'ge-0/0/1', 'xe-0/1/0'), ['EX1 port ge-0/0/0', 'EX1 port ge-0/0/1', 'EX1 port xe-0/1/0']);
    expect(named(s, 'EX1').kind).toBe('switch');
    expect(Object.keys(named(s, 'EX1').ports)).toEqual(['lan-1', 'lan-2', 'sfp-1']);
    // Slots beside the ordinary ports, which count from 1 again.
    const cisco = check(sheet('SW1', 'Gi1/0/1', 'Gi1/0/24', 'Gi1/1/1', 'Te1/1/2'));
    expect(cisco.cables.map((c) => c.a.type === 'port' && c.a.portId)).toEqual(['lan-1', 'lan-24', 'sfp-1', 'sfp-2']);
  });
  it('draws a stack tall enough when one switch would not do', () => {
    const names = [1, 2].flatMap((unit) => Array.from({ length: 48 }, (_, i) => `Gi${unit}/0/${i + 1}`));
    const s = check(sheet('SW1', ...names));
    const t = templateOf(s, named(s, 'SW1'));
    expect([t.model, t.units, new Set(s.cables.map((c) => c.a.type === 'port' && c.a.portId)).size]).toEqual(['96-port switch', 2, 96]);
    // Four more after that, in a sheet that says nothing about the first ones.
    expect(load(s, 'Device,Port,Far end\nSW1,Gi2/0/49,Laptop 200').plan.problems).toEqual([{ row: 2, message: 'SW1 does not have a port called Gi2/0/49.' }]);
  });
  it('carries on with the same names when a later sheet mentions more of them', () => {
    const s = check(sheet('SW1', 'Gi1/0/1', 'Gi1/0/20', 'Gi2/0/1', 'Gi2/0/20'));
    const more = load(s, 'Device,Port,Far end\nSW1,Gi2/0/7,Laptop 50\nSW1,Gi1/0/8,Laptop 51\nSW1,Gi3/0/1,Laptop 52');
    expect(more.plan.problems).toEqual([{ row: 4, message: 'SW1 does not have a port called Gi3/0/1.' }]);
    expect(more.site.cables.slice(-2).map((c) => c.a.type === 'port' && c.a.portId)).toEqual(['lan-31', 'lan-8']);
    const juniper = check(sheet('EX1', 'ge-0/0/0', 'ge-0/0/1', 'ge-0/0/2'));
    expect(load(juniper, 'Device,Port,Far end\nEX1,ge-0/0/4,Laptop 50').site.cables.at(-1)?.a).toMatchObject({ portId: 'lan-5' });
  });
  it('never takes a second switch in a stack for the one on record', () => {
    const { plan } = load(site, sheet('Core switch', 'Gi1/0/30', 'Gi2/0/30', 'Gi2/0/31'));
    expect(plan.problems).toEqual([{ row: 3, message: 'Core switch does not have a port called Gi2/0/30.' }, { row: 4, message: 'Core switch does not have a port called Gi2/0/31.' }]);
  });
  it('takes two ways to write one port for the same one', () => {
    const { plan } = load(empty, lines('Device,Port,Far end', 'SW1,5,Laptop 1', 'SW1,Gi1/0/5,Laptop 2', 'SW1,Port 05,Laptop 3', 'SW1,6 (PoE),Laptop 4'));
    expect(plan.problems).toEqual([{ row: 3, message: 'SW1 port 5 is already used by row 2.' }, { row: 4, message: 'SW1 port 5 is already used by row 2.' }]);
  });
  it('makes room for every name on small gear too', () => {
    const s = check(sheet('Reception PC', 'Ethernet', 'Wi-Fi'), ['Reception PC port Ethernet', 'Reception PC port Wi-Fi']);
    expect(templateOf(s, named(s, 'Reception PC')).model).toBe('Computer with 2 network ports');
    check(sheet('Lounge AP', 'eth0', 'eth1'), ['Lounge AP port eth0', 'Lounge AP port eth1']);
    check(sheet('Router', '0', '1', '2'), ['Router port 0', 'Router port 1', 'Router port 2']);
  });
  it('goes by the number on the box, even where that port is for the internet', () => {
    const [hex, ultra] = ['mikrotik-hex', 'ubnt-ucg-ultra'].map((id) => LIBRARY.find((t) => t.id === id)!);
    const home = applyOps(empty, [hex, ultra].flatMap((template) => [{ op: 'template.put' as const, template }, { op: 'device.add' as const, device: makeDevice({ name: template.model, kind: 'router', templateId: template.id, place: { type: 'room', roomId: null, spot: '' } }) }])).site;
    const ports = (name: string, ...said: string[]) => { const p = load(home, sheet(name, ...said)); expect(p.plan.problems).toEqual([]); return p.site.cables.map((c) => c.a.type === 'port' && c.a.portId); };
    expect(ports('hEX', 'ether1', 'ether2', 'ether5')).toEqual(['wan-1', 'lan-1', 'lan-4']);
    expect(ports('UCG-Ultra', '5', 'Port 4')).toEqual(['wan-1', 'lan-4']);
    expect(ports('UCG-Ultra', 'WAN', '1')).toEqual(['wan-1', 'lan-1']);
  });
  it('knows what a port is there for by the words people have for that', () => {
    // On the sample's server that port is printed 'Remote'.
    for (const word of ['iLO', 'iDRAC', 'IPMI', 'Management', 'mgmt port']) {
      const { site: s, plan } = load(site, `Device,Port,Far end,Far port\nCore switch,30,Brew server,${word}`);
      expect([plan.problems, s.cables.at(-1)?.b], word).toMatchObject([[], { deviceId: 'server', portId: 'mgmt-1' }]);
    }
    // Several of a sort are no telling which one.
    expect(load(site, 'Device,Port,Far end,Far port\nCore switch,30,Brew server,NIC').plan.problems).toEqual([{ row: 2, message: 'Brew server does not have a port called NIC.' }]);
    expect(named(check(sheet('Rack server', 'iLO', 'NIC 1')), 'Rack server').ports).toMatchObject({ 'mgmt-1': { label: 'iLO' } });
  });
  it('knows a port that is called back from the back of a panel', () => {
    const [nas] = LIBRARY.filter((t) => t.groups.some((g) => g.labels.includes('USB back')));
    const home = applyOps(site, [
      { op: 'template.put', template: nas }, { op: 'device.add', device: makeDevice({ name: 'Shelf box', kind: 'storage', templateId: nas.id, place: { type: 'room', roomId: null, spot: '' } }) },
      { op: 'port.update', deviceId: 'core', portId: 'lan-30', patch: { label: 'Printer (back)' } }, { op: 'port.update', deviceId: 'core', portId: 'lan-31', patch: { label: 'back' } },
    ]).site;
    const s = load(home, lines('Device,Port,Far end,Room', 'Shelf box,USB back,,Drawer', 'Core switch,Printer (back),Laptop 1,', 'Core switch,back,Laptop 2,')).site;
    expect(wired(s).filter((w) => /Shelf box|Laptop/.test(w))).toEqual(['Core switch port Printer (back) to Laptop 1', 'Core switch port back to Laptop 2', 'Shelf box port USB back to Drawer']);
    expect(planCsv(s, cablesToCsv(s))).toMatchObject({ ops: [], problems: [] });
  });
  it('keeps the maker’s own word for a port that is drawn with another', () => {
    const s = check(sheet('Shed router', 'ether1', 'ether2'), ['Shed router port ether1', 'Shed router port ether2']);
    expect(Object.keys(named(s, 'Shed router').ports)).toEqual(['lan-1', 'lan-2']);
    // 'Port 1' says no more than 'LAN 1' does.
    expect(named(check(sheet('Shed router', 'Port 1', '2')), 'Shed router').ports).toEqual({});
  });
  it('gives any names at all a port each, and finds them again', () => {
    // A small generator of its own, so that a failure happens again the next time.
    let seed = 7;
    const dice = (n: number): number => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const styles: ((n: number, k: number) => string)[] = [(n) => `${n}`, (n) => `Port ${n}`, (n, k) => `Gi${k}/0/${n}`, (n, k) => `${'ABCD'[k]}${n}`, (n, k) => `${n}${'abcd'[k]}`, (n, k) => `ge-${k}/0/${n}`, (n, k) => `Te${k}/1/${n}`, (n) => `SFP ${n}`, (n) => `eth${n}`, (n) => `ether${n}`, (n) => `WAN ${n}`, (_, k) => ['Uplink', 'MGMT', 'iLO', 'Spare port'][k]];
    for (let round = 0; round < 60; round++) {
      const use = Array.from({ length: 1 + dice(3) }, () => styles[dice(styles.length)]);
      const names = [...new Set(Array.from({ length: 1 + dice(70) }, () => use[dice(use.length)](dice(30), dice(4))))];
      const text = sheet(['SW1', 'PP-A', 'Server', 'Mystery box', 'Till counter'][dice(5)], ...names);
      const { site: s, plan } = load(empty, text);
      expect(plan.problems.filter((p) => !/already used by row/.test(p.message)), text).toEqual([]);
      expect(planCsv(s, text).ops, text).toEqual([]);
      expect(planCsv(s, cablesToCsv(s)), text).toMatchObject({ ops: [], problems: [] });
    }
  });
});
