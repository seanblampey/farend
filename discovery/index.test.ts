import { afterEach, describe, expect, it } from 'vitest';
import { BREWERY, type Device, type Sim, startSim } from '../test/sim/devices.ts';
import { type Host, type ScanReport, STAGES, type SeenLink, type Stage, type SwitchPort, type SwitchView } from '../shared/schema.ts';
import { ScanReport as Contract } from '../shared/schema.ts';
import { labelFor } from './fingerprint/describe.ts';
import { kindWord } from './fingerprint/roster.ts';
import { type Parts, ScanError, type ScanOptions, listNetworks, longestScan, scanWith } from './index.ts';
import type { System } from './net/system.ts';
import type { HostHint, SwitchAnswers } from './switches.ts';

const sims: Sim[] = [];
afterEach(async () => { await Promise.all(sims.splice(0).map((s) => s.stop())); });

const NOBODY: SwitchAnswers = { switches: [], hints: [], problems: [] };
type Ran = { report: ScanReport; sim: Sim; stages: Stage[][]; found: { key: string; label: string; total: number }[]; problems: string[]; asked: Parameters<Parts['askSwitches']>[0][] };

async function begin(devices: Device[] = BREWERY, change: Partial<System> = {}): Promise<Sim> {
  const sim = await startSim(devices, change);
  sims.push(sim);
  return sim;
}
async function scan(o: Partial<ScanOptions> = {}, parts: Partial<Parts> = {}, sim?: Sim): Promise<Ran> {
  sim ??= await begin();
  const ran: Omit<Ran, 'report'> = { sim, stages: [], found: [], problems: [], asked: [] };
  const report = await scanWith({
    targets: sim.targets, allowOwn: true, speed: 'normal', services: true, credentials: [], onStages: (s) => ran.stages.push(s), onFound: (f) => ran.found.push(f), onProblem: (step, e) => ran.problems.push(`${step}: ${e}`), ...o,
  }, { system: sim.system, workOutLinks: () => [], ...parts, askSwitches: async (input) => { ran.asked.push(input); return parts.askSwitches ? parts.askSwitches(input) : NOBODY; } });
  return { ...ran, report };
}
const at = (r: ScanReport, n: number): Host | undefined => r.hosts.find((h) => h.ips.includes(`127.0.1.${n}`));
const states = (r: ScanReport): Record<string, string> => Object.fromEntries(r.stages.map((s) => [s.id, s.state]));
const some = (...numbers: number[]): Device[] => BREWERY.filter((d) => numbers.includes(Number(d.ip.split('.')[3])));
/** Sockets and programs in use, once anything on its way out has gone. */
const open = async (): Promise<number> => {
  await new Promise((ok) => { setTimeout(ok, 60); });
  return process.getActiveResourcesInfo().filter((r) => /UDP|TCP|TLS|Process/.test(r)).length;
};

const port = (index: number, macs: string[] = []): SwitchPort => ({ index, name: `Port ${index}`, alias: '', number: index, kind: 'rj45', up: macs.length > 0, enabled: true, speed: 1000, maxSpeed: 1000, watts: null, poe: 'none', vlan: '', macs, neighbour: null, errors: null });
const hint = (h: Partial<HostHint>): HostHint => ({ mac: '', ip: '', name: '', source: 'snmp', maker: '', model: '', system: '', kind: null, wifiVia: '', because: '', online: true, ...h });

