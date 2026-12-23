// Two kinds of test: small networks drawn by hand, one for each rule, and hundreds of random ones whose tables are made the
// way real switches make them, to check that what we say is true and that we don't miss much.
import { describe, expect, it } from 'vitest';
import type { DeviceKind, Host, Poe, SeenLink, SwitchPort, SwitchView } from '../shared/schema.ts';
import { SeenLink as SeenLinkShape } from '../shared/schema.ts';
import { exampleMac as mac } from '../test/sim/snmp-switch.ts';
import { makeHost } from './hosts.ts';
import { workOutLinks } from './topology.ts';
import { judge, madeUp, type Score } from '../test/sim/random-networks.ts';

const AT = '2026-12-01T01:00:00.000Z';
const key = (n: number): string => mac(n).replaceAll(':', '-');

/* ------------------------------------------------------------------ small networks, drawn by hand */

/** Everything is known by a number, which is also the end of its hardware address. */
const thing = (n: number, kind: DeviceKind = 'computer', more: Partial<Host> = {}): Host => makeHost({ mac: mac(n), ips: [`10.20.0.${n}`], name: `Thing ${n}`, kind, ...more }, AT);
const things = (...numbers: number[]): Host[] => numbers.map((n) => thing(n));

type Says = {
  /** What the switch hears on this port: things by number, or whole addresses. */
  hears?: (number | string)[];
  /** Who announces itself there, and the port they say it is from. */
  from?: [who: number | string, port?: string]; source?: 'lldp' | 'unifi';
  name?: string; up?: boolean;
  /** Null when it doesn't say how many. */
  watts?: number | null; poe?: Poe;
};
type Ports = Record<number, (number | string)[] | Says>;

/** Works out the links of some switches, given by number. Those a UniFi console told us about are named at the end. */
function work(hosts: Host[], switches: Record<number, Ports>, unifi: number[] = []) {
  const views = Object.entries(switches).map(([n, ports]): SwitchView => ({
    hostKey: key(Number(n)), name: '', maker: '', model: '', serial: '', firmware: '', source: unifi.includes(Number(n)) ? 'unifi' : 'snmp',
    ports: Object.entries(ports).map(([index, port]): SwitchPort => {
      const { hears = [], from, source = 'lldp', name = `Port ${index}`, watts = 0, poe = 'at', up = true } = Array.isArray(port) ? { hears: port } : port;
      const [who, farPort = ''] = from ?? [];
      return {
        index: Number(index), name, alias: '', number: Number(index), kind: 'rj45', up, enabled: true, speed: 1000, maxSpeed: 1000, watts, poe, vlan: '', errors: 0,
        macs: hears.map((x) => (typeof x === 'number' ? mac(x) : x)),
        neighbour: who === undefined ? null : { source, name: typeof who === 'number' ? '' : who, mac: typeof who === 'number' ? mac(who) : '', port: farPort, ip: '', about: '' },
      };
    }),
  }));
  const known = new Set(hosts.map((h) => h.key));
  const all = [...hosts, ...views.filter((v) => !known.has(v.hostKey)).map((v) => thing(parseInt(v.hostKey.slice(-2), 16), 'switch'))];
  const found = workOutLinks(all, views);
  const number = (k: string): number | string => (k.startsWith('00-00-5e-00-53-') ? parseInt(k.slice(-2), 16) : k);
  const spot = (l: SeenLink): string => `${number(l.switchKey)}/${l.portIndex}`;
  return {
    /** Such as '1/24 likely 2 at Port 8'. */
    links: found.map((l) => `${spot(l)} ${l.confidence} ${number(l.hostKey)}${l.farPort && ` at ${l.farPort}`}`).sort(new Intl.Collator('en', { numeric: true }).compare),
    why: (place: string): string => found.find((l) => spot(l) === place)!.because,
  };
}

