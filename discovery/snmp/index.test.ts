import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Host, NewCredential } from '../../shared/schema.ts';
import { exampleMac, SCENARIOS, type SimDevice, type SnmpOptions, type SnmpSim, startSnmp, switchDevice } from '../../test/sim/snmp-switch.ts';
import { makeHost } from '../hosts.ts';
import { mayAsk } from './allowed.ts';
import { askSnmp, keepWithin, testSnmp } from './index.ts';
import type { SwitchAnswer } from './read.ts';

const AT = '2026-12-01T01:00:00.000Z';
const host = (n: number, mac = exampleMac(n)): Host => makeHost({ mac, ips: [`127.0.0.${n}`] }, AT);
const V3: Extract<NewCredential, { type: 'snmp-v3' }> = { type: 'snmp-v3', name: 'Switches', user: 'monitor', authProtocol: 'sha', authKey: 'sample-auth-key', privProtocol: 'aes256', privKey: 'sample-priv-key' };
const SECRET: NewCredential = { type: 'snmp-community', name: 'Old gear', community: 'sample-community' };

const sims = new Map<number, SnmpSim>();
let port = 0;
/** Everything listens on the same port at its own 127 address, like a network where it is always 161. */
async function add(n: number, device: SimDevice, options: SnmpOptions = {}): Promise<void> {
  const sim = await startSnmp(device, { ...options, address: `127.0.0.${n}`, port });
  port ||= sim.port;
  sims.set(n, sim);
}

beforeAll(async () => {
  await add(2, SCENARIOS.core());
  await add(3, SCENARIOS.bar());
  await add(4, SCENARIOS.printer());
  await add(5, SCENARIOS.ups());
  // The older way to make a 256 bit key, which only some makers use.
  await add(6, switchDevice({ name: 'Locked switch', about: 'Locked down switch', mac: exampleMac(6), ports: [1, 2, 3].map((i) => ({ index: i, name: `Port ${i}` })) }), {
    communities: [], users: [{ kind: 'v3', user: 'monitor', auth: 'sha', authKey: 'sample-auth-key', priv: 'aes256-blumenthal', privKey: 'sample-priv-key' }],
  });
  await add(8, SCENARIOS.core()); // the core switch again, at its address on another VLAN
  await add(9, switchDevice({ name: 'Old switch', about: 'Old switch', mac: exampleMac(9), ports: [1, 2].map((i) => ({ index: i, name: `Port ${i}` })) }), { communities: ['sample-community'], versions: ['v1'] });
  process.env.FAREND_SNMP_PORT = String(port);
});
afterAll(async () => {
  delete process.env.FAREND_SNMP_PORT;
  await Promise.all([...sims.values()].map((s) => s.stop()));
});

