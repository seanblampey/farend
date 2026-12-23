import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../../shared/library/index.ts';
import { makeGroup, makeTemplate } from '../../../shared/make.ts';
import type { Template } from '../../../shared/schema.ts';
import { facingSide, fastest, fullName, groupAbout, groupWords, inFacts, mm, namesOf, portCount, portLines, sizeLine } from './glance.ts';

const lib = (id: string): Template => LIBRARY.find((t) => t.id === id)!;

describe('what a type says at a glance', () => {
  it('adds up ports of the same socket and speed, and says how many have PoE', () => {
    expect(portLines(lib('gen-switch-48-poe'))).toEqual(['48 ports at 1 Gb, all with PoE+', '4 SFP+ ports at 10 Gb']);
    expect(portLines(lib('ubnt-usw-24-poe'))).toEqual(['24 ports at 1 Gb, 16 with PoE+', '2 SFP ports at 1 Gb']);
    expect(portLines(lib('ubnt-usw-pro-48-poe'))).toEqual(['48 ports at 1 Gb, 40 with PoE+, 8 with PoE++', '4 SFP+ ports at 10 Gb']);
    expect(portLines(lib('ubnt-udm-se'))[0]).toBe('8 ports at 1 Gb, 6 with PoE, 2 with PoE+');
  });

  it('leaves the speed off a patch panel, and names other sockets plainly', () => {
    expect(portLines(lib('gen-panel-24'))).toEqual(['24 ports']);
    expect(portLines(lib('gen-panel-fiber'))).toEqual(['12 fibre ports']);
    expect(portLines(lib('gen-pdu-1u'))).toEqual(['8 power outlets']);
    expect(portLines(lib('gen-modem-cable'))).toEqual(['1 port at 1 Gb', '1 coax socket']);
    expect(portLines(lib('gen-blank-1u'))).toEqual([]);
  });

  it('counts a fibre panel’s ports, and gives no panel a speed', () => {
    expect(['gen-switch-24', 'gen-panel-24', 'gen-panel-fiber', 'gen-pdu-1u'].map((id) => portCount(lib(id)))).toEqual([24, 24, 12, 0]);
    expect(['gen-switch-24', 'gen-panel-24', 'gen-panel-fiber', 'gen-pdu-1u'].map((id) => fastest(lib(id)))).toEqual([1000, 0, 0, 0]);
  });

  it('knows gear that gives PoE from gear that runs on it', () => {
    expect(portLines(lib('gen-ap'))).toEqual(['1 port at 1 Gb, runs on PoE+']);
    const phone = lib('yealink-sip-t54w'); // one port to the wall, one for the computer beside it
    expect(portLines(phone)).toEqual(['2 ports at 1 Gb, runs on PoE']);
    expect(phone.groups.filter((g) => g.kind === 'rj45').map((g) => groupAbout(phone, g)).toSorted()).toEqual(['1 Gb', '1 Gb, runs on PoE']);
    expect(portLines(lib('ubnt-u6-iw'))).toEqual(['5 ports at 1 Gb, runs on PoE, 1 with PoE']); // one in, one out
    expect(portLines(makeTemplate({ id: 'a', maker: '', model: 'Injector', kind: 'other', groups: [makeGroup({ id: 'o', kind: 'rj45', count: 1, poe: 'at' })] }))).toEqual(['1 port at 1 Gb with PoE+']);
  });

  it('does not count a socket set aside for managing it', () => {
    expect(portLines(lib('meraki-ms120-48lp'))[0]).toBe('48 ports at 1 Gb, all with PoE+');
    expect(portLines(lib('gen-ups-2u'))).toEqual(['1 port at 100 Mb', '6 power outlets']); // unless it is the only one
  });

  it('gives height in units for rack gear and in millimetres for the rest', () => {
    expect(sizeLine(lib('gen-switch-48-poe'))).toBe('1 unit, 330 mm deep');
    expect(sizeLine(lib('gen-server-2u'))).toBe('2 units, 700 mm deep');
    expect(sizeLine(lib('gen-panel-12'))).toBe('1 unit, 10-inch, 80 mm deep');
    expect(sizeLine(lib('ubnt-usw-flex-mini'))).toBe('21 mm high, 70 mm deep');
    expect([mm(43.650000000000006), mm(482.6), mm(1110)]).toEqual(['43.7', '482.6', '1,110']);
  });

  it('breaks a line between facts, not inside one, unless a fact is too long to stand alone', () => {
    const lines = (text: string) => text.split(/(?<=,) /);
    expect(lines(inFacts('9 ports at 1 Gb, 8 with PoE+'))).toEqual(['9\u00a0ports\u00a0at\u00a01\u00a0Gb,', '8\u00a0with\u00a0PoE+']);
    expect(inFacts('1 port at 2.5 Gb with PoE++')).toContain(' ');
    expect(inFacts('34 mm high, 118 mm deep').replaceAll('\u00a0', ' ')).toBe('34 mm high, 118 mm deep');
  });

  it('shows the back of gear that keeps its sockets there', () => {
    expect(facingSide(lib('ubnt-ucg-ultra'))).toBe('rear');
    expect(facingSide(lib('ubnt-u6-pro'))).toBe('rear');
    expect(facingSide(lib('gen-switch-8'))).toBe('front');
    expect(facingSide(lib('gen-switch-24'))).toBe('front');
    expect(facingSide(lib('gen-server-1u'))).toBe('rear'); // two USB ports on the front are not what anyone is looking for
    expect(facingSide(lib('gen-ups-2u'))).toBe('rear');
    expect(facingSide(lib('gen-pdu-1u'))).toBe('front'); // its outlets
    expect(facingSide(lib('gen-blank-1u'))).toBe('front');
  });
});