describe('one switch', () => {
  it('takes the only device heard on a port to be what is plugged in', () => {
    const { links, why } = work(things(2, 3, 4), { 1: { 17: [2], 18: [3], 19: [], 20: [99], 21: { hears: [4], up: false } } });
    expect(links).toEqual(['1/17 likely 2', '1/18 likely 3']);
    expect(why('1/17')).toBe('The switch hears only this device on port 17');
  });

  it('takes no notice of its own address, or of ones that belong to no single device', () => {
    expect(work(things(2), { 1: { 17: [1, 2, '00:00:5e:00:01:0a', '01:00:5e:00:00:fb', '33:33:00:00:00:01', 'ff:ff:ff:ff:ff:ff'] } }).links).toEqual(['1/17 likely 2']);
  });

  it('believes a device that announces itself', () => {
    const { links, why } = work(things(2), { 1: { 17: { hears: [2], from: [2, 'eth0'] } } });
    expect(links).toEqual(['1/17 certain 2 at eth0']);
    expect(why('1/17')).toBe('The switch hears it announce itself on port 17');
    expect(work(things(2), { 1: { 17: { hears: [2], from: ['Somebody we never met'] } } }).links).toEqual([]);
  });

  it('puts an access point on its port, not the things on its Wi-Fi', () => {
    const access = thing(2, 'access-point');
    const via = { wifiVia: access.key };
    const told = work([access, thing(3, 'laptop', via), thing(4, 'tv', via), thing(5, 'access-point', via), thing(6, 'iot', { wifiVia: key(5) })], { 1: { 5: [2, 3, 4, 5, 6] } });
    expect(told.links).toEqual(['1/5 likely 2']);
    expect(told.why('1/5')).toBe('Everything else heard on port 5 is on its Wi-Fi');
    const powered = work([access, thing(3, 'laptop'), thing(4, 'tv')], { 1: { 5: { hears: [2, 3, 4], watts: 6.5 } } });
    expect(powered.links).toEqual(['1/5 likely 2']);
    expect(powered.why('1/5')).toBe('The switch is powering something on port 5, and this is the access point heard there. The rest will be on its Wi-Fi');
    const phones = work([access, thing(3, 'mobile')], { 1: { 5: [2, 3, '5a:00:5e:00:53:09'] } });
    expect(phones.links).toEqual(['1/5 likely 2']);
    expect(phones.why('1/5')).toBe('Everything else heard on port 5 is a phone or something like it, so it will be on this one’s Wi-Fi');
    const unsure = work([access, thing(3, 'laptop'), thing(4, 'tv')], { 1: { 5: [2, 3, 4] } });
    expect(unsure.links).toEqual(['1/5 guess 2']); // they could all be on a small switch
    expect(unsure.why('1/5')).toBe('Several devices are heard on port 5, and this is the one most likely to be joining them to it');
  });

  it('never says that something on Wi-Fi is plugged in', () => {
    const madeUpAddress = makeHost({ mac: '5a:00:5e:00:53:09', ips: ['10.20.0.9'], kind: 'laptop' }, AT);
    expect(work([thing(3, 'mobile'), thing(4, 'laptop', { wifiVia: key(2) })], { 1: { 5: [3], 6: [4] } }).links).toEqual([]);
    const { links, why } = work([madeUpAddress], { 1: { 5: [madeUpAddress.mac] } });
    expect(links).toEqual(['1/5 guess 5a-00-5e-00-53-09']);
    expect(why('1/5')).toBe('The switch hears only this device on port 5, but it uses a made-up address, which usually means Wi-Fi');
    expect(work([madeUpAddress, thing(2)], { 1: { 5: [madeUpAddress.mac, 2] } }).links).toEqual(['1/5 guess 2']);
  });

  it('puts a desk phone on its port, not the computer plugged into the back of it', () => {
    const desk = [thing(2, 'phone'), thing(3)];
    expect(work(desk, { 1: { 5: { hears: [2, 3], from: [2, 'Port 1'] } } }).links).toEqual(['1/5 certain 2 at Port 1']);
    const powered = work(desk, { 1: { 5: { hears: [2, 3], watts: 3.1 } } });
    expect(powered.links).toEqual(['1/5 likely 2']);
    expect(powered.why('1/5')).toBe('The switch is powering something on port 5, and this is the phone heard there. The other device will be plugged into the phone');
    expect(work(desk, { 1: { 5: { hears: [2, 3], watts: null } } }).links).toEqual(['1/5 likely 2']); // many switches never say how many watts
    expect(work(desk, { 1: { 5: { hears: [2, 3], watts: null, poe: 'none' } } }).links).toEqual(['1/5 guess 2']);
    expect(work(desk, { 1: { 5: [2, 3] } }).links).toEqual(['1/5 guess 2']);
    expect(work([...desk, thing(4)], { 1: { 5: { hears: [2, 3, 4], from: [2] } } }).links).toEqual(['1/5 guess 2']); // one phone doesn't join two others
    const quiet = work([thing(3)], { 1: { 5: { hears: [3], watts: 3.1 } } });
    expect(quiet.links).toEqual(['1/5 guess 3']);
    expect(quiet.why('1/5')).toBe('The switch hears this device on port 5, but it is powering something there too, so there may be a phone in between');
  });

  it('puts the computer that virtual machines run on on its port, not one of them', () => {
    const inside = ['52:54:00:00:53:01', '52:54:00:00:53:02'].map((m, i) => makeHost({ mac: m, ips: [`10.20.0.${100 + i}`], kind: 'server' }, AT));
    const { links, why } = work([thing(2, 'server'), ...inside], { 1: { 5: [2, ...inside.map((h) => h.mac)] } });
    expect(links).toEqual(['1/5 likely 2']);
    expect(why('1/5')).toBe('Everything else heard on port 5 is a virtual machine, so this is the only thing there with a socket');
    const alone = work(inside, { 1: { 5: [inside[0].mac] } });
    expect(alone.links).toEqual(['1/5 guess 52-54-00-00-53-01']);
    expect(alone.why('1/5')).toBe('The switch hears only this virtual machine on port 5, so the computer it runs on should be what is plugged in');
  });

  it('only guesses about a port with several devices, when one of them could be what joins them', () => {
    const hears = (...on: number[]): Ports => ({ 5: on });
    expect(work(things(2, 3), { 1: hears(2, 3) }).links).toEqual([]);
    expect(work([...things(2, 3), thing(4, 'switch')], { 1: hears(2, 3, 4) }).links).toEqual(['1/5 guess 4']);
    expect(work([...things(2, 3), thing(4, 'phone'), thing(6, 'access-point'), thing(7, 'router')], { 1: hears(2, 3, 4, 6, 7) }).links).toEqual(['1/5 guess 7']);
    expect(work([...things(2, 3), thing(4, 'switch'), thing(6, 'switch')], { 1: hears(2, 3, 4, 6) }).links).toEqual([]);
  });

  it('never puts the same device on two ports, unless it clearly has two cables', () => {
    const virtual = '52:54:00:00:53:01';
    expect(work(things(2), { 1: { 5: [2], 6: [2, virtual] } }).links).toEqual([]);
    expect(work(things(2), { 1: { 5: [2], 6: { hears: [2, virtual], from: [2, 'eno1'] } } }).links).toEqual(['1/6 certain 2 at eno1']);
    // Ports that work as one hear exactly the same things.
    expect(work(things(2), { 1: { 5: [2], 6: [2] } }).links).toEqual(['1/5 likely 2', '1/6 likely 2']);
    expect(work(things(2), { 1: { 5: { hears: [2, virtual], from: [2, 'eno1'] }, 6: { from: [2, 'eno2'] } } }).links).toEqual(['1/5 certain 2 at eno1', '1/6 certain 2 at eno2']);
    // Routers often have a leg in each of several networks.
    expect(work([thing(2, 'router')], { 1: { 5: [2], 6: [2, virtual] } }).links).toEqual(['1/5 likely 2', '1/6 likely 2']);
  });

  it('notices when a cable goes from the switch back to itself', () => {
    const { links, why } = work([], { 1: { 3: { hears: [], from: [1, 'Port 4'] }, 4: { hears: [], from: [1, 'Port 3'] } } });
    expect(links).toEqual(['1/3 certain 1 at Port 4', '1/4 certain 1 at Port 3']);
    expect(why('1/3')).toBe('The switch hears its own voice on port 3, so the cable comes back to it');
  });
});