describe('asking a whole network', () => {
  it('finds the switches, describes the rest, and only knocks with the logins it was given', async () => {
    const seen: [number, string][] = [];
    const answers = await askSnmp({
      hosts: [host(8, ''), host(2, exampleMac(1)), host(3, exampleMac(0x10)), host(4), host(5), host(6), host(7), host(9)], credentials: [V3, SECRET], speed: 'normal',
      onProgress: (p, note) => seen.push([p, note]),
    });
    expect(answers.found.map((f) => f.view?.name).sort()).toEqual(['Bar switch', 'Core switch', 'Locked switch', 'Old switch']);
    expect(answers.problems).toEqual([]);

    const core = answers.found.find((f) => f.view?.name === 'Core switch')!;
    expect(core.view!.hostKey).toBe('00-00-5e-00-53-01'); // the address whose hardware address we saw, not the other
    expect(answers.hints.filter((h) => h.name === 'Core switch' && h.source === 'snmp').map((h) => [h.ip, h.because])).toEqual([['127.0.0.2', 'It told us about its 53 ports'], ['127.0.0.8', 'It is another address of Core switch']]);

    expect(answers.hints.find((h) => h.ip === '127.0.0.4')).toEqual({
      mac: exampleMac(4), ip: '127.0.0.4', name: 'OFFICE-PRINTER', source: 'snmp', maker: 'HP', model: 'Example LaserJet 4250', system: 'Serial number SAMPLE-PRN-01', kind: 'printer', wifiVia: '', because: 'It says it is a printer', online: true,
    });
    expect(answers.hints.find((h) => h.ip === '127.0.0.5')).toMatchObject({ kind: 'ups', maker: 'Example Power', model: 'Smart 1500', system: 'Serial number SAMPLE-UPS-01', because: 'It says it is a battery backup' });

    // Neighbours that announced themselves, and a till the scan never found.
    expect(answers.hints).toContainEqual(expect.objectContaining({ source: 'lldp', name: 'Taproom access point', mac: exampleMac(0x20), ip: '10.20.0.117', kind: 'access-point', because: 'It announces itself to Bar switch on port 0/2' }));
    expect(answers.hints).toContainEqual(expect.objectContaining({ mac: exampleMac(0x21), name: '', kind: null, online: true, because: expect.stringMatching(/^(Bar|Core) switch hears it on port /) }));
    const macs = answers.hints.map((h) => h.mac).filter(Boolean);
    expect(answers.hints.filter((h) => h.because.includes('hears it')).every((h) => macs.filter((m) => m === h.mac).length === 1)).toBe(true);

    const asked = [...sims.values()].flatMap((s) => s.asked.map((q) => q.community));
    expect(new Set(asked.map((c) => c.split('@')[0]))).toEqual(new Set(['public', 'sample-community', '']));
    expect([...sims.values()].reduce((n, s) => n + s.writes(), 0)).toBe(0);
    expect(sims.get(4)!.asked.length).toBeLessThan(30); // a printer is left alone once it has said what it is
    expect(JSON.stringify([answers, seen])).not.toMatch(/sample-(auth|priv|community)/);
    const steps = seen.map(([p]) => p);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(steps.at(-1)).toBe(1);
  });

  it('says which saved logins were turned away, and which found nothing', async () => {
    const wrong: NewCredential = { ...V3, name: 'Old password', authKey: 'not-the-right-one' };
    const { problems, found } = await askSnmp({ hosts: [host(6), host(7)], credentials: [wrong, SECRET], speed: 'normal' });
    expect(found).toEqual([]);
    expect(problems).toEqual([
      '1 device answered but would not accept the saved login “Old password”: 127.0.0.6. Check its name, its passwords and the way it scrambles them.',
      'Nothing here accepted the saved login “Old gear”. Check that SNMP is turned on where you expected it to work.',
    ]);
  });

  it('learns the hardware address of a device on the far side of a router', async () => {
    const device = SCENARIOS.printer();
    Object.assign(device.mib, { '1.3.6.1.2.1.4.20.1.2.127.0.0.10': 3, '1.3.6.1.2.1.2.2.1.6.3': Buffer.from('00005e005333', 'hex') });
    await add(10, device);
    const { hints } = await askSnmp({ hosts: [host(10, '')], credentials: [], speed: 'normal' });
    expect(hints).toEqual([expect.objectContaining({ ip: '127.0.0.10', mac: exampleMac(0x33) })]);
  });

  it('does not mistake a switch that hears itself for something new', async () => {
    const itself = { chassis: [4, Buffer.from('00005e00530c', 'hex')] as [number, Buffer], name: 'Cellar switch' };
    await add(12, switchDevice({ name: 'Cellar switch', about: 'Switch', mac: exampleMac(12), ports: [1, 2].map((i) => ({ index: i, name: `Port ${i}`, lldp: [{ ...itself, port: [5, `Port ${3 - i}`] }] })) }));
    const { hints, found } = await askSnmp({ hosts: [host(12)], credentials: [], speed: 'normal' });
    expect(found[0].view!.ports.map((p) => p.neighbour?.port)).toEqual(['Port 2', 'Port 1']); // worth knowing: the cable goes in a circle
    expect(hints.map((h) => h.because)).toEqual(['It told us about its 2 ports']);
  });

  it('keeps going when a switch stops answering part-way', async () => {
    await add(11, SCENARIOS.bar(), { quirks: { diesAfter: 4 } });
    const { problems, found, hints } = await askSnmp({ hosts: [host(11)], credentials: [], speed: 'normal' });
    expect(found.every((f) => !f.view)).toBe(true);
    expect(problems).toEqual(['Bar switch answered at first and then stopped, so Farend could not read its ports.']);
    expect(hints[0]).toMatchObject({ name: 'Bar switch', ip: '127.0.0.11' });
  });

  it('stops promptly, and asks nobody on the public internet, gone quiet or only known by an address the scan never called', async () => {
    const stop = new AbortController();
    const asking = askSnmp({ hosts: [host(2), host(7)], credentials: [], speed: 'gentle', signal: stop.signal });
    setTimeout(() => stop.abort(), 100);
    await expect(asking).rejects.toMatchObject({ name: 'AbortError' });

    const began = Date.now();
    const elsewhere = [
      makeHost({ mac: '', ips: ['203.0.113.9', '2001:db8::9'] }, AT), makeHost({ mac: exampleMac(7), ips: ['127.0.0.7'], online: false }, AT),
      makeHost({ mac: exampleMac(13), ips: ['::1'] }, AT), // a router outside the range that speaks up for the addresses in it
    ];
    expect(await askSnmp({ hosts: elsewhere, credentials: [SECRET], speed: 'normal' })).toEqual({ found: [], hints: [], problems: [] });
    expect(Date.now() - began).toBeLessThan(200);
  });
});

