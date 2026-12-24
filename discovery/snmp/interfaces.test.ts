import { describe, expect, it } from 'vitest';
import { type Clues, type Interface, isSocket, namesOf, readNumber, readSockets } from './interfaces.ts';

const make = (index: number, name: string, about = '', p: Partial<Interface> = {}): Interface =>
  ({ index, name, about, alias: '', type: 6, mac: '', enabled: true, up: true, missing: false, speed: 1000, errors: null, ...p });
const many = (n: number, name: (i: number) => string, p: Partial<Interface> = {}, from = 1): Interface[] => Array.from({ length: n }, (_, i) => make(from + i, name(from + i), '', p));
const NONE: Clues = { poe: new Set(), sfp: new Set(), bridged: new Set() };
const NOTHING = new Set<string>();
const read = (all: Interface[], clues: Partial<Clues> = {}) => readSockets(all, { ...NONE, ...clues });
const kinds = (all: Interface[], clues?: Partial<Clues>): string => read(all, clues).map((s) => s.kind).join(' ');

describe('which interfaces are sockets', () => {
  it.each([
    'Vlan10', 'Vl1', 'VLAN 20', 'Loopback0', 'lo', 'Null0', 'Tunnel1', 'Port-channel1', 'Po1', 'Trk1', 'lag 1', 'Link Aggregate 1', 'bond0', 'ae0', 'Eth-Trunk1',
    'Bridge-Aggregation1', 'br0', 'br-lan', 'bridge1', 'switch0', 'CPU Interface for Slot: 5 Port: 1', 'wlan0', 'ath1', 'wlp3s0', 'StackPort1', 'AppGigabitEthernet1/0/1', 'veth12ab', 'docker0', 'pppoe-out1', 'irb', 'vme',
  ])('%s is not', (name) => { expect(isSocket(make(1, name), NOTHING, NONE.bridged)).toBe(false); });

  it.each([
    'GigabitEthernet1/0/17', 'Gi1/0/17', '17', 'A1', 'Port 17', 'port17', 'Slot: 0 Port: 17 Gigabit - Level', 'ge-0/0/16', 'ether1', 'sfp-sfpplus1', 'eth0', 'swp17', 'lan3', 'wan', 'mgmt0', 'X17', 'Ethernet1/17', 'Switch  1 - Port 17',
  ])('%s is', (name) => { expect(isSocket(make(1, name), NOTHING, NONE.bridged)).toBe(true); });

  it('goes by type as well as name, and leaves out parts that are not fitted', () => {
    expect(isSocket(make(1, 'x1', '', { type: 53 }), NOTHING, NONE.bridged)).toBe(false);
    expect(isSocket(make(1, 'x1', '', { type: 117 }), NOTHING, NONE.bridged)).toBe(true);
    expect(isSocket(make(1, 'Te1/1/1', '', { missing: true }), NOTHING, NONE.bridged)).toBe(false);
    expect(isSocket(make(4, 'x4', '', { type: 1 }), NOTHING, NONE.bridged)).toBe(false);
    expect(isSocket(make(4, 'x4', '', { type: 1 }), NOTHING, new Set([4]))).toBe(true);
  });

  it('does not count a VLAN riding on a port as another port', () => {
    const all = [make(1, 'eth0'), make(2, 'eth0.10'), make(3, '1.17')];
    expect(all.filter((i) => isSocket(i, namesOf(all), NONE.bridged)).map((i) => i.name)).toEqual(['eth0', '1.17']);
  });
});

describe('the number on the front', () => {
  it.each([
    ['Gi1/0/17', 'GigabitEthernet1/0/17', '1/0', 17], ['Gi2/0/3', 'GigabitEthernet2/0/3', '2/0', 3], ['17', '17', '', 17], ['A1', 'A1', 'A', 1],
    ['0/17', 'Slot: 0 Port: 17 Gigabit - Level', '0', 17], ['', 'RMON:10/100 Port 5 on Unit 2', '2', 5], ['', 'Port: 9', '', 9], ['Port 1/17', '', '1', 17], ['1:17', '', '1', 17],
    ['ge-0/0/0', '', '0/0', 0], ['ge-0/0/47', '', '0/0', 47], ['eth0', '', '', 0], ['ether5', '', '', 5], ['gi17', 'gigabitethernet17', '', 17], ['g17', '', '', 17],
    ['sfp1', '', '', 1], ['sfp-sfpplus2', '', '', 2], ['sfp28-2', '', '', 2], ['qsfpplus1-1', '', '', 1], ['qsfp28-2-1', '', '', 2], ['40GE1/0/2', '', '1/0', 2], ['10GE1/0/48', '', '1/0', 48],
    ['wan1', '', '', null], ['mgmt0', '', '', null], ['M-GigabitEthernet0/0/0', '', '', null], ['Management1', '', '', null], ['wan', '', '', null], ['internal', '', '', null],
  ])('%s (%s)', (name, about, on, number) => { expect(readNumber({ name, about })).toEqual({ on, number }); });

  it('leaves the management port without one', () => {
    const cisco = read([make(1, 'Fa0', 'FastEthernet0'), ...many(24, (i) => `Gi1/0/${i}`, {}, 1).map((i) => ({ ...i, index: i.index + 10_100 }))]);
    expect(cisco.map((s) => s.number)).toEqual([null, ...Array.from({ length: 24 }, (_, i) => i + 1)]);
    expect(read([make(1, 'Gi0/0'), make(2, 'Gi0/1')]).map((s) => s.number)).toEqual([0, 1]); // a small router really does have a port 0
  });
});

