import { afterEach, describe, expect, it } from 'vitest';
import type { SwitchPort } from '../../shared/schema.ts';
import { exampleMac, macBytes, SCENARIOS, type SimDevice, type SimPort, type SnmpOptions, type SnmpSim, startSnmp, switchDevice } from '../../test/sim/snmp-switch.ts';
import { greet, passesTrafficOn, readNature, readSwitch, type SwitchAnswer } from './read.ts';
import { type DeviceOptions, type Login, withDevice } from './session.ts';

const V2C: Login = { kind: 'community', version: 'v2c', community: 'public' };
const V3: Extract<Login, { kind: 'v3' }> = { kind: 'v3', user: 'monitor', auth: 'sha256', authKey: 'sample-auth-key', priv: 'aes', privKey: 'sample-priv-key' };

const running: SnmpSim[] = [];
afterEach(async () => { await Promise.all(running.splice(0).map((s) => s.stop())); });

async function read(device: SimDevice, login: Login = V2C, options: SnmpOptions = {}, how: DeviceOptions = {}): Promise<SwitchAnswer & { ports: Map<string, SwitchPort> }> {
  const sim = await startSnmp(device, options);
  running.push(sim);
  const answer = await withDevice(sim.address, login, { port: sim.port, timeout: 200, ...how }, async (d) => readSwitch(d, await greet(d), await readNature(d), 'host-key'));
  expect(sim.writes()).toBe(0);
  return { ...answer, ports: new Map(answer.view?.ports.map((p) => [p.name, p])) };
}
const plain = (n: number, make: (i: number) => Partial<SimPort> & { name: string }): SimPort[] => Array.from({ length: n }, (_, k) => ({ index: k + 1, ...make(k + 1) }));

