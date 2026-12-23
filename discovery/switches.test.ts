// A whole pretend brewery at once: two switches, a printer and a battery backup answering SNMP, and a UniFi console that looks after one of the switches.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Host, NewCredential, SwitchPort } from '../shared/schema.ts';
import { exampleMac, SCENARIOS, type SimDevice, type SnmpSim, startSnmp, switchDevice } from '../test/sim/snmp-switch.ts';
import { type SimSite, startUnifi, type UnifiSim } from '../test/sim/unifi-console.ts';
import { makeHost } from './hosts.ts';
import { askSwitches, type SwitchAnswers, testCredential } from './switches.ts';
import { workOutLinks } from './topology.ts';

const AT = '2026-12-01T01:00:00.000Z';
const host = (n: number, mac: string, more: Partial<Host> = {}): Host => makeHost({ mac, ips: [`127.0.0.${n}`], ...more }, AT);
const KEY = 'sample-unifi-key-kept-secret';
const COMMUNITY = 'sample-community-kept-secret';

const site: SimSite = {
  ref: 'default', name: 'Sample Brewing Co.',
  gear: [
    {
      mac: exampleMac(0x10), ip: '10.20.0.3', name: 'Bar switch', code: 'USL8LP', type: 'usw', version: '7.1.26.15869',
      ports: Array.from({ length: 10 }, (_, i) => ({ speed: [1, 2, 4, 8].includes(i) ? 1000 : 0, ...(i < 8 ? { poe: 'at' as const, watts: i === 1 ? 8.1 : 0 } : {}), ...(i === 2 ? { name: 'Till by the door' } : {}) })),
    },
    { mac: exampleMac(0x20), ip: '10.20.0.117', name: 'Taproom access point', code: 'UAL6', type: 'uap', version: '6.6.77.15402', uplink: { mac: exampleMac(0x10), port: 2, from: 1 }, ports: [{ speed: 1000, name: 'Main' }] },
  ],
  clients: [
    { mac: exampleMac(0x21), ip: '10.20.0.131', name: 'Till 1', network: 'Tills', vlan: 20, on: { mac: exampleMac(0x10), port: 3 } },
    { mac: exampleMac(0x30), ip: '10.20.0.171', name: 'Sam’s phone', on: { mac: exampleMac(0x20) } },
  ],
};

const sims: SnmpSim[] = [];
let console_: UnifiSim;
let logins: NewCredential[];
async function add(n: number, device: SimDevice, communities = ['public']): Promise<void> { sims.push(await startSnmp(device, { address: `127.0.0.${n}`, port: sims[0]?.port, communities })); }

beforeAll(async () => {
  await add(2, SCENARIOS.core());
  await add(3, SCENARIOS.bar());
  await add(4, SCENARIOS.printer());
  await add(5, SCENARIOS.ups());
  await add(6, switchDevice({ name: 'Cellar switch', about: 'Cellar switch', mac: exampleMac(0x60), ports: [1, 2, 3].map((i) => ({
    index: i, name: `Port ${i}`, up: i === 1, macs: i === 1 ? [exampleMac(0xad)] : [],
    // The core switch, by its full name and an address on a network the scan can't see.
    lldp: i === 1 ? [{ chassis: [7, 'core'], port: [5, 'Gi1/0/46'], name: 'Core switch.brewery.example', address: '10.99.0.2' }] : [],
  })) }), [COMMUNITY]);
  process.env.FAREND_SNMP_PORT = String(sims[0].port);
  console_ = await startUnifi({ sites: [site], key: KEY });
  logins = [{ type: 'unifi', name: 'UniFi console', address: console_.address, apiKey: KEY, allowSelfSigned: true }, { type: 'snmp-community', name: 'Cellar', community: COMMUNITY }];
});
afterAll(async () => {
  delete process.env.FAREND_SNMP_PORT;
  await Promise.all([...sims, console_].map((s) => s.stop()));
});

const hosts = (): Host[] => [host(2, exampleMac(0x01)), host(3, exampleMac(0x10)), host(4, exampleMac(0x06)), host(5, exampleMac(0x09)), host(6, exampleMac(0x60)), host(7, exampleMac(0x05))];
const portOf = (a: SwitchAnswers, name: string, number: number): SwitchPort => a.switches.find((s) => s.name === name)!.ports.find((p) => p.number === number)!;

