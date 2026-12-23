import { describe, expect, it } from 'vitest';
import type { SwitchPort, SwitchView } from '../../shared/schema.ts';
import type { Found } from '../net/group.ts';
import { type Clue, clue } from '../names/clues.ts';
import type { HostHint } from '../switches.ts';
import { type Book, type BookOptions, type Entry, keyOf, openBook } from './book.ts';

const mac = (n: number, block = '00:00:5e'): string => `${block}:00:53:${n.toString(16).padStart(2, '0')}`;
const key = (n: number): string => mac(n).replaceAll(':', '-');
const ip = (n: number): string => `10.20.0.${n}`;
const found = (n: number, m = mac(n), more: Partial<Found> = {}): Found => ({ mac: m, ips: [ip(n)], rtt: 1, self: false, shared: '', doubtful: false, ...more });
const hint = (h: Partial<HostHint>): HostHint => ({ mac: '', ip: '', name: '', source: 'snmp', maker: '', model: '', system: '', kind: null, wifiVia: '', because: '', online: true, ...h });
const port = (index: number, macs: string[] = []): SwitchPort => ({ index, name: `Port ${index}`, alias: '', number: index, kind: 'rj45', up: true, enabled: true, speed: 1000, maxSpeed: 1000, watts: null, poe: 'none', vlan: '', macs, neighbour: null, errors: null });
const view = (hostKey: string, ports: SwitchPort[] = [port(1)], more: Partial<SwitchView> = {}): SwitchView => ({ hostKey, name: 'sbc-core', maker: 'Ubiquiti', model: 'USW-24', serial: '', firmware: '', source: 'snmp', ports, ...more });
const open = (list: Found[], clues: Clue[] = [], more: Partial<BookOptions> = {}): Book => openBook({
  found: list, clues, called: (x) => x.startsWith('10.20.0.'), gateways: [ip(1)], machine: 'sbc-vm1.brewery.example', own: new Map(), makerOf: (e) => (e.mac === mac(4) ? 'Synology' : ''), ...more,
});
const at = (book: Book, address: string): Entry | undefined => book.entries().find((e) => e.ips.includes(address));
const summary = (book: Book): string[] => book.entries().map((e) => `${keyOf(e)} ${e.ips.join(' ')}`.trim());

describe('what the scan found itself', () => {
  it('puts what each address said with its device', () => {
    const book = open([found(5, mac(5), { ips: [ip(5), ip(6)] }), found(7)], [clue(ip(6), 'dns', { name: 'sbc-nas' }), clue(ip(7), 'mdns', { name: 'Office printer' })]);
    expect(book.entries().map((e) => [keyOf(e), e.clues.map((c) => c.name)])).toEqual([[key(5), ['sbc-nas']], [key(7), ['Office printer']]]);
  });
  it('takes a far device’s own word for its hardware address, and notices when two addresses are one device', () => {
    const said = (n: number): Clue => clue(ip(n), 'ubnt', { mac: mac(9), name: 'sbc-gw' });
    const book = open([found(1, ''), found(2, ''), found(3, '')], [said(1), said(2)]);
    expect(summary(book)).toEqual([`${key(9)} ${ip(1)} ${ip(2)}`, 'ip-10-20-0-3 10.20.0.3']);
    expect(book.entries()[0].clues).toHaveLength(2);
  });
  it('does not let a device talk us out of the hardware address we saw', () => {
    expect(summary(open([found(4)], [clue(ip(4), 'netbios', { mac: mac(99) })]))).toEqual([`${key(4)} ${ip(4)}`]);
  });
});

describe('describing them', () => {
  it('works out everything about each device', () => {
    const hosts = open([found(1), found(4), found(14, mac(14), { self: true })], [clue(ip(4), 'dns', { name: 'sbc-nas.brewery.example' })], { ipv6: new Map([[mac(4), ['fd00::4']]]) }).hosts('2026-01-01T00:00:00.000Z');
    expect(hosts.map((h) => [h.key, h.name, h.kind, h.maker, h.ips])).toEqual([
      [key(1), '', 'router', '', [ip(1)]], [key(4), 'sbc-nas', 'storage', 'Synology', [ip(4), 'fd00::4']], [key(14), 'sbc-vm1', 'server', '', [ip(14)]],
    ]);
  });
  it('still lists a device it can’t describe, and says there was a problem', () => {
    const problems: unknown[] = [];
    const hosts = open([found(1), found(4)], [], { makerOf: (e) => { if (e.mac === mac(4)) throw new Error('bang'); return ''; }, onProblem: (p) => problems.push(String(p)) }).hosts('2026-01-01T00:00:00.000Z');
    expect(hosts.map((h) => [h.key, h.kind])).toEqual([[key(1), 'router'], [key(4), 'other']]);
    expect(problems).toEqual(['Error: bang']);
  });
});