it('leaves out what there is no more room for, however many switches have more to say', () => {
  const room = { macs: 5, arp: 3, heard: 1 };
  const switchWith = (macs: number): SwitchAnswer => ({
    kind: 'switch', own: [], problems: [], arp: Array.from({ length: 2 }, (_, i) => ({ ip: `10.20.0.${i}`, mac: exampleMac(i) })), heard: [],
    view: { hostKey: 'x', ports: [macs, macs].map((n) => ({ macs: Array.from({ length: n }, (_, i) => exampleMac(i)) })) } as SwitchAnswer['view'],
  });
  const all = [switchWith(2), switchWith(2), switchWith(2)];
  for (const a of all) keepWithin(a, room);
  expect(all.map((a) => [a.arp.length, ...a.view!.ports.map((p) => p.macs.length)])).toEqual([[2, 2, 2], [1, 1, 0], [0, 0, 0]]);
  expect(room).toEqual({ macs: 0, arp: 0, heard: 1 });
});

describe('trying one login', () => {
  const at = (n: number): string => `127.0.0.${n}:${port}`;
  it('says what it reached and what it can see', async () => {
    const pub: NewCredential = { type: 'snmp-community', name: 'Public', community: 'public' };
    expect(await testSnmp(pub, at(3))).toEqual({ ok: true, message: 'Connected to Bar switch (Ubiquiti USW-Lite-8-PoE). It listed 10 ports and can see which devices are on them.' });
    expect(await testSnmp(pub, at(4))).toEqual({ ok: true, message: 'Connected to OFFICE-PRINTER (HP Example LaserJet 4250). It isn’t a switch, so it can’t say where cables go.' });
    expect(await testSnmp(V3, at(6))).toEqual({ ok: true, message: 'Connected to Locked switch (Locked down switch). It listed 3 ports, but hasn’t heard any devices on them yet.' });
  });
  it('says what is wrong without giving the login away', async () => {
    expect(await testSnmp({ ...V3, privKey: 'not-the-right-one' }, at(6))).toEqual({ ok: false, message: 'It answered, but would not accept that name and password.' });
    expect(await testSnmp({ type: 'snmp-community', name: 'x', community: 'Public' }, at(3))).toEqual({ ok: false, message: 'Nothing answered at 127.0.0.3. Either SNMP is turned off there, or it uses a different community. Capitals matter.' });
    for (const typed of ['', 'http://10.0.0.1/', '127.0.0.3:99999', 'a b']) expect((await testSnmp(SECRET, typed)).message).toBe('Type the address of a switch, such as 10.0.0.2.');
    expect((await testSnmp(SECRET, '203.0.113.9')).message).toContain('out on the internet');
  });
});

it('knows private addresses from public ones', () => {
  for (const ip of ['10.0.0.1', '172.31.255.1', '192.168.8.1', '169.254.3.4', '100.64.0.1', '127.0.0.1', 'fd12::1', 'fe80::1%eth0', '::1', '::ffff:10.0.0.1']) expect(mayAsk(ip), ip).toBe(true);
  for (const ip of ['8.8.8.8', '172.32.0.1', '192.169.0.1', '100.128.0.1', '2001:db8::1', '::ffff:8.8.8.8', '', 'switch', '1.2.3']) expect(mayAsk(ip), ip).toBe(false);
});