describe('scanning a whole network', () => {
  it('finds every device, by the name people know it by, and says what each one is', async () => {
    const sim = await begin();
    const before = await open();
    const { report, stages, found, problems } = await scan({}, {}, sim);
    expect([await open(), sim.connections()]).toEqual([before, 0]); // nothing left behind
    expect(Object.fromEntries(report.hosts.map((h) => [Number(h.ips[0].split('.')[3]), [h.name, h.maker, h.model, h.kind]]))).toEqual({
      1: ['sbc-gw', 'Ubiquiti', 'UDM-Pro', 'firewall'], 2: ['sbc-core', 'Ubiquiti', 'USW-Pro-Max-24-PoE', 'switch'], 3: ['Taproom access point', 'Ubiquiti', 'U7-Pro', 'access-point'],
      4: ['sbc-nas', 'Synology', 'DS920+', 'storage'], 5: ['Office printer', 'Brother', 'HL-L2350DW series', 'printer'], 6: ['ACCOUNTS-PC', 'Dell', '', 'computer'],
      7: ['Taproom camera', 'Dahua', 'IPC-HFW4431R-Z', 'camera'], 8: ['recorder', 'Hikvision', 'DS-7608NI-I2', 'recorder'], 9: ['Menu screen', 'Samsung', 'QN55Q80TAFXZA', 'tv'],
      10: ['Music player', 'Sonos', 'One S18', 'speaker'], 11: ['Taproom iPad', '', '', 'mobile'], 12: ['Cold store thermometer', 'Espressif', '', 'sensor'],
      13: ['', 'Yealink', 'T46U', 'phone'], 14: ['sbc-vm1', '', '', 'server'],
    });
    expect(Contract.parse(report)).toEqual(report);
    for (const h of report.hosts) expect([h.name, h.online, h.because.length > 0, h.key]).toEqual([h.name, true, true, h.mac.replaceAll(':', '-')]);
    expect(at(report, 4)).toMatchObject({ link: 'http://127.0.1.4:5000/', system: 'DSM 7.2', rtt: 1, privateMac: false });
    expect(at(report, 4)?.services.map((s) => s.port)).toEqual([22, 445, 548, 5000]);
    expect(at(report, 11)).toMatchObject({ mac: 'da:00:5e:00:53:0b', privateMac: true }); // slept through the roll call
    expect(report.hosts.filter((h) => h.because.includes('Farend is running on it')).map((h) => h.name)).toEqual(['sbc-vm1']);
    expect(report.vantage).toEqual({ machine: 'sbc-vm1', targets: ['127.0.1.0/28'], networks: [{ adapter: 'eth0', ip: '127.0.1.14', cidr: '127.0.1.0/28', gateway: '127.0.1.1' }] });
    expect(report.advice.map((a) => a.id)).toEqual(['ask-the-switches']);
    expect(Date.parse(report.finishedAt)).toBeGreaterThan(Date.parse(report.startedAt));

    // Every step in turn, never going backwards.
    expect(report.stages.map((s) => [s.id, s.state, s.note])).toEqual([
      ['network', 'done', 'On 127.0.1.0/28'], ['sweep', 'done', '13 answered'], ['addresses', 'done', '13 hardware addresses, 10 makers'], ['names', 'done', '13 of 14 devices gave a name'],
      ['services', 'done', '9 devices with something open'], ['switches', 'done', 'None would say'], ['cables', 'skipped', 'Needs a switch that answers'], ['kinds', 'done', '14 of 14 devices recognised'],
    ]);
    const running = stages.map((s) => s.findIndex((x) => x.state === 'running')).filter((i) => i >= 0);
    expect(running).toEqual([...running].sort((a, b) => a - b));
    expect(new Set(running).size).toBe(STAGES.length);
    for (const id of STAGES) { const parts = stages.map((s) => s.find((x) => x.id === id)!.progress); expect(parts).toEqual([...parts].sort((a, b) => a - b)); }

    // Each device as it turned up, with better names as they came.
    expect(new Set(found.map((f) => f.key))).toEqual(new Set(report.hosts.map((h) => h.key)));
    expect(found.at(-1)?.total).toBe(14);
    const names = new Map(found.map((f) => [f.key, f.label]));
    for (const h of report.hosts) expect(names.get(h.key)).toBe(labelFor(h, kindWord));

    expect([problems, sim.trespasses]).toEqual([[], []]);
    expect(sim.requests.filter((r) => !/^GET /.test(r))).toEqual(['POST 127.0.1.6:5357/device/']); // how Windows is asked for its own description
  });

  it('is gentler, and visits nobody, when asked', async () => {
    const { report, sim } = await scan({ speed: 'gentle', services: false }, {}, await begin(some(1, 5, 7)));
    expect(states(report)).toMatchObject({ services: 'skipped', kinds: 'done' });
    expect(report.stages[4].note).toBe('You chose to leave this out');
    expect(at(report, 5)).toMatchObject({ name: 'Office printer', kind: 'printer' });
    expect(sim.requests).toEqual([]);
  });

  it('works from far away, where only the devices themselves can say who they are', async () => {
    const sim = await begin(some(1, 4, 5, 6), { adapters: async () => [{ name: 'eth0', ip: '127.0.9.5', cidr: '127.0.9.0/24', mac: '00:00:5e:00:53:99', type: 'wired' }], groups: null });
    const { report } = await scan({ targets: ['127.0.1.1-6'] }, {}, sim);
    expect(states(report)).toMatchObject({ addresses: 'skipped', names: 'done', services: 'done' });
    // The router and the computer gave their hardware addresses; the printer has no way to.
    expect([1, 4, 5, 6].map((n) => at(report, n)?.key)).toEqual(['00-00-5e-00-53-01', '00-00-5e-00-53-04', 'ip-127-0-1-5', '00-00-5e-00-53-06']);
    expect(at(report, 5)).toMatchObject({ name: 'Office printer', kind: 'printer', mac: '' });
    expect(at(report, 6)?.maker).toBe('Dell');
    expect(report.vantage.networks).toEqual([{ adapter: 'eth0', ip: '127.0.9.5', cidr: '127.0.9.0/24', gateway: '' }]);
  });

  it('contacts nobody outside the range it was given, whoever answers', async () => {
    const sim = await begin();
    const contacted = new Set<string>();
    const { report } = await scan({ targets: ['127.0.1.4-5'] }, {}, { ...sim, system: { ...sim.system, port: (ip, port, proto) => { contacted.add(ip); return sim.system.port(ip, port, proto); } } });
    expect(report.hosts.map((h) => h.name)).toEqual(['sbc-nas', 'Office printer']);
    // Everything here answers a question to everyone: .15 is 'everyone', and the groups are on 127.0.2.
    expect([...contacted].filter((ip) => ip.startsWith('127.0.1.')).sort()).toEqual(['127.0.1.15', '127.0.1.4', '127.0.1.5']);
  });

  it('forgets a device that was unplugged just before the scan, and keeps a quiet one that is still there', async () => {
    const [here, gone] = [5, 6].map((n) => ({ ip: `127.0.1.${n}`, mac: `00:00:5e:00:53:0${n}`, adapter: 'eth0' }));
    const patience = 0.02;
    const sim = await begin([{ ...here, deaf: true }], { groups: null, patience });
    const began = performance.now();
    // Both are deaf to everything but ARP, and the computer heard from both a moment ago. It takes its neighbours on trust for
    // up to 45 s, and needs 8 s more to find out about one it wants to talk to after that.
    let wondering = Infinity;
    const { report, found, stages } = await scan({}, {}, { ...sim, system: {
      ...sim.system,
      port: (ip, port, proto) => { if (ip === gone.ip && performance.now() - began > 44_000 * patience) wondering = Math.min(wondering, performance.now()); return sim.system.port(ip, port, proto); },
      readArp: async () => (performance.now() - wondering < 8000 * patience ? [here, gone] : wondering < Infinity ? [here] : [here, gone]),
    } });
    expect(report.hosts.map((h) => h.ips[0])).toEqual(['127.0.1.5', '127.0.1.14']);
    expect(new Set(found.map((f) => f.label))).toEqual(new Set(['sbc-vm1', '127.0.1.5']));
    expect(stages.map((s) => s[5].note)).toContain('Checking that 2 quiet devices are still there, which takes up to a minute');
  });

  it('only waits for quiet devices that haven’t answered since the scan began, and only as long as it has to', async () => {
    const [here, gone] = [5, 6].map((n) => ({ ip: `127.0.1.${n}`, mac: `00:00:5e:00:53:0${n}`, adapter: 'eth0' }));
    const patience = 0.02;
    /** How the scan goes when the computer can say how long ago it heard from each of them. */
    const go = async (heard: (since: number) => [string, number][]) => {
      const sim = await begin([{ ...here, deaf: true }], { groups: null, patience });
      const began = performance.now();
      let asked = 0; // when it was last asked, which is just before any waiting
      const { report, stages } = await scan({}, {}, { ...sim, system: {
        ...sim.system,
        readArp: async () => (asked && performance.now() - asked > 5000 * patience ? [here] : [here, gone]),
        lastHeard: async () => { asked = performance.now(); return new Map(heard(asked - began)); },
      } });
      return { ips: report.hosts.map((h) => h.ips[0]), notes: stages.map((s) => s[5].note).filter((n) => n.startsWith('Checking')), waited: (performance.now() - asked) / patience };
    };
    const quick = await go(() => [[here.ip, 0], [gone.ip, 0]]);
    expect([quick.ips, quick.notes]).toEqual([['127.0.1.5', '127.0.1.6', '127.0.1.14'], []]);
    // It last heard from the other one before the scan began, 40 s ago now, so it soon stops taking that on trust.
    const slow = await go((since) => [[here.ip, 0], [gone.ip, Math.max(40_000 * patience, since + 1)]]);
    expect(slow.ips).toEqual(['127.0.1.5', '127.0.1.14']);
    expect(slow.notes[0]).toBe('Checking that 1 quiet device is still there, which takes up to a minute');
    expect(slow.waited).toBeLessThan(35_000);
    // Nobody answers there any more, and the computer knows it.
    const left = await go(() => [[here.ip, 0]]);
    expect([left.ips, left.waited < 30_000]).toEqual([['127.0.1.5', '127.0.1.14'], true]);
  });

  it('adds nobody for an answer from an address that nobody has', async () => {
    const [madeUp, shy] = [6, 7].map((n): Device => ({ ip: `127.0.1.${n}`, mac: `00:00:5e:00:53:0${n}`, asleep: true, host: `Somebody-${n}`, mdns: [{ type: '_companion-link._tcp', label: `Somebody ${n}`, port: 49_152 }] }));
    const sim = await begin([...some(1, 5), madeUp, shy]);
    // Neither was there when it was called. One has no hardware address at all, and the other's turns up once it is called again.
    const table = async (): ReturnType<System['readArp']> => (await sim.system.readArp()).filter((e) => e.ip !== madeUp.ip && (e.ip !== shy.ip || sim.nudged.get(shy.ip)! > 2));
    const { report } = await scan({}, {}, { ...sim, system: { ...sim.system, readArp: table } });
    expect(report.hosts.map((h) => [h.ips[0], h.name, h.mac])).toEqual([
      ['127.0.1.1', 'sbc-gw', '00:00:5e:00:53:01'], ['127.0.1.5', 'Office printer', '00:00:5e:00:53:05'], ['127.0.1.7', 'Somebody 7', '00:00:5e:00:53:07'], ['127.0.1.14', 'sbc-vm1', '00:00:5e:00:53:0e'],
    ]);
    // An address that belongs to the whole network is nobody's either, even when it was asked for.
    expect((await scan({ targets: ['127.0.1.0-15'], services: false }, {}, await begin([...some(1, 5), { ...madeUp, ip: '127.0.1.15' }]))).report.hosts.map((h) => h.ips[0])).toEqual(['127.0.1.1', '127.0.1.5', '127.0.1.14']);
  });

  it('sees through a router that answers for addresses nobody has', async () => {
    const sim = await begin(some(1, 4, 5), { adapters: async () => [{ name: 'eth0', ip: '127.0.1.14', cidr: '127.0.1.0/26', mac: '00:00:5e:00:53:0e', type: 'wired' }] });
    const { report, found } = await scan({ targets: ['127.0.1.0/26'] }, {}, { ...sim, system: {
      ...sim.system,
      readArp: async () => {
        const real = await sim.system.readArp();
        if (!real.length) return [];
        return Array.from({ length: 62 }, (_, i) => `127.0.1.${i + 1}`).map((ip) => real.find((e) => e.ip === ip) ?? { ip, mac: '00:00:5e:00:53:01', adapter: 'eth0' });
      },
    } });
    expect(report.hosts.map((h) => [h.name, h.ips])).toEqual([['sbc-gw', ['127.0.1.1']], ['sbc-nas', ['127.0.1.4']], ['Office printer', ['127.0.1.5']], ['sbc-vm1', ['127.0.1.14']]]);
    expect(report.advice.find((a) => a.id === 'answers-for-others-1')?.text).toMatch(/^127\.0\.1\.1 answered for 58 other addresses/);
    expect(found.at(-1)?.total).toBe(4);
  });
});