describe('a switch with one table for all its VLANs', () => {
  it('reads ports, speeds, power, VLANs, neighbours and learned addresses', async () => {
    const { view, kind, ports, problems } = await read(SCENARIOS.bar());
    expect(view).toMatchObject({ hostKey: 'host-key', source: 'snmp', name: 'Bar switch', maker: 'Ubiquiti', model: 'USW-Lite-8-PoE', serial: 'SAMPLE-BAR-01', firmware: '7.1.26' });
    expect(kind).toBe('switch');
    expect(problems).toEqual([]);
    expect([...ports.values()].map((p) => p.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ports.get('0/1')).toMatchObject({ up: false, speed: null, maxSpeed: 1000, alias: 'Spare', watts: 0, macs: [], neighbour: null, vlan: 'Main (1)' });
    expect(ports.get('0/2')).toMatchObject({
      up: true, speed: 1000, watts: 8.2, poe: 'at', macs: [exampleMac(0x20)],
      neighbour: { source: 'lldp', name: 'Taproom access point', port: 'eth0', mac: exampleMac(0x20), ip: '10.20.0.117', about: 'U6-Lite, 6.6.77' },
    });
    expect(ports.get('0/5')).toMatchObject({ speed: 100, watts: 3.9, vlan: 'Cameras (30)' });
    expect(ports.get('0/9')).toMatchObject({ watts: null, poe: 'none', vlan: 'Main (1), and 2 more', neighbour: { name: 'Core switch', port: '0/47', ip: '10.20.0.2' } });
    expect(ports.get('0/9')!.macs.sort()).toEqual([exampleMac(0x01), exampleMac(0x03), exampleMac(0x05)]);
  });
});

describe('a Cisco switch with a table for each VLAN', () => {
  const check = ({ view, ports, arp, own, heard, problems }: Awaited<ReturnType<typeof read>>): void => {
    expect(problems).toEqual([]);
    expect(view).toMatchObject({ maker: 'Cisco', model: 'WS-C2960X-48LPS-L', serial: 'SAMPLE-CORE-01', firmware: '15.2(7)E8' });
    expect(view!.ports).toHaveLength(53); // 48 copper, 4 SFP and the management port; no VLANs and no groups
    expect(ports.get('Fa0')).toMatchObject({ number: null });
    expect(ports.get('Gi1/0/49')).toMatchObject({ number: 49, kind: 'sfp', enabled: false });
    expect(ports.get('Gi1/0/47')!.macs.sort()).toEqual([exampleMac(0x10), exampleMac(0x20), exampleMac(0x21), exampleMac(0x22)]);
    expect(ports.get('Gi1/0/47')).toMatchObject({ vlan: 'Several VLANs', neighbour: { name: 'Bar switch', port: '0/9' } });
    expect(ports.get('Gi1/0/5')).toMatchObject({ alias: 'Office printer', errors: 3, vlan: 'VLAN 1' });
    // Two ports working as one: whatever the pair has heard is behind both.
    for (const name of ['Gi1/0/10', 'Gi1/0/11']) expect(ports.get(name)!.macs.sort()).toEqual([exampleMac(0x05), '00:50:56:00:53:01']);
    expect(ports.get('Gi1/0/12')).toMatchObject({ watts: 6.3, neighbour: { source: 'cdp', name: 'SEP00005E005307', mac: exampleMac(0x07), ip: '10.20.0.150', about: 'Cisco IP Phone 8841' } });
    expect(heard.find((h) => h.neighbour.source === 'cdp')?.kind).toBe('phone');
    expect(arp).toContainEqual({ ip: '10.20.0.1', mac: exampleMac(0x03) });
    expect(own).toContain(exampleMac(0x01));
  };
  it('asks about each VLAN with community@vlan', async () => { check(await read(SCENARIOS.core())); });
  it('asks about each VLAN with a version 3 context', async () => { check(await read(SCENARIOS.core(), V3, { users: [V3], communities: [] })); });

  it('says so when the tables stay locked, and stops trying doors', async () => {
    const spec = (): SimDevice => switchDevice({
      name: 'Core switch', about: 'Cisco IOS Software, C2960 Software', objectId: '1.3.6.1.4.1.9.1.716', services: 6, tables: 'cisco',
      vlans: Object.fromEntries([1, 10, 20, 30, 40, 50, 60].map((n) => [n, `Area ${n}`])),
      ports: plain(8, (i) => ({ name: `Gi0/${i}`, vlan: 20, macs: [exampleMac(i)] })),
    });
    for (const [login, words] of [[V2C, 'It keeps a list for each VLAN'], [V3, 'context vlan- match prefix']] as const) {
      const { problems, view } = await read(spec(), login, { users: [V3], quirks: { locked: true } }, { retries: 0, timeout: 60 });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatch(/^Core switch would not say which devices are on each port\./);
      expect(problems[0]).toContain(words);
      expect(view!.ports).toHaveLength(8);
      expect(new Set(running.at(-1)!.asked.map((q) => q.community.split('@')[1] ?? q.context).filter(Boolean)).size).toBe(3);
    }
  });
});

describe('other makers', () => {
  it('reads an Aruba (HP) switch: an older table, plain numbers, a group and its own PoE table', async () => {
    const { view, ports } = await read(switchDevice({
      name: 'Office switch', about: 'Aruba JL261A 2930F-24G-PoE+-4SFP+ Switch, revision WC.16.10.0012, ROM WC.16.01.0006', objectId: '1.3.6.1.4.1.11.2.3.7.11.181.4', services: 74, tables: 'bridge',
      ports: [...plain(28, (i) => ({
        name: String(i), about: String(i), speed: i > 24 ? 10_000 : 1000, up: i < 4 || i > 26, macs: i < 4 ? [exampleMac(i)] : [], ...(i <= 24 ? { poe: { on: i === 2, class: 3 } } : { lag: i > 26 ? 290 : undefined }),
      })), { index: 290, name: 'Trk1', about: 'Trk1', type: 161, macs: [exampleMac(40), exampleMac(41)] }],
      extra: { '1.3.6.1.4.1.11.2.14.11.1.9.1.1.1.8.1.2': { gauge: 11_400 } },
    }));
    expect(view).toMatchObject({ maker: 'Aruba', firmware: 'WC.16.10.0012' });
    expect(view!.model).toContain('2930F-24G-PoE+');
    expect(view!.ports).toHaveLength(28);
    expect(ports.get('2')).toMatchObject({ number: 2, kind: 'rj45', watts: 11.4, macs: [exampleMac(2)], vlan: '' });
    expect(ports.get('27')).toMatchObject({ kind: 'sfp', macs: [exampleMac(40), exampleMac(41)] });
    expect(ports.get('28')!.macs).toEqual(ports.get('27')!.macs);
  });

  it('reads a MikroTik: ports by interface number, tenths of a watt, and a bridge that is not a port', async () => {
    const { view, kind, ports } = await read(switchDevice({
      name: 'Shed router', about: 'RouterOS CRS112-8P-4S', objectId: '1.3.6.1.4.1.14988.1', services: 78, tables: 'bridge',
      ports: [
        ...plain(8, (i) => ({ name: `ether${i}`, macs: i === 3 ? [exampleMac(3)] : [] })), ...plain(4, (i) => ({ name: `sfp${i}`, index: 8 + i, up: false })),
        { index: 13, name: 'bridge1', type: 209, bridge: null }, { index: 14, name: 'vlan20', type: 135, bridge: null },
      ],
      extra: { '1.3.6.1.4.1.14988.1.1.15.1.1.6.3': { gauge: 47 }, '1.3.6.1.4.1.14988.1.1.15.1.1.6.4': { gauge: 0 } },
    }));
    expect(view).toMatchObject({ maker: 'MikroTik', model: 'CRS112-8P-4S' });
    expect(kind).toBe('router');
    expect(view!.ports).toHaveLength(12);
    expect(ports.get('ether3')).toMatchObject({ number: 3, watts: 4.7, macs: [exampleMac(3)] });
    expect(ports.get('ether4')).toMatchObject({ watts: 0 });
    expect(ports.get('ether1')).toMatchObject({ watts: null, poe: 'none' });
    expect(ports.get('sfp1')).toMatchObject({ number: 1, kind: 'sfp' });
  });

  it('reads a TP-Link: interface numbers that start in the thousands, and power by port number', async () => {
    const { view, ports } = await read(switchDevice({
      name: 'Dock switch', about: 'JetStream 10-Port Gigabit Smart Switch with 8-Port PoE+', objectId: '1.3.6.1.4.1.11863.5.33', services: 3,
      ports: Array.from({ length: 10 }, (_, k) => ({ index: 49153 + k, name: `gigabitEthernet 1/0/${k + 1}`, about: `gigabitEthernet 1/0/${k + 1} : ${k < 8 ? 'copper' : 'fiber'}`, macs: k === 1 ? [exampleMac(9)] : [] })),
      extra: { '1.3.6.1.4.1.11863.6.56.1.1.2.1.1.7.2': 61, '1.3.6.1.4.1.11863.6.56.1.1.2.1.1.7.3': 0, '1.3.6.1.4.1.11863.6.56.1.1.2.1.1.4.2': 300, '1.3.6.1.4.1.11863.6.56.1.1.2.1.1.4.3': 300 },
    }));
    expect(view!.maker).toBe('TP-Link');
    expect(ports.get('gigabitEthernet 1/0/2')).toMatchObject({ number: 2, watts: 6.1, poe: 'at', macs: [exampleMac(9)], kind: 'rj45' });
    expect(ports.get('gigabitEthernet 1/0/9')).toMatchObject({ number: 9, kind: 'sfp', watts: null });
  });

  it('reads Netgear power from whichever of its two tables it has', async () => {
    const { ports } = await read(switchDevice({
      name: '', about: 'NETGEAR GS110TP ProSafe Gigabit PoE Smart Switch', objectId: '1.3.6.1.4.1.4526.100.4.19',
      ports: plain(8, (i) => ({ name: `g${i}`, poe: { on: i === 1, class: 0 } })), extra: { '1.3.6.1.4.1.4526.11.15.1.1.1.2.1.1': { gauge: 5200 }, '1.3.6.1.4.1.4526.11.15.1.1.1.1.1.1': { gauge: 15_400 } },
    }));
    expect(ports.get('g1')).toMatchObject({ number: 1, watts: 5.2, poe: 'af' });
    expect(ports.get('g2')).toMatchObject({ watts: 0, poe: 'af' });
  });

  it('says a port is powering something even when the maker keeps the watts to itself', async () => {
    const { ports } = await read(switchDevice({ name: 'Mystery', about: 'Some switch', objectId: '1.3.6.1.4.1.99999.1', ports: plain(5, (i) => ({ name: `Port ${i}`, poe: { on: i === 4, class: 4 } })) }));
    expect(ports.get('Port 4')).toMatchObject({ watts: null, poe: 'at' });
    expect(ports.get('Port 5')).toMatchObject({ watts: 0, poe: 'at' });
  });

  it('reads a cheap switch that only speaks version 1 and has no names for its ports', async () => {
    const device = switchDevice({ name: '', about: 'Managed Switch', objectId: '1.3.6.1.4.1.99999.2', tables: 'bridge', ports: plain(8, (i) => ({ name: '', about: `Port ${i}`, macs: [exampleMac(i)] })) });
    for (const oid of Object.keys(device.mib)) if (oid.startsWith('1.3.6.1.2.1.31.')) delete device.mib[oid];
    const { ports } = await read(device, { ...V2C, version: 'v1' }, { versions: ['v1'] });
    expect(ports.get('Port 8')).toMatchObject({ number: 8, up: true, speed: 1000, macs: [exampleMac(8)] });
  });

  it('tells stacked switches apart and spreads a stack-only group (ifStack) over its members', async () => {
    const { view, ports } = await read(switchDevice({
      name: 'Stack', about: 'Stack of two', objectId: '1.3.6.1.4.1.9.1.516', services: 6, lagBy: 'stack',
      chassis: [{ model: 'WS-C3750G-24TS-S', serial: 'SAMPLE-A' }, { model: 'WS-C3750G-24TS-S', serial: 'SAMPLE-B' }],
      ports: [...[1, 2].flatMap((unit) => plain(24, (i) => ({ index: unit * 100 + i, name: `Gi${unit}/0/${i}`, ...(i === 24 ? { lag: 900 } : {}) }))), { index: 900, name: 'Po1', type: 161, macs: [exampleMac(9)] }],
    }));
    expect(view).toMatchObject({ model: 'WS-C3750G-24TS-S', serial: 'SAMPLE-A, SAMPLE-B' });
    expect(view!.ports).toHaveLength(48);
    expect(ports.get('Gi1/0/24')!.macs).toEqual([exampleMac(9)]);
    expect(ports.get('Gi2/0/24')).toMatchObject({ number: 24, macs: [exampleMac(9)] });
  });
});

describe('what the far end says', () => {
  const withFar = (over: Partial<SimPort>, more: Partial<Parameters<typeof switchDevice>[0]> = {}): Promise<Awaited<ReturnType<typeof read>>> =>
    read(switchDevice({ name: 'Bar switch', about: 'Switch', ports: plain(8, (i) => ({ name: `Port ${i}`, ...(i === 3 ? over : {}) })), ...more }));
  const far = (n: number, name: string, does = 0x20): NonNullable<SimPort['lldp']>[number] => ({ chassis: [4, macBytes(exampleMac(n))], port: [5, 'eth0'], name, does });

  it('finds the right port whether LLDP names it by name, by number or by hardware address', async () => {
    for (const lldpPorts of ['name', 'index', 'mac'] as const) {
      const { ports } = await withFar({ lldp: [far(9, 'Dock switch')], mac: exampleMac(0x43) }, { lldpPorts });
      expect(ports.get('Port 3')!.neighbour, lldpPorts).toMatchObject({ name: 'Dock switch', mac: exampleMac(9) });
      expect([...ports.values()].filter((p) => p.neighbour)).toHaveLength(1);
    }
  });
  it('reads every kind of identity', async () => {
    const as = async (chassis: [number, string | Buffer], port: [number, string | Buffer], extra = {}): Promise<unknown> => (await withFar({ lldp: [{ chassis, port, ...extra }] })).ports.get('Port 3')!.neighbour;
    expect(await as([5, Buffer.from([1, 10, 20, 0, 9])], [7, '4'])).toMatchObject({ ip: '10.20.0.9', mac: '', port: '4' });
    expect(await as([7, 'dock-switch'], [1, 'Uplink to bar'])).toMatchObject({ name: 'dock-switch', port: 'Uplink to bar' });
    expect(await as([4, '00-00-5E-00-53-09'], [3, macBytes(exampleMac(0x0a))], { portAbout: 'LAN port' })).toMatchObject({ mac: exampleMac(9), port: 'LAN port' });
    expect(await as([6, 'eth1'], [5, 'eth1'], { address: '10.20.0.77' })).toMatchObject({ ip: '10.20.0.77', port: 'eth1' });
    // Juniper gives its own row number, and the name on the front only as a description.
    expect(await as([4, macBytes(exampleMac(9))], [7, '513'], { portAbout: 'ge-0/0/12' })).toMatchObject({ port: 'ge-0/0/12' });
    expect(await as([4, macBytes(exampleMac(9))], [7, '24'], { portAbout: 'Uplink' })).toMatchObject({ port: '24' });
  });
  it('knows a device by the address it talks with, when it announces itself with one next to it', async () => {
    const heard = async (macs: number[], address?: string): Promise<string> => {
      const { ports, heard: all } = await withFar({ macs: macs.map(exampleMac), lldp: [{ chassis: [4, macBytes(exampleMac(0x20))], port: [5, 'eth0'], name: 'Taproom', address }] });
      expect(all[0].neighbour.mac).toBe(ports.get('Port 3')!.neighbour!.mac);
      return ports.get('Port 3')!.neighbour!.mac;
    };
    expect(await heard([0x21, 0x90])).toBe(exampleMac(0x21));
    expect(await heard([0x20, 0x21])).toBe(exampleMac(0x20)); // both are real
    expect(await heard([0x21, 0x22])).toBe(exampleMac(0x20)); // could be either
    expect(await heard([0x90])).toBe(exampleMac(0x20)); // nothing like it
    expect(await heard([0x21], '10.20.0.117')).toBe(exampleMac(0x20)); // its IP address settles who it is
  });
  it('makes no claim when several devices are heard on one port, unless it is a phone with something behind it', async () => {
    expect((await withFar({ lldp: [far(9, 'Dock switch'), far(10, 'Shed switch')] })).ports.get('Port 3')!.neighbour).toBeNull();
    const phone = await withFar({ lldp: [far(11, 'Laptop', 0x01), far(12, 'Desk phone', 0x24)] });
    expect(phone.ports.get('Port 3')!.neighbour).toMatchObject({ name: 'Desk phone' });
    expect(phone.heard).toHaveLength(2); // both are still worth telling the scan about
  });
  it('cleans up what strangers send', async () => {
    const { ports } = await withFar({ alias: 'Till\u0000\u202e 3\r\n', lldp: [{ chassis: [4, macBytes(exampleMac(9))], port: [7, '\u001b[31mred\u0007'], name: 'x'.repeat(250) }] });
    expect(ports.get('Port 3')!.alias).toBe('Till');
    expect(ports.get('Port 3')!.neighbour!.port).toBe('[31mred');
    expect(ports.get('Port 3')!.neighbour!.name).toHaveLength(200);
  });
});

describe('things that are not switches', () => {
  const ask = async (device: SimDevice): Promise<boolean> => {
    const sim = await startSnmp(device);
    running.push(sim);
    return withDevice(sim.address, V2C, { port: sim.port, timeout: 200 }, async (d) => passesTrafficOn(await greet(d), await readNature(d)));
  };
  it('knows printers, battery backups and computers from switches', async () => {
    expect(await ask(SCENARIOS.printer())).toBe(false);
    expect(await ask(SCENARIOS.ups())).toBe(false);
    expect(await ask(switchDevice({ name: 'brew-server', about: 'Linux brew-server 6.8.0-45-generic x86_64', services: 72, tables: 'none', ports: plain(2, (i) => ({ name: `eth${i}` })) }))).toBe(false);
    expect(await ask(SCENARIOS.bar())).toBe(true);
    expect(await ask(SCENARIOS.core())).toBe(true);
  });
  it('keeps what it learned from a switch that dies part-way, unless it never said which ports are up', async () => {
    const quick = { timeout: 40, retries: 0 };
    const early = await read(SCENARIOS.bar(), V2C, { quirks: { diesAfter: 4 } }, quick);
    expect([early.view, early.problems]).toEqual([null, ['Bar switch answered at first and then stopped, so Farend could not read its ports.']]);
    const late = await read(SCENARIOS.bar(), V2C, { quirks: { diesAfter: 25 } }, quick);
    expect(late.problems).toEqual(['Bar switch answered at first and then stopped, so some of what it knows about its ports is missing.']);
    expect(late.view!.ports.filter((p) => p.up)).toHaveLength(4);
    expect(late.ports.get('0/3')!.macs).toEqual([exampleMac(0x21)]);
    const slow = await read(SCENARIOS.bar(), V2C, { quirks: { delay: 15 } }, { timeout: 400, patience: 400 });
    expect(slow.problems).toEqual(['Bar switch was slow to answer, so some of what it knows about its ports is missing.']);
  });
  it('keeps what it learned from a switch that sends far too much, unless that hid which ports are up', async () => {
    const flood = (column: string): Promise<Awaited<ReturnType<typeof read>>> => {
      const { mib } = SCENARIOS.bar();
      return read({ mib: { ...mib, ...Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`${column}.${1000 + i}`, Buffer.alloc(40_000, 65)])) } }, V2C, { quirks: { rows: 1 } }, { timeout: 2000 });
    };
    const early = await flood('1.3.6.1.2.1.2.2.1.2'); // what the ports are called
    expect([early.view, early.problems]).toEqual([null, ['Bar switch sent far more than a switch has to say, so Farend could not read its ports.']]);
    const late = await flood('1.3.6.1.2.1.17.7.1.4.3.1.1'); // what its networks are called
    expect(late.problems).toEqual(['Bar switch sent far more than a switch has to say, so some of what it knows about its ports is missing.']);
    expect(late.ports.get('0/3')!.macs).toEqual([exampleMac(0x21)]);
  });
  it('sees an access point as something on the end of a cable', async () => {
    const { view, kind } = await read(switchDevice({
      name: 'Taproom', about: 'U6-Lite 6.6.77.15402', services: 78, tables: 'none',
      ports: [{ index: 1, name: 'lo', type: 24 }, { index: 2, name: 'eth0' }, { index: 3, name: 'wifi0' }, { index: 4, name: 'ath0' }, { index: 5, name: 'br0' }],
    }));
    expect([view, kind]).toEqual([null, 'access-point']);
  });
});

it('keeps to its limits on an enormous network', async () => {
  const many = Array.from({ length: 9000 }, (_, i) => `02:00:00:00:${(i >> 8).toString(16).padStart(2, '0')}:${(i & 255).toString(16).padStart(2, '0')}`);
  const { ports } = await read(switchDevice({ name: 'Campus', about: 'Big switch', ports: plain(8, (i) => ({ name: `Port ${i}`, macs: i === 1 ? many : [] })) }), V2C, {}, { timeout: 2000 });
  expect(ports.get('Port 1')!.macs).toHaveLength(4096);
});