describe('what switches and consoles say', () => {
  it('adds to a device it knows, by hardware address first', () => {
    const book = open([found(4), found(5)]);
    book.hear([hint({ mac: mac(5), ip: ip(5), name: 'Till 1', source: 'unifi', kind: 'till', because: 'The console says it is a till' })]);
    expect(summary(book)).toEqual([`${key(4)} ${ip(4)}`, `${key(5)} ${ip(5)}`]);
    expect(at(book, ip(5))).toMatchObject({ told: [{ kind: 'till', because: 'The console says it is a till' }], clues: [{ name: 'Till 1', source: 'unifi' }] });
  });
  it('learns the hardware address of a far device', () => {
    const book = open([found(40, '')]);
    book.hear([hint({ mac: mac(40), ip: ip(40), online: false, because: 'sbc-gw remembers its hardware address' })]);
    expect(summary(book)).toEqual([`${key(40)} ${ip(40)}`]);
    expect(at(book, ip(40))?.online).toBe(true); // we heard from it ourselves
  });
  it('sees one device when it announces itself with another of its own addresses', () => {
    const book = open([found(2)]);
    book.hear([hint({ mac: mac(0xf2), ip: ip(2), name: 'sbc-core', source: 'lldp', kind: 'switch', because: 'It announces itself to sbc-bar on port 8' })]);
    expect(summary(book)).toEqual([`${key(2)} ${ip(2)}`]);
    // Later hints under the other address land in the same place.
    book.hear([hint({ mac: mac(0xf2), model: 'USW-24' })]);
    expect(summary(book)).toHaveLength(1);
    expect(at(book, ip(2))?.clues.map((c) => c.model)).toEqual(['', 'USW-24']);
  });
  it('keeps two devices apart when one only claims the other’s address, as gear fresh from its box does', () => {
    const book = open([found(1)]);
    book.hear([hint({ mac: mac(8, '00:00:0c'), ip: ip(1), name: 'new-switch', source: 'lldp' })]);
    expect(summary(book)).toEqual([`${key(1)} ${ip(1)}`, '00-00-0c-00-53-08']);
    expect(at(book, ip(1))?.clues).toEqual([]);
  });
  it('keeps somebody who used to have an address apart from whoever has it now', () => {
    const book = open([found(30)]);
    book.hear([hint({ mac: mac(0x31), ip: ip(30), name: 'Old laptop', source: 'unifi', online: false })]);
    expect(book.entries().map((e) => [keyOf(e), e.ips, e.online])).toEqual([[key(30), [ip(30)], true], [key(0x31), [], false]]);
  });
  it('creates devices nobody else noticed', () => {
    const book = open([]);
    book.hear([
      hint({ mac: mac(60), because: 'sbc-core hears it on port 14' }), hint({ ip: '10.30.0.9', name: 'far-switch', source: 'lldp', kind: 'switch', because: 'x' }),
      hint({ mac: 'ff:ff:ff:ff:ff:ff' }), hint({ mac: 'nonsense', ip: 'rubbish' }), hint({ name: 'nobody' }),
    ]);
    expect(book.entries().map((e) => [keyOf(e), e.ips, e.online])).toEqual([[key(60), [], true], ['ip-10-30-0-9', ['10.30.0.9'], true]]);
  });
  it('believes our own calls over an address someone remembers, but welcomes addresses we never called', () => {
    const book = open([found(5)]);
    book.hear([hint({ mac: mac(5), ip: ip(99) }), hint({ mac: mac(5), ip: '10.30.0.5' })]);
    expect(book.entries()[0].ips).toEqual([ip(5), '10.30.0.5']);
  });
  it('knows this computer when a switch hears it', () => {
    const book = open([], [], { own: new Map([[mac(14), '10.99.0.14']]) });
    book.hear([hint({ mac: mac(14), ip: '10.99.0.14', because: 'sbc-core hears it on port 5' })]);
    expect(book.entries()[0]).toMatchObject({ self: true, ips: ['10.99.0.14'] });
  });
  it('joins an address and a hardware address found apart', () => {
    const book = open([found(7), found(8, '')]);
    book.hear([hint({ mac: mac(7), ip: ip(8) })]);
    expect(summary(book)).toEqual([`${key(7)} ${ip(7)} ${ip(8)}`]);
  });
  it('says which access point a device is on, by the key that access point ends up with', () => {
    const book = open([found(3, ''), found(11)]);
    book.hear([hint({ mac: mac(11), wifiVia: 'ip-10-20-0-3' }), hint({ mac: mac(3), ip: ip(3), kind: 'access-point', because: 'x' }), hint({ mac: mac(12), wifiVia: key(77) })]);
    expect(at(book, ip(11))?.wifiVia).toBe(key(3));
    expect(book.entries().find((e) => e.mac === mac(12))?.wifiVia).toBe(''); // nobody has ever heard of that one
  });
});

describe('matching switches to devices', () => {
  it('follows a switch whose key changed when its hardware address was learned', () => {
    const book = open([found(2, '')]);
    book.hear([hint({ mac: mac(2), ip: ip(2), kind: 'switch', because: 'x' })]);
    expect(book.seat([view('ip-10-20-0-2')]).map((v) => v.hostKey)).toEqual([key(2)]);
  });
  it('adds a switch nobody mentioned', () => {
    const book = open([]);
    expect(book.seat([view(key(2), [port(1), port(2)]), view('ip-10-20-0-3'), view('what-is-this')]).map((v) => v.hostKey)).toEqual([key(2), 'ip-10-20-0-3']);
    expect(book.entries()[0]).toMatchObject({ mac: mac(2), online: true, told: [{ kind: 'switch', because: 'It told us about its 2 ports' }], clues: [{ name: 'sbc-core', model: 'USW-24' }] });
    expect(book.entries()[1].ips).toEqual([ip(3)]);
  });
  it('keeps one answer for each switch: the one that knows more', () => {
    const book = open([found(2)]);
    const [snmp, unifi] = [view(key(2), [port(1), port(2)]), view('ip-10-20-0-2', [port(1, [mac(7)]), port(2, [mac(8)])], { source: 'unifi' })];
    expect(book.seat([snmp, unifi])).toEqual([{ ...unifi, hostKey: key(2) }]);
    expect(book.seat([unifi, snmp])).toEqual([{ ...unifi, hostKey: key(2) }]);
  });
});