describe('behind a Wi-Fi extender, which lends its hardware address to everyone', () => {
  const extender = '00:00:5e:00:53:28';
  const behind = (n: number, d: Partial<Device>): Device => ({ ip: `127.0.1.${n}`, mac: extender, ...d });
  const home = (): Device[] => [
    ...some(1), behind(5, { web: { 80: { title: 'RE450' } } }), behind(6, { host: 'Bedroom-TV', open: [8009] }), behind(7, { quiet: true, open: [445, 3389], wsd: { types: 'wsdp:Device pub:Computer', computer: 'SBC-PC1' } }),
    behind(8, { host: 'Hall-Printer', open: [9100] }), behind(9, { deaf: true }),
  ];

  it('lists each device by itself, looks behind every door, and says why', async () => {
    const { report, found } = await scan({}, {}, await begin(home()));
    expect(report.hosts.map((h) => [h.ips[0] ?? '', h.mac, h.name, h.services.map((s) => s.port)])).toEqual([
      ['', extender, '', []], ['127.0.1.1', '00:00:5e:00:53:01', 'sbc-gw', [22, 80, 443]], ['127.0.1.5', '', 'RE450', [80]], ['127.0.1.6', '', 'Bedroom-TV', [8009]], ['127.0.1.7', '', 'SBC-PC1', [445, 3389]],
      ['127.0.1.8', '', 'Hall-Printer', [9100]], ['127.0.1.9', '', '', []], ['127.0.1.14', '00:00:5e:00:53:0e', 'sbc-vm1', []],
    ]);
    expect(report.advice.find((a) => a.id === 'shared-hardware')?.text).toContain(`127.0.1.5, 127.0.1.6, 127.0.1.7 and 2 more all answered with ${extender}`);
    expect(found.at(-1)?.total).toBe(8);
  });
  it('isn’t talked out of it by a router that sees the same hardware address everywhere', async () => {
    const askSwitches = async (): Promise<SwitchAnswers> => ({ ...NOBODY, hints: [6, 7, 9].map((n) => hint({ mac: extender, ip: `127.0.1.${n}`, name: n === 9 ? 'RE450' : '', because: 'sbc-gw remembers its hardware address', online: false })) });
    const { report } = await scan({ services: false }, { askSwitches }, await begin(home(), { readIpv6: async () => [{ ip: '2001:db8::6', mac: extender, adapter: 'eth0' }] }));
    expect(report.hosts.map((h) => h.ips)).toEqual([[], ['127.0.1.1'], ['127.0.1.5'], ['127.0.1.6'], ['127.0.1.7'], ['127.0.1.8'], ['127.0.1.9'], ['127.0.1.14']]);
    expect(report.hosts[0]).toMatchObject({ mac: extender, name: 'RE450' });
  });
  it('is not fooled by one computer with an address for each website', async () => {
    const server = [5, 6, 7].map((n) => behind(n, { host: 'sbc-vm2', web: { 80: { title: `Shop ${n}` } } }));
    const { report } = await scan({}, {}, await begin([...some(1), ...server]));
    expect(report.hosts.map((h) => h.ips)).toEqual([['127.0.1.1'], ['127.0.1.5', '127.0.1.6', '127.0.1.7'], ['127.0.1.14']]);
    expect(report.advice.map((a) => a.id)).toEqual(['ask-unifi']);
  });
});