describe('asking switches and consoles together', () => {
  let answers: SwitchAnswers;
  const notes: [number, string][] = [];
  beforeAll(async () => { answers = await askSwitches({ hosts: hosts(), credentials: logins, speed: 'normal', onProgress: (p, note) => notes.push([p, note]) }); });

  it('gives one answer for a switch that was asked both ways, with the best of each', () => {
    expect(answers.switches.map((s) => [s.name, s.source, s.hostKey]).sort()).toEqual([['Bar switch', 'snmp', '00-00-5e-00-53-10'], ['Cellar switch', 'snmp', '00-00-5e-00-53-60'], ['Core switch', 'snmp', '00-00-5e-00-53-01']]);
    expect(answers.switches.find((s) => s.name === 'Bar switch')).toMatchObject({ model: 'USW-Lite-8-PoE', serial: 'SAMPLE-BAR-01' });
    expect(portOf(answers, 'Bar switch', 3)).toMatchObject({ alias: 'Till by the door', vlan: 'Tills (20)', macs: [exampleMac(0x21)], watts: 0 }); // the name is from the console
    expect(portOf(answers, 'Bar switch', 1)).toMatchObject({ alias: 'Spare', up: false }); // and this one from the switch
    expect(portOf(answers, 'Bar switch', 2)).toMatchObject({ watts: 8.1, macs: [exampleMac(0x20), exampleMac(0x30)], neighbour: { source: 'unifi', name: 'Taproom access point' } });
    expect(portOf(answers, 'Bar switch', 9)).toMatchObject({ macs: [exampleMac(0x01), exampleMac(0x03), exampleMac(0x05)], neighbour: { source: 'lldp', name: 'Core switch' } }); // the console knows nothing of the core switch
    expect(answers.problems).toEqual([]);
  });

  it('knows a switch by one address, whichever of its ports was heard', () => {
    expect(portOf(answers, 'Cellar switch', 1).macs).toEqual([exampleMac(0x01)]); // port 46 of the core switch has an address of its own
    expect(answers.hints.some((h) => h.mac === exampleMac(0xad))).toBe(false);
  });

  it('knows a switch by its name when an announcement leaves out the hardware address', () => {
    expect(portOf(answers, 'Cellar switch', 1).neighbour).toMatchObject({ mac: exampleMac(0x01), port: 'Gi1/0/46' });
    expect(answers.hints.filter((h) => h.ip === '10.99.0.2')).toEqual([expect.objectContaining({ mac: exampleMac(0x01) })]); // not a device of its own
  });

  it('keeps what each said about everything else', () => {
    const about = (n: number) => answers.hints.filter((h) => h.mac === exampleMac(n)).map((h) => [h.source, h.name, h.kind]);
    expect(about(0x21)[0]).toEqual(['unifi', 'Till 1', null]);
    expect(about(0x06)).toEqual([['snmp', 'OFFICE-PRINTER', 'printer']]);
    expect(about(0x09)).toEqual([['snmp', 'rack-ups', 'ups']]);
    expect(answers.hints.find((h) => h.mac === exampleMac(0x30))!.wifiVia).toBe('00-00-5e-00-53-20');
  });

  it('reports progress that only goes forward, in words a person can read', () => {
    const steps = notes.map(([p]) => p);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps.at(-1)).toBeLessThanOrEqual(1);
    expect(notes.map(([, note]) => note)).toContain('Asking the UniFi console');
  });

  it('only reads, and keeps every secret to itself', () => {
    expect(sims.map((s) => s.writes())).toEqual([0, 0, 0, 0, 0]);
    expect(new Set(console_.asked.map((a) => a.method))).toEqual(new Set(['GET']));
    const everything = JSON.stringify([answers, notes]);
    for (const secret of [KEY, COMMUNITY]) expect(everything).not.toContain(secret);
  });

  it('is enough to work out the cables', () => {
    const known = [...hosts(), ...answers.hints.filter((h) => h.mac && !hosts().some((x) => x.mac === h.mac)).map((h) => makeHost({ mac: h.mac, ips: h.ip ? [h.ip] : [], name: h.name, kind: h.kind ?? 'other', wifiVia: h.wifiVia }, AT))];
    const all = [...new Map(known.map((h) => [h.key, h])).values()].map((h) => ({ ...h, kind: answers.hints.find((x) => x.mac === h.mac && x.kind)?.kind ?? h.kind }));
    const links = workOutLinks(all, answers.switches);
    const cable = (sw: number, index: number) => links.filter((l) => l.switchKey === `00-00-5e-00-53-${sw.toString(16).padStart(2, '0')}` && l.portIndex === index).map((l) => [l.hostKey.slice(-2), l.farPort, l.confidence]);
    expect(cable(0x01, 10147)).toEqual([['10', '0/9', 'certain']]);
    expect(cable(0x10, 9)).toEqual([['01', '0/47', 'certain']]);
    expect(cable(0x10, 2)).toEqual([['20', 'Main', 'certain']]);
    expect(cable(0x10, 3)).toEqual([['21', '', 'likely']]);
    expect(cable(0x01, 10105)).toEqual([['06', '', 'likely']]); // the printer
    expect(cable(0x01, 10148)).toEqual([['03', '', 'likely']]); // the firewall
    expect(links.some((l) => l.hostKey.endsWith('30'))).toBe(false); // a phone on Wi-Fi has no cable
  });
});

describe('trying a login', () => {
  it('tries each kind of login where it belongs', async () => {
    expect(await testCredential(logins[0], '')).toEqual({ ok: true, message: 'Connected to the UniFi console, 2 UniFi devices, 2 clients. It can see which port each device is on.' });
    expect(await testCredential(logins[1], '127.0.0.6')).toEqual({ ok: true, message: 'Connected to Cellar switch. It listed 3 ports and can see which devices are on them.' });
    expect((await testCredential({ ...logins[1], community: 'wrong' } as NewCredential, '127.0.0.6')).ok).toBe(false);
  });
});

describe('when things go wrong', () => {
  it('stops both when it is told to', async () => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 30);
    const began = performance.now();
    await expect(askSwitches({ hosts: Array.from({ length: 40 }, (_, i) => host(i + 20, exampleMac(i + 0xb0))), credentials: logins, speed: 'gentle', signal: stop.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(performance.now() - began).toBeLessThan(2000);
  });

  it('has nothing to say about a network where nothing answers', async () => {
    expect(await askSwitches({ hosts: [host(99, exampleMac(0x99))], credentials: [], speed: 'normal' })).toEqual({ switches: [], hints: [], problems: [] });
  });
});