describe('several switches', () => {
  const [left, right] = [things(10, 11, 12), things(20, 21, 22)];

  it('compares what two switches hear to find the ports that face each other, and puts everything else on the nearer one', () => {
    const { links, why } = work([...left, ...right], { 1: { 1: [10], 2: [11], 24: [20, 21] }, 2: { 1: [20], 2: [21], 8: [10, 11] } });
    expect(links).toEqual(['1/1 likely 10', '1/2 likely 11', '1/24 likely 2 at Port 8', '2/1 likely 20', '2/2 likely 21', '2/8 likely 1 at Port 24']);
    expect(why('1/24')).toBe('Thing 2 is the first switch past port 24, and nothing else is on the cable between them');
  });

  it('puts nothing on a port that leads to another switch, even when only one thing is heard there', () => {
    const { links } = work([...left, ...right], { 1: { 1: [10], 2: [11], 24: [20] }, 2: { 1: [20], 2: [21], 8: [10, 11] } });
    expect(links).toContain('2/1 likely 20');
    expect(links).toContain('1/24 likely 2 at Port 8');
  });

  it('follows a chain one switch at a time', () => {
    const { links } = work([...left, thing(20), ...things(30, 31)], { 1: { 1: [10], 2: [11], 24: [2, 3, 20, 30, 31] }, 2: { 1: [20], 7: [1, 10, 11], 8: [3, 30, 31] }, 3: { 1: [30], 2: [31], 24: [1, 2, 10, 11, 20] } });
    expect(links.filter((l) => l.includes(' at '))).toEqual(['1/24 likely 2 at Port 7', '2/7 likely 1 at Port 24', '2/8 likely 3 at Port 24', '3/24 likely 2 at Port 8']);
  });

  it('notices something in between that it could not ask', () => {
    const plain = work([...left, ...right, ...things(30, 31)], { 1: { 1: [10], 2: [11], 24: [2, 20, 21, 30, 31] }, 2: { 1: [20], 2: [21], 8: [1, 10, 11, 30, 31] } });
    expect(plain.links.filter((l) => / 30| 31/.test(l))).toEqual([]);
    expect(plain.links.filter((l) => /^1\/24|^2\/8/.test(l))).toEqual(['1/24 guess 2', '2/8 guess 1']);
    expect(plain.why('1/24')).toBe('Thing 2 is somewhere past port 24, but there may be a small switch in between');
    // When exactly one switch there wouldn't answer, that is probably it.
    const managed = work([...left, ...right, thing(5, 'switch'), thing(30)], { 1: { 1: [10], 2: [11], 24: [2, 5, 20, 21, 30] }, 2: { 1: [20], 2: [21], 8: [1, 5, 10, 11, 30] } });
    expect(managed.links.filter((l) => /^1\/24|^2\/8/.test(l))).toEqual(['1/24 guess 5', '2/8 guess 5']);
  });

  it('copes with tables that have gaps, and with something that moved in the middle of asking', () => {
    const [near, far] = [Array.from({ length: 30 }, (_, i) => 0x40 + i), Array.from({ length: 30 }, (_, i) => 0x80 + i)];
    const ends = (list: number[]): Ports => Object.fromEntries(list.map((n, i) => [i + 1, [n]]));
    const { links } = work(things(...near, ...far), { 1: { ...ends(near.slice(2)), 48: [...far.slice(3), 0x40] }, 2: { ...ends(far.slice(1)), 48: near.slice(4) } });
    expect(links).toHaveLength(28 + 29 + 2);
    expect(links).toEqual(expect.arrayContaining(['1/48 likely 2 at Port 48', '2/48 likely 1 at Port 48', '1/1 likely 66', '2/1 likely 129']));
  });

  it('settles both ends of a cable from one announcement, whatever each switch calls its ports', () => {
    for (const [name, said] of [['24', 'gi24'], ['Gi1/0/24', 'GigabitEthernet1/0/24'], ['Port 24', '0/24'], ['0/24', 'Port 24'], ['ge-0/0/24', 'ge-0/0/24'], ['swp24', 'swp24'], ['1/0/24', '24']]) {
      const { links, why } = work([...left, ...right], {
        1: { 1: [10], 2: [11], 47: { name: 'Gi1/0/47', hears: [2, 20, 21], from: [2, said] } }, 2: { 1: [20], 2: [21], 4: { name: name.replace('24', '4') }, 24: { name, hears: [1, 10, 11] } },
      });
      expect(links.filter((l) => l.includes('certain')), said).toEqual([`1/47 certain 2 at ${said}`, '2/24 certain 1 at Gi1/0/47']);
      expect(why('2/24')).toBe('Thing 1 hears this switch announce itself on its port 47');
    }
  });

  it('knows a spare cable between two switches from their announcements, although no traffic goes down it', () => {
    const { links } = work([...left, ...right], {
      1: { 1: [10], 2: [11], 23: { hears: [2, 20, 21], from: [2, 'Port 7'] }, 24: { from: [2, 'Port 8'] } }, 2: { 1: [20], 2: [21], 7: { hears: [1, 10, 11], from: [1, 'Port 23'] }, 8: { from: [1, 'Port 24'] } },
    });
    expect(links.filter((l) => l.includes('certain'))).toEqual(['1/23 certain 2 at Port 7', '1/24 certain 2 at Port 8', '2/7 certain 1 at Port 23', '2/8 certain 1 at Port 24']);
    expect(links).toHaveLength(8);
  });

  it('puts both cables of a pair that works as one between the same two switches', () => {
    const [there, back] = [[2, 20, 21], [1, 10, 11]];
    const { links } = work([...left, ...right], { 1: { 1: [10], 2: [11], 23: there, 24: there }, 2: { 1: [20], 2: [21], 7: back, 8: back } });
    expect(links.filter((l) => !/ [12]\d$/.test(l))).toEqual(['1/23 likely 2', '1/24 likely 2', '2/7 likely 1', '2/8 likely 1']);
  });

  it('is not fooled by announcements that something in between passed on', () => {
    // A plain switch with an unasked switch, a server and a printer on it.
    const hub = [thing(5, 'phone'), thing(6, 'server'), thing(7, 'printer')];
    const plain = work(hub, { 1: { 5: { hears: [5, 6, 7], from: [5, 'Port 1'] } } });
    expect(plain.links).toEqual(['1/5 guess 5 at Port 1']);
    expect(plain.why('1/5')).toBe('The switch hears it announce itself on port 5, but other devices are on the same cable, so there may be a small switch in between');
    // A switch that takes no notice of announcements, and hands on what the one past it says.
    const { links } = work([...left, ...right, ...things(30, 31)], { 1: { 1: [10], 2: [11], 24: { hears: [2, 3, 20, 21, 30, 31], from: [3, 'Port 24'] } }, 2: { 1: [20], 2: [21], 7: [1, 10, 11], 8: [3, 30, 31] }, 3: { 1: [30], 2: [31], 24: [1, 2, 10, 11, 20, 21] } });
    expect(links.filter((l) => l.includes(' at '))).toEqual(['1/24 likely 2 at Port 7', '2/7 likely 1 at Port 24', '2/8 likely 3 at Port 24', '3/24 likely 2 at Port 8']);
  });
});