describe('what switches add', () => {
  const answers = (): SwitchAnswers => ({
    // Read by its IP address, before anyone knew its hardware address.
    switches: [{ hostKey: '00-00-5e-00-53-02', name: 'sbc-core', maker: 'Ubiquiti', model: 'USW-Pro-Max-24-PoE', serial: '', firmware: '', source: 'snmp', ports: [port(1, ['00:00:5e:00:53:01']), port(5, ['00:00:5e:00:53:05']), port(9, ['00:00:5e:00:53:77']), port(12)] }],
    hints: [
      hint({ mac: '00:00:5e:00:53:02', ip: '127.0.1.2', kind: 'switch', because: 'It told us about its 4 ports' }),
      hint({ mac: '00:00:5e:00:53:77', because: 'sbc-core hears it on port 9' }),
      hint({ mac: 'da:00:5e:00:53:0b', name: 'Mia’s iPad', source: 'unifi', wifiVia: '00-00-5e-00-53-03', because: 'The UniFi console knows it' }),
    ],
    problems: ['The UniFi console at 127.0.1.1 did not accept that key.'],
  });
  const links = (hosts: Host[], switches: SwitchView[]): SeenLink[] => switches.flatMap((v) => v.ports.filter((p) => p.up).map((p) => ({ switchKey: v.hostKey, portIndex: p.index, hostKey: hosts.find((h) => h.mac === p.macs[0])?.key ?? 'nobody', farPort: '', confidence: 'certain' as const, because: 'It is the only thing on that port' })));

  it('puts what they know with the right devices, and adds the ones we missed', async () => {
    const { report, asked, found } = await scan({ credentials: [{ type: 'snmp-community', name: 'Brewery', community: 'hush-hush' }] }, { askSwitches: async ({ onProgress }) => { onProgress?.(0.5, 'Asking sbc-core'); return answers(); }, workOutLinks: links }, await begin(some(1, 2, 3, 5, 11)));
    expect(asked[0]).toMatchObject({ speed: 'normal', credentials: [{ community: 'hush-hush' }] });
    expect(asked[0].hosts.map((h) => h.name).sort()).toEqual(['Office printer', 'Taproom access point', 'Taproom iPad', 'sbc-core', 'sbc-gw', 'sbc-vm1']);
    expect(report.hosts).toHaveLength(7);
    expect(report.hosts.find((h) => h.mac === '00:00:5e:00:53:77')).toMatchObject({ ips: [], online: true, because: ['sbc-core hears it on port 9'] });
    expect(at(report, 11)).toMatchObject({ name: 'Mia’s iPad', wifiVia: '00-00-5e-00-53-03' });
    expect(report.links.map((l) => [l.portIndex, l.hostKey])).toEqual([[1, '00-00-5e-00-53-01'], [5, '00-00-5e-00-53-05'], [9, '00-00-5e-00-53-77']]);
    expect(report.stages.slice(5).map((s) => [s.state, s.note])).toEqual([['done', '1 switch, 3 ports in use'], ['done', '3 devices matched to a port'], ['done', '6 of 7 devices recognised']]);
    expect(report.advice.find((a) => a.id === 'could-not-ask')?.text).toBe('The UniFi console at 127.0.1.1 did not accept that key.');
    expect(found.at(-1)).toEqual({ key: '00-00-5e-00-53-77', label: '00:00:5e:00:53:77', total: 7 });
    expect(JSON.stringify(report)).not.toContain('hush-hush');
  });

  it('follows a switch far away whose hardware address only it could tell us', async () => {
    const sim = await begin([{ ip: '127.0.1.2', mac: '00:00:5e:00:53:02', says: { 22: 'SSH-2.0-dropbear\r\n' } }], { adapters: async () => [], groups: null });
    const { report } = await scan({ targets: ['127.0.1.2-3'], services: false }, {
      askSwitches: async ({ hosts }) => { expect(hosts.map((h) => h.key)).toEqual(['ip-127-0-1-2']); const a = answers(); return { ...a, switches: [{ ...a.switches[0], hostKey: 'ip-127-0-1-2' }], hints: a.hints.slice(0, 1) }; },
      workOutLinks: (hosts, switches) => switches.map((v) => ({ switchKey: v.hostKey, portIndex: 1, hostKey: hosts[0].key, farPort: '', confidence: 'guess', because: 'x' })),
    }, sim);
    expect(report.hosts.map((h) => h.key)).toEqual(['00-00-5e-00-53-02']);
    expect(report.switches.map((v) => v.hostKey)).toEqual(['00-00-5e-00-53-02']);
    expect(report.links[0]).toMatchObject({ switchKey: '00-00-5e-00-53-02', hostKey: '00-00-5e-00-53-02' });
  });

  it('leaves out what makes no sense, and keeps the rest', async () => {
    const good = answers().switches[0];
    const { report, problems } = await scan({ services: false }, {
      askSwitches: async () => ({ ...NOBODY, switches: [good, { ...good, hostKey: 'spaces are not allowed' }, { ...good, hostKey: '00-00-5e-00-53-05', ports: [{ ...port(1), speed: 1.5 }] }] }),
      workOutLinks: () => [{ switchKey: good.hostKey, portIndex: 1, hostKey: '00-00-5e-00-53-01', farPort: '', confidence: 'certain', because: 'x'.repeat(5000) }, { switchKey: good.hostKey, portIndex: 5, hostKey: 'nobody-here', farPort: '', confidence: 'certain', because: '' }],
    }, await begin(some(1, 2, 5)));
    expect([report.switches.length, report.links.length]).toEqual([1, 0]);
    expect(problems.map((p) => p.split(':')[0])).toEqual(['switches', 'switches', 'cables']);
    expect(states(report)).toMatchObject({ switches: 'done', cables: 'done' });
  });
});

