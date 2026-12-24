// The names real makes give their own ports, against drawings of the real thing.
import { describe, expect, it } from 'vitest';
import { demoLive } from '../demo/live.ts';
import { demoSite } from '../demo/site.ts';
import { portsOf } from '../faceplate.ts';
import { findModel } from '../library/index.ts';
import type { Cable, PortKind, Site, SwitchPort, Template } from '../schema.ts';
import { twinsOf } from './equipment.ts';
import { matchPorts } from './ports.ts';
import { freePorts, portLive } from './state.ts';
import { suggestions } from './suggest/index.ts';
import { AT, cord, device, host, live, mac, port, seenLink, siteOf, view } from './test-kit.ts';

type Named = { printed: string; name: string; kind: PortKind; p: Partial<SwitchPort> };
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const names = (from: number, to: number, printed: (n: number) => string, name: (n: number) => string, kind: PortKind = 'rj45', p: Partial<SwitchPort> = {}): Named[] =>
  range(from, to).map((n) => ({ printed: printed(n), name: name(n), kind, p }));
const one = (printed: string, name: string, kind: PortKind = 'rj45'): Named[] => [{ printed, name, kind, p: {} }];
const same = (n: number): string => `${n}`;
/** The number a scan reads off the end of a name. It leaves out names for a job, such as wan1. */
const numberIn = (name: string): number | null => { const m = /^(?:wan|dmz|mgmt|ha)/.test(name) ? null : /(\d+)$/.exec(name); return m && Number(m[1]); };

// With no better clue, a scan takes the last two or four ports to be plug-in ones. That is often right, and here it often is not.
const MAKES: [maker: string, model: string, ports: Named[]][] = [
  ['Cisco', 'C9200L-24P-4G', [...names(1, 24, same, (n) => `Gi1/0/${n}`), ...names(1, 4, (n) => `G ${n}`, (n) => `Gi1/1/${n}`, 'sfp')]],
  ['Cisco', 'CBS350-8P-2G', [...names(1, 8, same, (n) => `gi${n}`), ...names(9, 10, same, (n) => `gi${n}`, 'sfp')]],
  ['Cisco Meraki', 'MS120-8LP', [...names(1, 8, same, (n) => `Port ${n}`), ...names(9, 10, (n) => `SFP ${n}`, (n) => `Port ${n}`, 'sfp')]],
  ['Juniper', 'EX2300-C-12T', [...names(0, 7, same, (n) => `ge-0/0/${n}`), ...names(8, 11, same, (n) => `ge-0/0/${n}`, 'sfp'), ...names(0, 1, (n) => `SFP+ ${n}`, (n) => `xe-0/1/${n}`, 'sfp')]],
  ['HPE Aruba', '2530-8G', [...names(1, 8, same, same), ...names(9, 10, (n) => `${n}T`, same, 'sfp')]],
  ['HPE Aruba', 'CX 6200F 24G PoE 4SFP+', [...names(1, 24, same, (n) => `1/1/${n}`), ...names(25, 28, same, (n) => `1/1/${n}`, 'sfp')]],
  ['Ruckus', 'ICX 7150-C12P', [
    ...names(1, 8, same, (n) => `GigabitEthernet1/1/${n}`), ...names(9, 12, same, (n) => `GigabitEthernet1/1/${n}`, 'sfp'),
    ...names(1, 2, (n) => `C${n}`, (n) => `GigabitEthernet1/2/${n}`), ...names(1, 2, (n) => `X${n}`, (n) => `10GigabitEthernet1/3/${n}`, 'sfp')]],
  ['D-Link', 'DGS-1210-28', [...names(1, 24, same, (n) => `slot0/${n}`), ...names(25, 28, same, (n) => `slot0/${n}`, 'sfp')]],
  ['Netgear', 'GS748T', [...names(1, 46, same, (n) => `g${n}`), ...names(47, 48, (n) => `${n}T`, (n) => `g${n}`), ...names(49, 50, (n) => `${n}F`, (n) => `g${n}`, 'sfp')]],
  ['TP-Link', 'SG2210P', [...names(1, 8, same, (n) => `gigabitEthernet 1/0/${n}`), ...names(9, 10, (n) => `SFP${n - 8}`, (n) => `gigabitEthernet 1/0/${n}`, 'sfp')]],
  ['Fortinet', 'FortiGate 100F', [
    ...names(1, 2, (n) => `WAN${n}`, (n) => `wan${n}`), ...names(1, 2, (n) => `HA${n}`, (n) => `ha${n}`), ...names(1, 16, same, (n) => `port${n}`), ...names(17, 20, same, (n) => `port${n}`, 'sfp'),
    ...names(1, 2, (n) => `X${n}`, (n) => `x${n}`, 'sfp', { maxSpeed: 10_000 })]],
  ['Fortinet', 'FortiGate 60F', [...names(1, 2, (n) => `WAN${n}`, (n) => `wan${n}`), ...one('DMZ', 'dmz'), ...names(1, 5, same, (n) => `internal${n}`), ...one('A', 'a'), ...one('B', 'b')]],
  ['Sophos', 'XGS 126', [...names(1, 8, same, (n) => `Port${n}`), ...names(9, 10, same, (n) => `Port${n}`, 'sfp'), ...names(11, 12, (n) => `${n}/PoE${n - 10}`, (n) => `Port${n}`, 'sfp'), ...names(1, 2, (n) => `F${n}`, (n) => `PortF${n}`, 'sfp')]],
  ['WatchGuard', 'Firebox T80', ['0/WAN', '1/LAN', '2', '3', '4', '5', '6-PoE', '7-PoE'].flatMap((printed, n) => one(printed, `eth${n}`))],
];
const listed = (ports: Named[], p: (n: Named) => Partial<SwitchPort> = () => ({})) => view('sw', ports.map((x, i) => port(i + 1, { name: x.name, number: numberIn(x.name), kind: x.kind, ...x.p, ...p(x) })));