describe('switches that only a UniFi console told us about', () => {
  // It lists what is past each port, but nothing about the port that leads to the rest of the network.
  const [near, far] = [things(10, 11, 12), things(20, 21, 22)];
  const core: Ports = { 1: [10], 2: [11], 24: [2, 20, 21] };

  it('finds the port that leads to the rest of the network by nothing being listed there', () => {
    const { links } = work([...near, ...far], { 1: core, 2: { 1: [20], 2: [21], 8: [] } }, [2]);
    expect(links).toEqual(['1/1 likely 10', '1/2 likely 11', '1/24 likely 2 at Port 8', '2/1 likely 20', '2/2 likely 21', '2/8 likely 1 at Port 24']);
    // With two ports like that, it could be either.
    const unsure = work([...near, ...far], { 1: core, 2: { 1: [20], 2: [21], 7: [], 8: [] } }, [2]);
    expect(unsure.links.filter((l) => l.startsWith('1/24') || / 1$/.test(l))).toEqual(['1/24 likely 2']);
    expect(unsure.why('1/24')).toBe('Everything else heard on port 24 is plugged into Thing 2');
  });

  it('believes the console about its own switches', () => {
    const { links, why } = work([...near, ...far], { 1: { 1: [10], 2: [11], 24: { hears: [2, 20, 21], from: [2, 'Port 8'], source: 'unifi' }, 25: [] }, 2: { 1: [20], 2: [21], 8: { from: [1, 'Port 24'], source: 'unifi' } } }, [1, 2]);
    expect(links.filter((l) => l.includes('certain'))).toEqual(['1/24 certain 2 at Port 8', '2/8 certain 1 at Port 24']);
    expect(why('2/8')).toBe('The UniFi console says these are plugged into each other');
  });

  it('knows a spare cable between two of them from what they say, although the console never mentions it', () => {
    const { links } = work([thing(1, 'router'), ...near, ...far], {
      1: { 3: { hears: [2, 10, 11], from: [2, 'Port 8'], source: 'unifi' }, 4: { hears: [3, 20, 21], from: [3, 'Port 8'], source: 'unifi' }, 5: [] },
      2: { 1: [10], 2: [11], 7: { from: [3, 'Port 7'] }, 8: { from: [1, 'Port 3'], source: 'unifi' } }, 3: { 1: [20], 2: [21], 7: { from: [2, 'Port 7'] }, 8: { from: [1, 'Port 4'], source: 'unifi' } },
    }, [1, 2, 3]);
    expect(links.filter((l) => l.includes('certain'))).toEqual(['1/3 certain 2 at Port 8', '1/4 certain 3 at Port 8', '2/7 certain 3 at Port 7', '2/8 certain 1 at Port 3', '3/7 certain 2 at Port 7', '3/8 certain 1 at Port 4']);
  });

  it('knows that two of them are only near each other when the rest of the network is between them', () => {
    const { links } = work([...near, ...far], { 1: { 1: [10], 2: [11], 8: { from: [2, 'Port 8'] } }, 2: { 1: [20], 2: [21], 8: { from: [1, 'Port 8'] } } }, [1, 2]);
    expect(links.filter((l) => /^\d\/8/.test(l))).toEqual(['1/8 guess 2 at Port 8', '2/8 guess 1 at Port 8']);
    // Nor is the rest of the network past a phone.
    expect(work([...far, thing(5, 'phone')], { 2: { 1: [20], 2: [21], 8: { from: [5, 'Port 1'] } } }, [2]).links).toEqual(['2/1 likely 20', '2/2 likely 21', '2/8 guess 5 at Port 1']);
  });
});