describe('when things go wrong', () => {
  const bang = async (): Promise<never> => { throw new Error('bang'); };

  it('carries on without any step that fails, and says which', async () => {
    const { report, problems } = await scan({}, { askSwitches: bang }, await begin(some(1, 5)));
    expect(states(report)).toEqual({ network: 'done', sweep: 'done', addresses: 'done', names: 'done', services: 'done', switches: 'failed', cables: 'skipped', kinds: 'done' });
    expect(report.stages[5].note).toBe('Couldn’t finish asking the switches');
    expect(problems).toEqual(['switches: Error: bang']);
    expect(at(report, 5)?.name).toBe('Office printer');
  });
  it('still finds devices when it can’t read the computer’s settings', async () => {
    const { report } = await scan({ targets: ['127.0.1.1-5'] }, {}, await begin(some(1, 5), { adapters: bang, gateways: bang, readArp: bang, readIpv6: bang, ping: async () => null }));
    expect(states(report)).toMatchObject({ network: 'failed', sweep: 'done', addresses: 'skipped', names: 'done', kinds: 'done' });
    expect([at(report, 1)?.name, at(report, 5)?.name]).toEqual(['sbc-gw', 'Office printer']);
  });
  it('still finds devices when the table of hardware addresses can’t be read', async () => {
    const { report } = await scan({}, {}, await begin(some(1, 5), { readArp: bang }));
    expect(states(report)).toMatchObject({ sweep: 'done', addresses: 'failed', names: 'done', switches: 'done' });
    expect([at(report, 1)?.name, at(report, 5)?.name]).toEqual(['sbc-gw', 'Office printer']);
  });
  it('gives a full report even when every step fails', async () => {
    const { report, problems } = await scan({}, { askSwitches: bang, workOutLinks: () => { throw new Error('bang'); } }, await begin([], { adapters: bang, ping: bang, maker: () => { throw new Error('bang'); } }));
    expect(states(report)).toMatchObject({ network: 'failed', sweep: 'failed' });
    expect(report.hosts).toEqual([]);
    expect(problems.length).toBeGreaterThan(1);
  });

  it('refuses bad targets in plain words before doing anything', async () => {
    for (const [targets, words] of [[['203.0.113.0/24'], /public internet/], [['printer'], /can’t scan “printer”/], [[], /Choose a network/]] as const) {
      const sim = await begin([]);
      const wrong = await scan({ targets: [...targets] }, {}, sim).catch((e: unknown) => e);
      expect(wrong).toBeInstanceOf(ScanError);
      expect((wrong as Error).message).toMatch(words);
      expect(sim.nudged.size).toBe(0);
    }
  });
});

