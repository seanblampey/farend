import { describe, expect, it } from 'vitest';
import { portsOf } from '../faceplate.ts';
import { GENERIC } from '../library/generic.ts';
import { LIBRARY, findModel } from '../library/index.ts';
import { makeGroup, makeTemplate } from '../make.ts';
import type { PortGroup, PortKind, SwitchPort, Template } from '../schema.ts';
import { isNetwork } from './equipment.ts';
import { printedNumber, readPortName } from './port-names.ts';
import { matchPorts, portCalled } from './ports.ts';
import { port, view } from './test-kit.ts';

const drawn = (id: string): Template => GENERIC.find((t) => t.id === id)!;
const custom = (groups: PortGroup[]): Template => makeTemplate({ id: 'custom', maker: '', model: 'Custom', kind: 'switch', groups });
const lan = (count: number, p: Partial<PortGroup> = {}) => makeGroup({ id: 'lan', kind: 'rj45', count, rows: 2, ...p });
const cages = (count: number, p: Partial<PortGroup> = {}) => makeGroup({ id: 'sfp', kind: 'sfp', count, prefix: 'SFP+ ', ...p });
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

type Entry = [name: string, kind?: PortKind, p?: Partial<SwitchPort>];
/** A switch that gives names but could not say which number is printed on the front. */
const named = (list: Entry[]) => view('sw', list.map(([name, kind = 'rj45', p = {}], i) => port(i + 1, { name, kind, number: null, ...p })));
/** 'lan-17 = Gi1/0/17', in printed order. */
const lined = (t: Template, v: ReturnType<typeof view>): string[] => {
  const m = matchPorts(t, v);
  return [...portsOf(t).keys()].filter((id) => m.has(id)).map((id) => `${id} = ${m.get(id)!.name}`);
};
const only = (t: Template, ...e: Entry): string | undefined => [...matchPorts(t, named([e])).keys()][0];

const FORTY_EIGHT = drawn('gen-switch-48-poe');
const TWENTY_FOUR = drawn('gen-switch-24-poe');

describe('reading the names switches give their ports', () => {
  it('finds the number in every common style', () => {
    const n = (name: string) => readPortName(name)?.n ?? null;
    for (const name of [
      'Gi1/0/17', 'GigabitEthernet1/0/17', 'gigabitEthernet 1/0/17', 'Fa0/17', 'Eth1/17', 'Ethernet1/1/17', 'Ethernet17', 'ge-0/0/17', 'Port 17', 'port17', 'Port: 17', 'Port #17',
      'swp17', 'ether17', 'eth17', 'lan17', 'g17', 'GE17', '17', '1/17', '1/0/17', '1/g17', '0/17', 'Slot: 0 Port: 17 Gigabit - Level', 'unit 1 port 17', 'Ethernet Port on unit 1, slot 0, port 17',
      'RMON Port 17 on Unit 1', 'port1.0.17', 'gigabitEthernet 1/0/17 : copper', '1:17', '10GigabitEthernet1/2/17', '2.5GigabitEthernet1/1/17', 'X440G2-24t-10G4 Port 17', 'igb17', 'em17', 'Te1/1/17', 'Ten-GigabitEthernet1/0/17', 'XGigabitEthernet0/0/17', '10GE1/0/17', 'sfp17', 'sfp-sfpplus17', 'SFP+ 17', 'A17', 'Port 1/0/17',
    ]) expect(n(name), name).toBe(17);
    expect(['sfp28-1', 'qsfpplus1-1', 'QSFP28 1'].map(n)).toEqual([1, 1, 1]);
  });
  it('knows which names are not real ports', () => {
    for (const name of ['Vlan1', 'vlan.10', 'Vl20', 'Vlanif1', 'Vlan-interface1', 'InLoopBack0', 'Eth-Trunk1', 'Bridge-Aggregation1', 'MEth0/0/1', 'lo', 'lo0', 'Loopback0', 'Null0', 'Po1', 'Port-channel1', 'LAG 1', 'ae0', 'bond0', 'br0', 'br-lan', 'Trk1', 'eth0.10', 'ge-0/0/0.0', 'irb', 'CPU Interface for Unit: 1 Slot: 0', 'Tunnel1', 'wlan0', 'enp3s0', '', 'Uplink to office']) {
      expect(readPortName(name), name).toBeNull();
    }
  });
  it('tells stacked switches, fast ports and counting from zero apart', () => {
    expect(readPortName('Gi2/0/17')).toMatchObject({ unit: 2, fast: false, fromZero: false });
    expect(readPortName('Te1/1/1')).toMatchObject({ unit: 1, fast: true });
    expect(readPortName('ge-0/0/16')).toMatchObject({ fromZero: true, fast: false });
    expect(readPortName('xe-0/1/0')).toMatchObject({ fromZero: true, fast: true });
    expect(readPortName('Ethernet1/17')).toMatchObject({ fast: false });
    expect(['10GigabitEthernet1/2/1', '10GE1/0/1', '2.5GigabitEthernet1/1/1', 'Et17', 'et-0/0/50'].map((n) => readPortName(n)?.fast)).toEqual([true, true, false, false, true]);
  });
});