describe('telling SFP from copper', () => {
  const copper = (n: number): string => Array(n).fill('rj45').join(' ');
  it('from the name', () => {
    expect(kinds([make(1, 'sfp1'), make(2, 'Te1/0/1'), make(3, 'xe-0/1/0'), make(4, 'Twe1/0/1', 'TwentyFiveGigE1/0/1'), make(5, 'Fo1/1/1'), make(6, 'Hu1/0/1'), make(7, 'Tw1/0/1', 'TwoGigabitEthernet1/0/1'), make(8, 'ether1')]))
      .toBe('sfp sfp sfp sfp qsfp qsfp rj45 rj45');
  });
  it('knows a port that can power things is copper, however fast', () => {
    expect(kinds([make(1, 'Te1/0/1', '', { speed: 10_000 }), make(2, 'Te1/1/1', '', { speed: 10_000 })], { poe: new Set([1]) })).toBe('rj45 sfp');
  });
  it('from the speed, the parts list, and an add-on card', () => {
    expect(kinds([make(1, '1/1/1', '', { speed: 10_000 }), make(2, '1/1/2', '', { speed: 100_000 }), make(3, '1/1/3')], { sfp: new Set([3]) })).toBe('sfp qsfp sfp');
    expect(kinds([...many(24, (i) => `Gi1/0/${i}`), make(30, 'Gi1/1/1')])).toBe(`${copper(24)} sfp`);
  });
  it('from where they sit: 24 and 4, 48 and 4, 8 and 2, but not a full 24 or a small router', () => {
    expect(kinds(many(28, String))).toBe(`${copper(24)} sfp sfp sfp sfp`);
    expect(kinds(many(52, (i) => `0/${i}`))).toBe(`${copper(48)} sfp sfp sfp sfp`);
    expect(kinds(many(10, (i) => `Port ${i}`))).toBe(`${copper(8)} sfp sfp`);
    expect(kinds(many(24, String))).toBe(copper(24));
    expect(kinds(many(10, (i) => `eth${i}`))).toBe(copper(10));
  });
  it('keeps both units of a stack apart', () => {
    const stack = read([...many(28, (i) => `1/0/${i}`), ...many(28, (i) => `2/0/${i - 100}`, {}, 101)]);
    expect(stack.filter((s) => s.kind === 'sfp').map((s) => `${s.on} ${s.number}`)).toEqual(['1/0 25', '1/0 26', '1/0 27', '1/0 28', '2/0 25', '2/0 26', '2/0 27', '2/0 28']);
  });
});

describe('the fastest a port can go', () => {
  const max = (all: Interface[]): (number | null)[] => [...new Set(read(all).map((s) => s.maxSpeed))];
  it('goes by the name when that says', () => {
    expect(max(many(8, (i) => `Gi1/0/${i}`, { speed: 100 }))).toEqual([1000]);
    expect(max(many(8, (i) => `Fa0/${i}`, { speed: 100 }))).toEqual([100]);
  });
  it('otherwise by what its neighbours manage', () => {
    expect(max([...many(6, String, { speed: 100 }), ...many(2, String, {}, 7)])).toEqual([1000]);
    expect(max(many(8, String, { speed: 100 }))).toEqual([100]); // nobody has shown it can do more, so nothing looks slow
    expect(max(many(8, String, { speed: null, up: false }))).toEqual([null]);
  });
  it('does not call every gigabit port slow because a few special ones are faster', () => {
    const mixed = read([...many(12, String), ...many(4, String, { speed: 2500 }, 13)]);
    expect(mixed.map((s) => s.maxSpeed)).toEqual([...Array(12).fill(1000), ...Array(4).fill(2500)]);
  });
});
