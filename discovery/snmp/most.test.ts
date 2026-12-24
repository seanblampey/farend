// The most a switch can say about itself. Real ones never come near it, but one that lies, or a very big one, must not hold
// up the website while its answers are gone through.
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import type { Host, SwitchView } from '../../shared/schema.ts';
import { makeHost } from '../hosts.ts';
import { workOutLinks } from '../topology.ts';
import { type Heard, onlyNeighbour } from './neighbours.ts';
import { BRIDGE, CISCO, INTERFACES, LAG_GROUP, LLDP_FAR, LLDP_LOCAL, POE, STACK } from './oids.ts';
import { readSwitch, type SwitchAnswer } from './read.ts';
import type { Device, Value } from './session.ts';

const MOST = 4096;
const AT_ONCE = 24;
const SOON = 1000; // ms. It takes about a tenth of that, and took 13 s when everything was searched for one by one
const mac = (n: number): Buffer => Buffer.from([0x02, 0, 0x5e, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
const macRow = (n: number): string => [...mac(n)].join('.');
const written = (n: number): string => mac(n).toString('hex').replace(/..(?!$)/g, '$&:');
const list = (n: number, row: (i: number) => [string | number, Value]): Map<string, Value> => new Map(Array.from({ length: n }, (_, k) => { const [at, value] = row(k + 1); return [String(at), value]; }));

/** A device that answers from memory, with a breath between questions as there is on a network. */
function pretend(tables: Record<string, Map<string, Value>>): Device {
  const rows = new Map(Object.entries(tables).map(([column, table]) => [column, [...table].map(([row, value]) => ({ oid: `${column}.${row}`, value }))]));
  const places = new Map([...rows].flatMap(([column, cells]) => [[column, [column, 0]] as const, ...cells.map((c, i) => [c.oid, [column, i + 1]] as const)]));
  const device = {
    address: '10.20.0.2', login: { kind: 'community', version: 'v2c', community: 'example' }, lost: false, done: false, close: () => {}, get: async () => new Map(),
    after: async (oid: string) => {
      await new Promise((ok) => { setImmediate(ok); });
      const [column, from] = places.get(oid) ?? ['', 0];
      return (rows.get(column) ?? []).slice(from, from + AT_ONCE);
    },
    inVlan: (): Device => device as unknown as Device,
  };
  return device as unknown as Device;
}

/** The longest anything else would have had to wait while this ran, in ms. */
async function longestWait(job: () => unknown): Promise<number> {
  let [last, worst, going] = [performance.now(), 0, true];
  const beat = (): void => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; if (going) setImmediate(beat); };
  setImmediate(beat);
  await new Promise((ok) => { setImmediate(ok); });
  last = performance.now();
  await job();
  await new Promise((ok) => { setImmediate(ok); });
  going = false;
  return worst;
}

const NAMES = { index: (i: number) => i, name: (i: number) => `eth${i}.7`, about: (i: number) => `Ethernet number ${i}` };
/** Everything it could possibly say, all of it as awkward as can be. */
const awful = (): Device => pretend({
  [INTERFACES.type]: list(MOST, (i) => [i, i > MOST - 40 ? 161 : 6]), [INTERFACES.name]: list(MOST, (i) => [i, NAMES.name(i)]), [INTERFACES.about]: list(MOST, (i) => [i, NAMES.about(i)]),
  [INTERFACES.state]: list(MOST, (i) => [i, 1]), [INTERFACES.mac]: list(MOST, (i) => [i, mac(i)]), [INTERFACES.speed]: list(MOST, (i) => [i, 1e9]),
  [STACK]: list(8192, (i) => [`${MOST - 40 + (i % 40)}.${(i % (MOST - 40)) + 1}`, 1]), [LAG_GROUP]: list(MOST, (i) => [i, MOST - (i % 40)]),
  [BRIDGE.portToInterface]: list(MOST, (i) => [i, i]), [BRIDGE.learnedByVlan]: list(32_768, (i) => [`1.${macRow(100_000 + i)}`, 1]),
  [BRIDGE.vlanName]: list(MOST, (i) => [i, `Network ${i}`]), [BRIDGE.portVlan]: list(MOST, (i) => [i, i]), [BRIDGE.vlanPorts]: list(MOST, (i) => [i, Buffer.alloc(1400, 255)]),
  [POE.state]: list(MOST, (i) => [`1.${i}`, 3]), [POE.class]: list(MOST, (i) => [`1.${i}`, 5]),
  [LLDP_LOCAL.idType]: list(MOST, (i) => [i, 5]), [LLDP_LOCAL.id]: list(MOST, (i) => [i, `nobody ${i}`]), [LLDP_LOCAL.about]: list(MOST, (i) => [i, `nothing ${i}`]),
  // All of them on one port, each a stranger to the rest, and none with an address the port has heard.
  [LLDP_FAR.chassisType]: list(MOST, (i) => [`0.1.${i}`, 4]), [LLDP_FAR.chassis]: list(MOST, (i) => [`0.1.${i}`, mac(500_000 + i * 100)]), [LLDP_FAR.name]: list(MOST, (i) => [`0.1.${i}`, `Far ${i}`]),
  [CISCO.vlanState]: new Map(),
});

/** Every port in one group, a long list of addresses heard on that group, and somebody announcing themselves on each port. */
const allOneGroup = (): Device => {
  const [ports, group] = [1024, 5000];
  const each = (value: (i: number) => Value, ofGroup: Value): Map<string, Value> => list(ports + 1, (i) => (i > ports ? [group, ofGroup] : [i, value(i)]));
  return pretend({
    [INTERFACES.type]: each(() => 6, 161), [INTERFACES.name]: each((i) => `Port ${i}`, 'Trk1'), [INTERFACES.about]: each((i) => `Port ${i}`, 'Trk1'), [INTERFACES.state]: each(() => 1, 1),
    [LAG_GROUP]: list(ports, (i) => [i, group]), [BRIDGE.portToInterface]: each((i) => i, group), [BRIDGE.learned]: list(32_768, (i) => [macRow(100_000 + i * 3), group]),
    [LLDP_FAR.chassisType]: list(ports, (i) => [`0.${i}.1`, 4]), [LLDP_FAR.chassis]: list(ports, (i) => [`0.${i}.1`, mac(100_001 + i * 3)]), [LLDP_FAR.name]: list(ports, (i) => [`0.${i}.1`, `Far ${i}`]),
  });
};

/** Two switches with as many ports as we keep, each port claiming to lead to a port of the other that is hard to make out. */
const claims = (): { hosts: Host[]; switches: SwitchView[] } => {
  const at = '2026-12-01T00:00:00.000Z';
  const key = (n: number): string => written(n).replaceAll(':', '-');
  const hosts = [1, 2].map((n) => makeHost({ key: key(n), mac: written(n), ips: [`10.20.0.${n}`], name: `Switch ${n}`, kind: 'switch' }, at));
  const switches = [1, 2].map((n): SwitchView => ({
    hostKey: key(n), source: 'snmp', name: `Switch ${n}`, maker: '', model: '', serial: '', firmware: '',
    ports: Array.from({ length: 1024 }, (_, i) => ({
      index: i + 1, name: `GigabitEthernet${n}/${i >> 5}/${i & 31}`, alias: '', number: i, kind: 'rj45', up: true, enabled: true, speed: 1000, maxSpeed: 1000, watts: null, poe: 'none', vlan: '', errors: null,
      macs: Array.from({ length: 32 }, (_, m) => written(200_000 + n * 50_000 + i * 32 + m)), neighbour: { source: 'lldp', name: `Switch ${3 - n}`, port: `Gi${3 - n}/${i >> 5}/${i & 31}`, mac: written(3 - n), ip: '', about: '' },
    })),
  }));
  return { hosts, switches };
};

describe('the most a switch can say', () => {
  it('is gone through without holding anything up', async () => {
    let answer: SwitchAnswer | undefined;
    const wait = await longestWait(async () => { answer = await readSwitch(awful(), { about: 'Switch', objectId: '', name: 'Awful', services: 2 }, new Map(), 'host-key'); });
    expect([answer?.view?.ports.length, answer?.heard.length]).toEqual([1024, MOST]);
    expect(answer!.view!.ports.reduce((n, p) => n + p.macs.length, 0)).toBeLessThanOrEqual(65_536); // or the report would be too big to keep
    expect(wait).toBeLessThan(SOON);
  }, 120_000);
  it('is shared out just as quickly when every port is in one group', async () => {
    let answer: SwitchAnswer | undefined;
    const wait = await longestWait(async () => { answer = await readSwitch(allOneGroup(), { about: 'Switch', objectId: '', name: 'Bundle', services: 2 }, new Map(), 'host-key'); });
    const { ports } = answer!.view!;
    expect(ports).toHaveLength(1024);
    expect(ports[0].macs).toHaveLength(4096);
    expect(ports.reduce((n, p) => n + p.macs.length, 0)).toBe(65_536);
    expect(ports[1023].neighbour?.name).toBe('Far 1024');
    expect(wait).toBeLessThan(SOON);
  }, 120_000);
  it('tells quickly that nobody in a crowd on one port is on the end of its cable', async () => {
    const say = (i: number, name: string): Heard => ({ index: 1, kind: null, neighbour: { source: i < 4096 ? 'lldp' : 'cdp', mac: '', ip: '', name: name.repeat(199), port: '', about: '' } });
    for (const heard of [Array.from({ length: 8192 }, (_, i) => say(i, i < 4096 ? 'a' : 'b')), Array.from({ length: 8192 }, (_, i) => say(i, 'ab'[i % 2]))]) {
      let who: Heard | null | undefined;
      const wait = await longestWait(() => { who = onlyNeighbour(heard); });
      expect(who).toBeNull();
      expect(wait).toBeLessThan(SOON / 5);
    }
  });
  it('is matched to cables just as quickly', async () => {
    const { hosts, switches } = claims();
    const wait = await longestWait(() => workOutLinks(hosts, switches));
    expect(wait).toBeLessThan(SOON);
  }, 120_000);
});