describe('reading what is printed beside a port', () => {
  it('finds the number, whatever words go with it', () => {
    expect(['17', '1 PoE in', '0/WAN', '4-PoE', '9T', '49F', '11/PoE1', '1 (SFP)', '10 WAN'].map(printedNumber)).toEqual([17, 1, 0, 4, 9, 49, 11, 1, 10]);
  });
  it('is not taken in by words, speeds, or places in a row of cages', () => {
    for (const label of ['WAN', 'LAN 1', 'SFP+ 1', 'X0/LAN', 'F1', 'C1', '10G', '10G 1', '2.5G 1', '100M', '']) expect(printedNumber(label), label).toBeNull();
  });
});

describe('lining up a switch’s own ports with the printed ones', () => {
  it('goes by the printed number on every real model we have a drawing of', () => {
    for (const t of LIBRARY) {
      const holes = [...portsOf(t).values()].filter((h) => isNetwork(h.kind) && h.group.role !== 'management' && printedNumber(h.label) !== null);
      const numbers = holes.map((h) => printedNumber(h.label)!);
      const isCombo = new Set(numbers).size < numbers.length;
      // As told by a switch that knows which of its ports are plug-in ones, and by one that doesn't.
      for (const kindOf of [(h: (typeof holes)[number]) => h.kind, ...(isCombo ? [] : [() => 'rj45' as const])]) {
        const m = matchPorts(t, view('sw', holes.map((h, i) => port(i + 1, { number: numbers[i], name: `Port ${numbers[i]}`, kind: kindOf(h) }))));
        expect(holes.filter((h, i) => m.get(h.id)?.index !== i + 1).map((h) => h.label), `${t.maker} ${t.model}`).toEqual([]);
      }
    }
  });
  it('knows the ports of firewalls by the names they have inside', () => {
    const printed = (maker: string, model: string, names: Entry[]): string[] => {
      const t = findModel(maker, model)!;
      const m = matchPorts(t, named(names));
      return [...portsOf(t).values()].flatMap((h) => (m.has(h.id) ? [`${h.label} = ${m.get(h.id)!.name}`] : [])).sort();
    };
    expect(printed('WatchGuard', 'Firebox T20', range(0, 4).map((n): Entry => [`eth${n}`]))).toEqual(['0/WAN = eth0', '1/LAN = eth1', '2 = eth2', '3 = eth3', '4 = eth4']);
    expect(printed('SonicWall', 'TZ270', range(0, 7).map((n): Entry => [`X${n}`]))).toEqual(['X0/LAN = X0', 'X1/WAN = X1', 'X2/WAN = X2', ...range(3, 7).map((n) => `X${n} = X${n}`)]);
    expect(printed('Sophos', 'XGS 87', [...range(1, 4).map((n): Entry => [`Port${n}`]), ['PortF1', 'sfp']])).toEqual(['1/LAN = Port1', '2/WAN = Port2', '3/DMZ = Port3', '4 = Port4', 'F1 = PortF1']);
  });
  it('goes by the number when the switch gives one, with SFP ports in order after the copper', () => {
    const v = view('sw', [...range(1, 48).map((n) => port(n)), ...range(49, 52).map((n) => port(n, { kind: 'sfp', name: `SFP+ ${n - 48}` }))]);
    const m = matchPorts(FORTY_EIGHT, v);
    expect(m.size).toBe(52);
    expect([m.get('lan-1')?.number, m.get('lan-48')?.number, m.get('sfp-1')?.number, m.get('sfp-4')?.number]).toEqual([1, 48, 49, 52]);
    const small = matchPorts(TWENTY_FOUR, view('sw', [...range(1, 24).map((n) => port(n)), port(25, { kind: 'sfp' }), port(26, { kind: 'sfp' })]));
    expect([small.get('sfp-1')?.number, small.get('sfp-2')?.number, small.has('sfp-3')]).toEqual([25, 26, false]);
  });
  it('believes the number over whatever someone has typed as the port’s name', () => {
    const v = view('sw', [port(17, { name: 'Till 1' }), port(1, { name: 'Uplink' }), port(2, { name: 'Trunk to 17' })]);
    expect(lined(FORTY_EIGHT, v)).toEqual(['lan-1 = Uplink', 'lan-2 = Trunk to 17', 'lan-17 = Till 1']);
    const odd = view('sw', [port(5, { name: 'Management' }), port(6, { name: 'eth0' }), port(7, { name: 'VLAN 20 printer' }), port(17, { name: 'Gi1/0/16' }), port(8, { name: 'Uplink' })]);
    expect(lined(drawn('gen-switch-8-poe'), odd)).toEqual(['lan-5 = Management', 'lan-6 = eth0', 'lan-7 = VLAN 20 printer', 'lan-8 = Uplink']);
    expect([...matchPorts(FORTY_EIGHT, odd)].find(([, p]) => p.number === 17)?.[0]).toBe('lan-17');
  });
  it('reads one name on its own', () => {
    for (const name of ['Gi1/0/17', 'GigabitEthernet1/0/17', 'ge-0/0/16', 'Port 17', 'swp17', '1/g17', 'Eth1/17']) expect(only(FORTY_EIGHT, name), name).toBe('lan-17');
    expect(only(FORTY_EIGHT, 'eth0')).toBe('lan-1');
    expect(only(FORTY_EIGHT, 'Te1/1/1', 'sfp')).toBe('sfp-1');
    expect(only(FORTY_EIGHT, 'Te1/1/1')).toBe('sfp-1'); // the switch did not say it was an SFP port, but its name does
    expect(only(FORTY_EIGHT, 'Gi1/0/50', 'sfp')).toBe('sfp-2');
    expect(only(FORTY_EIGHT, 'swp51')).toBe('sfp-3');
    expect(only(TWENTY_FOUR, 'Port 26', 'sfp')).toBe('sfp-2');
    expect(only(FORTY_EIGHT, 'xe-0/1/2', 'sfp')).toBe('sfp-3');
  });
  it('copes with a Cisco: gigabit ports, faster uplinks on their own module, and the management port', () => {
    const v = named([['Gi0/0'], ...range(1, 48).map((n): Entry => [`Gi1/0/${n}`]), ...range(1, 4).map((n): Entry => [`Te1/1/${n}`, 'sfp']), ['Vlan1'], ['Po1'], ['Null0']]);
    const m = matchPorts(FORTY_EIGHT, v);
    expect(m.size).toBe(52);
    expect(m.get('lan-1')?.name).toBe('Gi1/0/1');
    expect(m.get('sfp-4')?.name).toBe('Te1/1/4');
  });
  it('copes with uplinks listed under several names, only one of which is real', () => {
    const v = named([
      ...range(1, 48).map((n): Entry => [`Gi1/0/${n}`]), ...range(1, 4).map((n): Entry => [`Gi1/1/${n}`, 'sfp', { maxSpeed: 1000 }]),
      ...range(1, 4).map((n): Entry => [`Te1/1/${n}`, 'sfp', { maxSpeed: 10_000, up: n === 1 }]),
    ]);
    const m = matchPorts(FORTY_EIGHT, v);
    expect(range(1, 4).map((n) => m.get(`sfp-${n}`)?.name)).toEqual(['Te1/1/1', 'Te1/1/2', 'Te1/1/3', 'Te1/1/4']);
  });
  it('does not confuse two uplink modules with one listed twice', () => {
    const v = named([...range(1, 48).map((n): Entry => [`Gi1/0/${n}`]), ['Te1/0/1', 'sfp'], ['Te1/0/2', 'sfp'], ['Te1/1/1', 'sfp', { up: true }], ['Te1/1/2', 'sfp']]);
    expect(lined(FORTY_EIGHT, v).slice(-4)).toEqual(['sfp-1 = Te1/0/1', 'sfp-2 = Te1/0/2', 'sfp-3 = Te1/1/1', 'sfp-4 = Te1/1/2']);
  });
  it('copes with a Juniper, which counts from zero, whether or not zero is what is printed', () => {
    const v = named([...range(0, 23).map((n): Entry => [`ge-0/0/${n}`]), ...range(0, 23).map((n): Entry => [`ge-0/0/${n}.0`]), ['xe-0/1/0', 'sfp'], ['xe-0/1/1', 'sfp'], ['me0']]);
    const m = matchPorts(TWENTY_FOUR, v);
    expect([m.get('lan-1')?.name, m.get('lan-17')?.name, m.get('lan-24')?.name, m.get('sfp-2')?.name, m.size]).toEqual(['ge-0/0/0', 'ge-0/0/16', 'ge-0/0/23', 'xe-0/1/1', 26]);
    const fromZero = custom([lan(24, { start: 0 }), cages(2)]);
    expect(matchPorts(fromZero, v).get('lan-17')?.name).toBe('ge-0/0/16');
    // Whichever way the number was worked out, the name settles it.
    for (const number of [16, 17]) expect(matchPorts(TWENTY_FOUR, view('sw', [port(1, { name: 'ge-0/0/16', number })])).has('lan-17')).toBe(true);
  });
  it('copes with uplink modules on switches that call everything copper', () => {
    const v = named([...range(1, 48).map((n): Entry => [`Gi1/0/${n}`]), ...range(1, 4).map((n): Entry => [`Gi1/1/${n}`]), ['AppGigabitEthernet1/0/1'], ['Bluetooth0/4']]);
    expect(lined(FORTY_EIGHT, v).slice(-4)).toEqual(range(1, 4).map((n) => `sfp-${n} = Gi1/1/${n}`));
  });
  it('copes with copper ports that are faster than the rest', () => {
    const v = named([...range(1, 36).map((n): Entry => [`Tw1/0/${n}`]), ...range(37, 48).map((n): Entry => [`Te1/0/${n}`]), ...range(1, 4).map((n): Entry => [`Te1/1/${n}`, 'sfp'])]);
    const m = matchPorts(FORTY_EIGHT, v);
    expect([m.get('lan-36')?.name, m.get('lan-37')?.name, m.get('lan-48')?.name, m.get('sfp-1')?.name, m.size]).toEqual(['Tw1/0/36', 'Te1/0/37', 'Te1/0/48', 'Te1/1/1', 52]);
    const allTen = custom([lan(24, { speed: 10_000 }), cages(4)]);
    expect(matchPorts(allTen, named(range(1, 24).map((n): Entry => [`Te1/0/${n}`]))).get('lan-24')?.name).toBe('Te1/0/24');
  });
  it('copes with plug-in ports printed from zero', () => {
    const t = custom([lan(24, { start: 0 }), cages(4, { prefix: '', start: 24 })]); // printed 0 to 23, then 24 to 27
    expect(lined(t, named([['ge-0/0/0'], ['ge-0/0/23'], ['ge-0/0/24', 'sfp'], ['ge-0/0/26', 'sfp']]))).toEqual(['lan-1 = ge-0/0/0', 'lan-24 = ge-0/0/23', 'sfp-1 = ge-0/0/24', 'sfp-3 = ge-0/0/26']);
    const fibre = custom([cages(48, { prefix: '', start: 0, rows: 2 })]);
    expect(lined(fibre, named([['xe-0/0/3', 'sfp'], ['xe-0/0/47', 'sfp']]))).toEqual(['sfp-4 = xe-0/0/3', 'sfp-48 = xe-0/0/47']);
  });
  it('copes with Linux-based switches and keeps the management port out of it', () => {
    const v = named([['eth0'], ...range(1, 52).map((n): Entry => [`swp${n}`, n > 48 ? 'sfp' : 'rj45'])]);
    const m = matchPorts(FORTY_EIGHT, v);
    expect([m.get('lan-1')?.name, m.get('lan-48')?.name, m.get('sfp-1')?.name, m.size]).toEqual(['swp1', 'swp48', 'swp49', 52]);
    expect(lined(drawn('gen-switch-5'), named(range(0, 4).map((n): Entry => [`eth${n}`])))).toEqual(range(1, 5).map((n) => `lan-${n} = eth${n - 1}`));
  });
  it('copes with a switch that calls every port copper', () => {
    const m = matchPorts(FORTY_EIGHT, view('sw', range(1, 52).map((n) => port(n))));
    expect([m.get('lan-48')?.number, m.get('sfp-1')?.number, m.get('sfp-4')?.number]).toEqual([48, 49, 52]);
  });
  it('copes with older switches whose uplinks start again from one', () => {
    const v = named([...range(1, 24).map((n): Entry => [`Fa0/${n}`, 'rj45', { maxSpeed: 100 }]), ['Gi0/1'], ['Gi0/2']]);
    const withCopperUplinks = custom([lan(24, { speed: 100 }), makeGroup({ id: 'up', kind: 'rj45', count: 2, role: 'uplink' })]);
    expect(lined(withCopperUplinks, v).slice(-3)).toEqual(['lan-24 = Fa0/24', 'up-1 = Gi0/1', 'up-2 = Gi0/2']);
    const withCages = custom([lan(24, { speed: 100 }), cages(2, { prefix: 'SFP ', speed: 1000 })]);
    expect(lined(withCages, v).slice(-3)).toEqual(['lan-24 = Fa0/24', 'sfp-1 = Gi0/1', 'sfp-2 = Gi0/2']);
  });
  it('copes with modules named by letter, MikroTik names and Netgear sentences', () => {
    const hp = named([...range(1, 24).map((n): Entry => [String(n)]), ['A1', 'sfp'], ['A2', 'sfp'], ['Trk1']]);
    expect(matchPorts(TWENTY_FOUR, hp).get('sfp-2')?.name).toBe('A2');
    const tik = named([...range(1, 24).map((n): Entry => [`ether${n}`]), ['sfp-sfpplus1', 'sfp'], ['sfp-sfpplus2', 'sfp'], ['bridge']]);
    expect(matchPorts(TWENTY_FOUR, tik).get('sfp-1')?.name).toBe('sfp-sfpplus1');
    const gear = named(range(1, 52).map((n): Entry => [`Slot: 0 Port: ${n} Gigabit - Level`]));
    expect(matchPorts(FORTY_EIGHT, gear).get('sfp-4')?.name).toBe('Slot: 0 Port: 52 Gigabit - Level');
    expect(lined(FORTY_EIGHT, named([['1/g48'], ['1/xg49', 'sfp'], ['1/xg50', 'sfp']]))).toEqual(['lan-48 = 1/g48', 'sfp-1 = 1/xg49', 'sfp-2 = 1/xg50']);
  });
  it('sorts out combo ports, where one number has a copper socket and an SFP one', () => {
    const both = custom([lan(24), cages(2, { prefix: '', start: 23, speed: 1000 })]); // printed 23 and 24 twice
    const v = (kind: PortKind) => view('sw', [...range(1, 23).map((n) => port(n)), port(24, { kind, up: true })]);
    expect(matchPorts(both, v('sfp')).get('sfp-2')?.number).toBe(24);
    expect(matchPorts(both, v('sfp')).has('lan-24')).toBe(false);
    expect(matchPorts(both, v('rj45')).get('lan-24')?.number).toBe(24);
    expect(matchPorts(both, v('rj45')).has('sfp-2')).toBe(false);
    const worded = custom([lan(24), cages(2, { prefix: 'SFP ', speed: 1000 })]); // printed SFP 1 and SFP 2
    expect(matchPorts(worded, v('sfp')).get('sfp-2')?.number).toBe(24);
    const listedTwice = view('sw', [...range(1, 24).map((n) => port(n)), port(123, { number: 23, kind: 'sfp' }), port(124, { number: 24, kind: 'sfp' })]);
    expect(['lan-23', 'lan-24', 'sfp-1', 'sfp-2'].map((id) => matchPorts(worded, listedTwice).get(id)?.index)).toEqual([23, 24, 123, 124]);
  });
  it('takes only the first switch of a stack', () => {
    const v = named([2, 1].flatMap((unit) => [...range(1, 24).map((n): Entry => [`Gi${unit}/0/${n}`]), [`Te${unit}/0/1`, 'sfp'], [`Te${unit}/0/2`, 'sfp']] as Entry[]));
    const m = matchPorts(TWENTY_FOUR, v);
    expect([m.get('lan-1')?.name, m.get('lan-24')?.name, m.get('sfp-1')?.name, m.size]).toEqual(['Gi1/0/1', 'Gi1/0/24', 'Te1/0/1', 26]);
  });
  it('matches ports with words printed on them', () => {
    const v = view('sw', range(1, 9).map((n) => port(n)));
    expect(lined(drawn('gen-switch-8-poe'), v).at(-1)).toBe('up-1 = Port 9');
    const wall = named([['wan1'], ['wan2'], ...range(1, 6).map((n): Entry => [`lan${n}`]), ['mgmt0']]);
    expect(lined(drawn('gen-firewall-1u'), wall)).toEqual(['wan-1 = wan1', 'wan-2 = wan2', ...range(1, 6).map((n) => `lan-${n} = lan${n}`)]);
    const router = named(range(1, 5).map((n): Entry => [`ether${n}`]));
    expect(lined(drawn('gen-router'), router)).toEqual(['wan-1 = ether1', ...range(1, 4).map((n) => `lan-${n} = ether${n + 1}`)]);
    expect(lined(custom([lan(8), makeGroup({ id: 'mgmt', kind: 'rj45', count: 1, labels: ['MGMT'], role: 'management' })]), named([...range(1, 8).map((n): Entry => [`Eth1/${n}`]), ['mgmt0']])).at(-1)).toBe('mgmt-1 = mgmt0');
  });
  it('keeps SFP and QSFP ports apart', () => {
    const big = custom([cages(48, { prefix: '', rows: 2 }), makeGroup({ id: 'qsfp', kind: 'qsfp', count: 6, prefix: 'QSFP ', rows: 2 })]);
    const v = view('sw', [...range(1, 48).map((n) => port(n, { kind: 'sfp' })), ...range(49, 54).map((n) => port(n, { kind: 'qsfp' }))]);
    expect(matchPorts(big, v).get('qsfp-6')?.number).toBe(54);
    const some = named([['xe-0/0/3', 'sfp'], ['et-0/0/50', 'qsfp']]);
    expect(lined(big, some)).toEqual(['sfp-4 = xe-0/0/3', 'qsfp-3 = et-0/0/50']);
  });
  it('leaves out what it can’t place', () => {
    expect(lined(drawn('gen-switch-8'), view('sw', range(1, 10).map((n) => port(n, n > 8 ? { kind: 'sfp' } : {})))).length).toBe(8);
    expect(lined(TWENTY_FOUR, named([['Uplink to office'], ['something']]))).toEqual([]);
    expect(lined(drawn('gen-ap'), view('sw', []))).toEqual([]);
    expect(lined(drawn('gen-ups-2u'), view('sw', range(1, 30).map((n) => port(n)))).length).toBeLessThanOrEqual(1); // power outlets are not network ports
  });
  it('never gives one printed port to two switch ports, or one switch port to two printed ones', () => {
    let seed = 7;
    const roll = (n: number): number => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const styles = [(n: number) => `Gi1/0/${n}`, (n: number) => `Te1/1/${n}`, (n: number) => `ge-0/0/${n}`, (n: number) => `Port ${n}`, (n: number) => `swp${n}`, (n: number) => `eth${n}`, (n: number) => `Gi2/0/${n}`, (n: number) => `sfp-sfpplus${n}`, () => 'Vlan1', () => 'Shed'];
    const kinds: PortKind[] = ['rj45', 'rj45', 'sfp', 'qsfp', 'fiber', 'console'];
    for (let round = 0; round < 400; round++) {
      const v = view('sw', Array.from({ length: roll(60) }, (_, i) => {
        const n = roll(56);
        return port(i + 1, { name: styles[roll(styles.length)](n), number: roll(3) ? null : n, kind: kinds[roll(kinds.length)], up: roll(2) === 0 });
      }));
      for (const t of [FORTY_EIGHT, TWENTY_FOUR, drawn('gen-router'), drawn('gen-switch-8-poe')]) {
        const m = matchPorts(t, v);
        expect(new Set([...m.values()].map((p) => p.index)).size).toBe(m.size);
        for (const id of m.keys()) expect(portsOf(t).has(id)).toBe(true);
      }
    }
  });
  it('works each pair of equipment and switch out only once', () => {
    const v = view('sw', [port(1)]);
    expect(matchPorts(TWENTY_FOUR, v)).toBe(matchPorts(TWENTY_FOUR, v));
  });
});

describe('finding the port the far end says it is using', () => {
  it('reads what neighbours announce', () => {
    expect(portCalled(TWENTY_FOUR, 'SFP+ 1', 'sfp')).toBe('sfp-1');
    expect(portCalled(TWENTY_FOUR, 'Gi1/0/3', 'rj45')).toBe('lan-3');
    expect(portCalled(drawn('gen-ap'), 'eth0', 'rj45')).toBe('lan-1');
    expect(portCalled(TWENTY_FOUR, '', 'rj45')).toBeNull();
    expect(portCalled(TWENTY_FOUR, '00:00:5e:00:53:01', 'rj45')).toBeNull();
  });
});