describe('stopping', () => {
  it('stops within a second at any moment, and leaves nothing open', async () => {
    const sim = await begin();
    for (const wait of [0, 30, 300, 700, 1200, 1700, 2100]) {
      const before = await open();
      const stop = new AbortController();
      let pressed = 0;
      setTimeout(() => { pressed = performance.now(); stop.abort(); }, wait);
      await expect(scan({ signal: stop.signal }, { askSwitches: () => new Promise(() => {}) }, sim), `stopped after ${wait} ms`).rejects.toMatchObject({ name: 'AbortError' });
      expect(performance.now() - pressed).toBeLessThan(1000);
      expect([await open(), sim.connections()], `stopped after ${wait} ms`).toEqual([before, 0]);
    }
    expect(sim.trespasses).toEqual([]);
  }, 20_000);
  it('does nothing at all when it was stopped before it began', async () => {
    const sim = await begin(some(1));
    const stages: Stage[][] = [];
    await expect(scan({ signal: AbortSignal.abort(), onStages: (s) => stages.push(s) }, {}, sim)).rejects.toMatchObject({ name: 'AbortError' });
    expect([stages, sim.nudged.size]).toEqual([[], 0]);
  });
});

describe('how long a scan may take', () => {
  it('is half an hour for most networks, and longer where it can really take longer', () => {
    const minutes = (range: string, speed: ScanOptions['speed'] = 'normal'): number => longestScan({ targets: [range], speed }) / 60_000;
    expect(minutes('10.20.0.0/24')).toBe(30);
    // An almost empty /20 beyond a router takes 34 minutes gently, and a /18 with 10,000 devices that never answer a door 31.
    expect(minutes('10.40.0.0/20', 'gentle')).toBeGreaterThan(2 * 34);
    expect(minutes('10.40.0.0/18')).toBeGreaterThan(2 * 31);
    expect(minutes('10.40.0.0/16', 'gentle') * 60_000).toBeLessThan(2 ** 31); // no timer can wait longer
    expect(minutes('printer')).toBe(30); // the scan itself says what is wrong with that
  });
});