/* ------------------------------------------------------------------ random networks */

/** Marks the answers for 400 networks of 8 to about 120 devices, not counting phones on Wi-Fi. `lost` is the share of what the switches heard that they forgot. */
function markMany(lost: number) {
  const scores = Array.from({ length: 400 }, (_, i) => judge(i + 1, 8 + ((i + 1) * 7) % 110, lost));
  const sum = (of: (s: Score) => number): number => scores.reduce((n, s) => n + of(s), 0);
  const ORDINARY = new Set(['computer', 'till', 'printer', 'camera', 'server', 'storage']);
  const [right, wrong, missed] = [sum((s) => s.right), scores.flatMap((s) => s.wrong), scores.flatMap((s) => s.missed)];
  const ordinary = sum((s) => Object.entries(s.real).reduce((n, [what, count]) => n + (ORDINARY.has(what) ? count : 0), 0));
  return {
    wrong, true: right / (right + wrong.length), found: right / (right + missed.length), foundOrdinary: 1 - missed.filter((m) => ORDINARY.has(m.what)).length / ordinary,
    twice: scores.flatMap((s) => s.twice), links: scores.flatMap((s) => s.links),
  };
}

describe('random networks', () => {
  it('is never wrong when it is sure, and finds what is on nine cables in ten', () => {
    const { wrong, found, foundOrdinary, twice, links } = markMany(0);
    expect(wrong).toEqual([]);
    expect(twice).toEqual([]);
    expect(found).toBeGreaterThan(0.9); // most of the rest are switches, phones and access points that never say what they are
    expect(foundOrdinary).toBeGreaterThan(0.995);
    expect(SeenLinkShape.array().parse(links)).toEqual(links);
  });

  it('is hardly ever wrong when the switches have forgotten some of what they heard', () => {
    const some = markMany(0.03);
    expect(some.true).toBeGreaterThan(0.997);
    expect(some.foundOrdinary).toBeGreaterThan(0.95);
    const more = markMany(0.1);
    expect(more.true).toBeGreaterThan(0.99);
    expect(more.foundOrdinary).toBeGreaterThan(0.85);
    expect([...some.twice, ...more.twice]).toEqual([]);
  });

  it('is quick, even with 200 switches and 8000 devices', () => {
    const port = (index: number, macs: string[]): SwitchPort => ({ index, name: `Port ${index}`, alias: '', number: index, kind: 'rj45', up: true, enabled: true, speed: 1000, maxSpeed: 1000, watts: 0, poe: 'none', vlan: '', macs, neighbour: null, errors: 0 });
    const switches = Array.from({ length: 200 }, (_, s) => ({ mac: madeUp(s), on: Array.from({ length: 40 }, (_, i) => madeUp(1000 + s * 40 + i)) }));
    const everyone = switches.flatMap((s) => s.on);
    const hosts = [...switches.map((s) => makeHost({ mac: s.mac, ips: [], kind: 'switch' }, AT)), ...everyone.map((m) => makeHost({ mac: m, ips: [], kind: 'computer' }, AT))];
    // All of them on one core switch that says nothing, and each hearing half of everybody.
    const views = switches.map((s, n): SwitchView => ({
      hostKey: s.mac.replaceAll(':', '-'), name: '', maker: '', model: '', serial: '', firmware: '', source: 'snmp',
      ports: [...s.on.map((m, i) => port(i + 1, [m])), port(48, everyone.filter((m, i) => i % 2 === n % 2 && !s.on.includes(m)))],
    }));
    const start = performance.now();
    expect(workOutLinks(hosts, views).filter((l) => l.confidence === 'likely')).toHaveLength(8000);
    expect(performance.now() - start).toBeLessThan(8000);
  });
});