describe('the names of ports', () => {
  it('draws runs of numbers together and keeps printed names as they are', () => {
    expect(namesOf(makeGroup({ id: 'a', kind: 'rj45', count: 24 }))).toEqual(['1 to 24']);
    expect(namesOf(makeGroup({ id: 'a', kind: 'sfp', count: 4, prefix: 'SFP+ ' }))).toEqual(['SFP+ 1 to 4']);
    expect(namesOf(makeGroup({ id: 'a', kind: 'sfp', count: 2, start: 25 }))).toEqual(['25', '26']);
    expect(namesOf(makeGroup({ id: 'a', kind: 'rj45', count: 2, labels: ['WAN', 'DMZ'] }))).toEqual(['WAN', 'DMZ']);
    expect(namesOf(makeGroup({ id: 'a', kind: 'rj45', count: 5, labels: ['WAN'], prefix: 'LAN ' }))).toEqual(['WAN', 'LAN 2 to 5']);
    expect(namesOf(makeGroup({ id: 'a', kind: 'rj45', count: 4, labels: ['4', '3', '2', '1'] }))).toEqual(['4', '3', '2', '1']);
    expect(namesOf(makeGroup({ id: 'a', kind: 'rj45', count: 3, labels: ['0/WAN', '1/LAN', '2'] }))).toEqual(['0/WAN', '1/LAN', '2']);
  });

  it('never loses a port from any type in the library', () => {
    for (const t of LIBRARY) for (const g of t.groups) {
      const n = namesOf(g).reduce((sum, name) => { const [, a, b] = /(\d+) to (\d+)$/.exec(name) ?? []; return sum + (a ? Number(b) - Number(a) + 1 : 1); }, 0);
      expect(n, `${t.id} ${g.id}`).toBe(g.count);
    }
  });

  it('reads a group aloud in words', () => {
    expect(groupWords(makeGroup({ id: 'a', kind: 'rj45', count: 24 }))).toBe('24 network ports, 1 to 24');
    expect(groupWords(makeGroup({ id: 'a', kind: 'rj45', count: 1, labels: ['WAN'] }))).toBe('1 network port, WAN');
    expect(groupWords(makeGroup({ id: 'a', kind: 'usb', count: 6, labels: ['A', 'B', 'C', 'D', 'E', 'F'] }))).toBe('6 USB ports, A, B, C, D and 2 more');
  });

  it('puts the maker in front once', () => {
    expect(fullName({ maker: 'Ubiquiti', model: 'USW-24' })).toBe('Ubiquiti USW-24');
    expect(fullName({ maker: '', model: 'Shelf' })).toBe('Shelf');
    expect(fullName({ maker: 'Netgear', model: 'NETGEAR GS108' })).toBe('NETGEAR GS108');
  });
});