describe('listing networks', () => {
  const eth0 = { name: 'eth0', ip: '10.20.0.14', cidr: '10.20.0.0/24', mac: '00:00:5e:00:53:0e', type: 'wired' as const };
  it('suggests the one with a way out, and copes when nobody knows one', async () => {
    const { system } = await begin([], { adapters: async () => [{ ...eth0, name: 'docker0', ip: '172.17.0.1', cidr: '172.17.0.0/16', type: 'virtual' }, eth0], gateways: async () => [{ ip: '10.20.0.1', adapter: 'eth0', local: '', metric: 100 }] });
    expect((await listNetworks(system)).map((n) => [n.adapter, n.gateway, n.type, n.suggested])).toEqual([['eth0', '10.20.0.1', 'wired', true], ['docker0', '', 'virtual', false]]);
    expect((await listNetworks({ ...system, gateways: async () => { throw new Error('bang'); } })).map((n) => [n.adapter, n.suggested])).toEqual([['eth0', true], ['docker0', false]]);
  });
  it('says afterwards where it looked from in the same way, even on a network too big for one scan', async () => {
    const sim = await begin(some(1, 5), { adapters: async () => [{ ...eth0, ip: '127.0.1.14', cidr: '127.0.0.0/8' }] });
    const [offered] = await listNetworks(sim.system);
    const { report } = await scan({ targets: ['127.0.1.1-5'], services: false }, {}, sim);
    expect([offered.cidr, report.vantage.networks[0].cidr]).toEqual(['127.0.1.0/24', '127.0.1.0/24']); // or this computer would seem to have moved since
    expect(offered.gateway).toBe(report.vantage.networks[0].gateway);
    expect(report.hosts.map((h) => h.name)).toEqual(['sbc-gw', 'Office printer']);
  });
});