describe('the ports of real makes', () => {
  it.each(MAKES)('%s %s', (maker, model, ports) => {
    const t = findModel(maker, model)!;
    const holes = portsOf(t);
    const placed = (v: ReturnType<typeof view>): Map<string, string> => new Map([...matchPorts(t, v)].map(([id, p]) => [p.name, holes.get(id)!.label]));
    expect(Object.fromEntries(placed(listed(ports)))).toEqual(Object.fromEntries(ports.map((x) => [x.name, x.printed])));
    // Told nothing about which are plug-in ones, it may leave a few out but must not put any in the wrong place. A shared port can be either of its two sockets.
    const blind = placed(listed(ports, () => ({ kind: 'rj45', maxSpeed: null })));
    expect(ports.filter((x) => blind.has(x.name) && parseInt(blind.get(x.name)!, 10) !== parseInt(x.printed, 10) && blind.get(x.name) !== x.printed).map((x) => `${x.name} = ${blind.get(x.name)}`)).toEqual([]);
    expect(ports.filter((x) => x.kind === 'rj45' && !blind.has(x.name)).map((x) => x.name)).toEqual([]);
  });
});

describe('two sockets that share one port', () => {
  const t = findModel('Cisco', 'CBS350-8P-2G')!;
  const socket = (label: string): string => [...portsOf(t).values()].find((h) => h.label === label)!.id;
  const [jack, cage] = [socket('9'), socket('SFP 9')];
  const NAS = device('nas', 'storage', { name: 'Backups', mac: mac(20), ip: '10.20.0.20' });
  const bench = (cables: Cable[], kind: PortKind = 'sfp') => {
    const site = siteOf([device('sw', 'switch', { name: 'Bar switch', templateId: t.id, mac: mac(200), ip: '10.20.0.2' }), NAS], { cables });
    site.templates[t.id] = t;
    const now = live({
      hosts: [host({ mac: mac(200), ips: ['10.20.0.2'], kind: 'switch' }), host({ mac: mac(20), ips: ['10.20.0.20'], kind: 'storage' })],
      switches: [view('00-00-5e-00-53-c8', range(1, 10).map((n) => port(n, { name: `gi${n}`, kind: n > 8 ? kind : 'rj45', up: n === 9, macs: n === 9 ? [mac(20)] : [] })))],
      links: [seenLink('00-00-5e-00-53-c8', 9, '00-00-5e-00-53-14')],
    });
    return { site, now, at: (portId: string) => portLive(site, now, 'sw', portId) };
  };

  it('knows them by their number, and is not taken in by cages that only count themselves', () => {
    const pairs = (maker: string, model: string): string[] => { const x = findModel(maker, model)!; return [...twinsOf(x)].filter(([a]) => portsOf(x).get(a)!.kind === 'rj45').map((ab) => ab.map((id) => portsOf(x).get(id)!.label).join(' and ')); };
    expect(pairs('Cisco', 'CBS350-8P-2G')).toEqual(['9 and SFP 9', '10 and SFP 10']);
    expect(pairs('D-Link', 'DGS-1210-28')).toEqual(['25 and 25F', '26 and 26F', '27 and 27F', '28 and 28F']);
    expect(pairs('Netgear', 'GS748T')).toEqual(['47T and 47F', '48T and 48F']);
    for (const [maker, model] of [['Cisco', 'C9200L-24P-4G'], ['Cisco Meraki', 'MS120-24'], ['TP-Link', 'SG2210P'], ['Juniper', 'EX2300-24T'], ['Ubiquiti', 'US-48']]) expect(pairs(maker, model), model).toEqual([]);
  });
  it('takes it to be the one the record has a cable in, whichever kind the switch says it is', () => {
    for (const kind of ['sfp', 'rj45'] as const) for (const used of [jack, cage]) {
      const { site, now, at } = bench([cord(`sw/${used}`, 'nas/lan-1')], kind);
      expect([jack, cage].map((id) => at(id).state), `${kind} ${used}`).toEqual(used === jack ? ['up', 'unknown'] : ['unknown', 'up']);
      expect(at(used).port?.kind).toBe(used === jack ? 'rj45' : 'sfp');
      expect(suggestions(site, now)).toEqual([]);
    }
  });
  it('draws a cable nobody has recorded into the copper one', () => {
    const { site, now } = bench([]);
    const [s, ...more] = suggestions(site, now);
    expect([s.kind, s.title, more.length]).toEqual(['new-cable', 'Backups is plugged into Bar switch port 9', 0]);
    expect(s.ops[0]).toMatchObject({ op: 'cable.add', cable: { kind: 'unknown', color: null, a: { deviceId: 'sw', portId: jack } } });
  });
  it('raises nothing new about a whole site of switches like that', () => {
    const [site, now] = [demoSite(), demoLive(AT)];
    const like = (id: string, model: string): Template => ({ ...findModel('D-Link', model)!, id }); // the ids of its ports are those of the everyday drawings
    const shared: Site = { ...site, templates: { ...site.templates, 'gen-switch-48-poe': like('gen-switch-48-poe', 'DGS-1210-52MP'), 'gen-switch-24-poe': like('gen-switch-24-poe', 'DGS-1210-28P') } };
    expect(shared.devices.filter((d) => d.kind === 'switch').map((d) => twinsOf(shared.templates[d.templateId]).size)).toEqual([8, 8, 8]);
    expect(suggestions(shared, now).map((s) => s.id)).toEqual(suggestions(site, now).map((s) => s.id));
    for (const c of site.cables) for (const e of [c.a, c.b]) if (e.type === 'port') expect(portLive(shared, now, e.deviceId, e.portId).state, `${e.deviceId} ${e.portId}`).toBe(portLive(site, now, e.deviceId, e.portId).state);
  });
  it('does not offer the other one as free', () => {
    const free = (cables: Cable[]): string[] => { const { site, now } = bench(cables); return freePorts(site, now, site.devices[0]).map((p) => p.label); };
    expect(free([cord(`sw/${cage}`, 'nas/lan-1')])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '10']);
    expect(free([cord(`sw/${jack}`, 'nas/lan-1')])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '10']);
  });
});
