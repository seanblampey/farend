import { describe, expect, it } from 'vitest';
import { Advice, type Host } from '../../shared/schema.ts';
import { makeHost } from '../hosts.ts';
import { type Scene, adviseOn } from './advice.ts';

const host = (n: number, h: Partial<Host> = {}): Host => makeHost({ mac: `00:00:5e:00:53:${n.toString(16).padStart(2, '0')}`, ips: [`10.20.0.${n}`], ...h }, '2026-01-01T00:00:00.000Z');
const ME = host(14, { name: 'sbc-vm1', kind: 'server' });
const router = host(1, { name: 'sbc-gw', kind: 'router' });
const crowd = (n: number, h: Partial<Host> = {}): Host[] => Array.from({ length: n }, (_, i) => host(20 + i, h));
const scene = (s: Partial<Scene> = {}): Scene => ({
  platform: 'linux', inside: '', addresses: ['10.20.0.14'], networks: [{ cidr: '10.20.0.0/24', ip: '10.20.0.14', gateway: '10.20.0.1', tunnel: false }],
  targets: ['10.20.0.0/24'], loopback: false, big: false, asked: { near: 253, far: 0, tunnel: 0 }, pingMissing: false, standIns: [], shared: [], turnedAway: 0,
  hosts: [ME, router, ...crowd(8)], own: new Set([ME.key]), asking: 1, problems: [], ...s,
});
const ids = (s: Partial<Scene> = {}): string[] => adviseOn(scene(s)).map((a) => a.id);
const text = (id: string, s: Partial<Scene>): string => adviseOn(scene(s)).find((a) => a.id === id)?.text ?? `no '${id}'`;

const far: Partial<Scene> = { networks: [], targets: ['10.40.0.0/24'], asked: { near: 0, far: 254, tunnel: 0 } };

describe('what to tell people after a scan', () => {
  it('says nothing when there is nothing to say', () => {
    expect(ids()).toEqual([]);
  });
  it('explains an empty network, and mentions the Mac setting only on a Mac', () => {
    expect(ids({ hosts: [ME] })).toEqual(['nobody-answered']);
    expect(text('nobody-answered', { hosts: [ME] })).not.toContain('Mac');
    expect(text('nobody-answered', { hosts: [ME], platform: 'darwin' })).toContain('Privacy & Security, then Local Network');
    expect(text('nobody-answered', { ...far, hosts: [] })).toContain('reached through a router');
    expect(text('nobody-answered', { ...far, asked: { near: 0, far: 0, tunnel: 254 }, hosts: [] })).toContain('reached through a VPN');
  });
  it('wonders about Wi-Fi that keeps devices apart when only the router answered, and only then', () => {
    expect(ids({ hosts: [ME, router] })).toEqual(['only-the-router']);
    expect(ids({ hosts: [ME, router, host(20)] })).toEqual([]);
    expect(ids({ hosts: [ME, host(20)] })).toEqual([]); // one device, but not the router
    expect(ids({ hosts: [ME, router], networks: [{ cidr: '10.20.0.0/30', ip: '10.20.0.2', gateway: '10.20.0.1', tunnel: false }] })).toEqual([]); // there is only room for two
  });
  it('spots a container on a network of its own', () => {
    const boxed: Partial<Scene> = { inside: 'container', addresses: ['172.18.0.3'], networks: [{ cidr: '172.18.0.0/16', ip: '172.18.0.3', gateway: '172.18.0.1', tunnel: false }], targets: ['172.18.0.0/16'] };
    expect(ids({ ...boxed, hosts: [ME, router] })).toEqual(['inside-docker']);
    expect(ids({ ...boxed, hosts: [ME] })).toEqual(['inside-docker']);
    expect(ids({ inside: 'container' })).toEqual([]); // host networking: it sees what the computer sees
    expect(ids({ ...boxed, inside: '' })).toEqual([]); // plenty of real networks use these addresses
  });
  it('spots the Linux inside Windows, which has a network of its own unless told otherwise', () => {
    const boxed: Partial<Scene> = { inside: 'wsl', addresses: ['172.27.96.5', '172.17.0.1'], networks: [{ cidr: '172.27.96.0/20', ip: '172.27.96.5', gateway: '172.27.96.1', tunnel: false }], targets: ['172.27.96.0/20'], hosts: [ME, router] };
    expect(ids(boxed)).toEqual(['inside-wsl']);
    expect(text('inside-wsl', boxed)).toContain('Windows itself');
    expect(ids({ inside: 'wsl', addresses: ['10.20.0.14', '172.17.0.1'] })).toEqual([]); // it shares the real network
  });
  it('mentions a missing router, unless nothing is handing out addresses at all', () => {
    const none = (cidr: string, ip: string): Partial<Scene> => ({ networks: [{ cidr, ip, gateway: '', tunnel: false }] });
    expect(ids(none('10.20.0.0/24', '10.20.0.14'))).toEqual(['no-router']);
    expect(ids(none('169.254.0.0/16', '169.254.10.5'))).toEqual(['made-up-address']);
    expect(text('made-up-address', none('169.254.0.0/16', '169.254.10.5'))).toContain('169.254.10.5');
    expect(ids(none('10.20.0.0/31', '10.20.0.0'))).toEqual([]);
    const typed: Partial<Scene> = { ...far, hosts: [ME], addresses: ['169.254.10.5'] }; // another network was asked for, but this computer can't go anywhere
    expect(ids(typed)).toEqual(['nobody-answered', 'made-up-address']);
    expect(text('made-up-address', typed)).toContain('169.254.10.5');
    expect(ids({ ...typed, addresses: ['169.254.10.5', '10.20.0.14'] })).toEqual(['nobody-answered']); // only a spare adapter has nothing on the end
  });
  it('explains what can’t be seen from the far side of a router or a VPN', () => {
    expect(ids(far)).toEqual(['from-a-distance']);
    expect(text('from-a-distance', far)).toMatch(/^10\.40\.0\.0\/24 is reached through a router\./);
    expect(text('from-a-distance', { ...far, asked: { near: 0, far: 0, tunnel: 254 } })).toContain('through a VPN');
    expect(text('from-a-distance', { asked: { near: 253, far: 100, tunnel: 0 } })).toMatch(/^Part of this scan is reached through a router\./);
    expect(ids({ ...far, pingMissing: true })).toEqual(['from-a-distance', 'no-ping']);
    expect(ids({ pingMissing: true })).toEqual([]); // nobody needs ping on their own network
  });
  it('points at switches that could say more, by name', () => {
    const core = host(2, { name: 'sbc-core', kind: 'switch' });
    expect(ids({ hosts: [ME, router, core], asking: 0 })).toEqual(['ask-the-switches']);
    expect(text('ask-the-switches', { hosts: [ME, router, core], asking: 0 })).toBe('Farend found sbc-core, but it wouldn’t say what is plugged in. Turn on SNMP in its settings, then scan again to see what is on the end of each cable.');
    const two = [core, host(3, { maker: 'Ubiquiti', kind: 'switch' })];
    expect(text('ask-the-switches', { hosts: [ME, router, ...two], asking: 0 })).toBe('Farend found sbc-core and 10.20.0.3, but none of them would say what is plugged in. Add a key from your UniFi console, or turn on SNMP in their settings, then scan again to see what is on the end of each cable.');
    expect(ids({ hosts: [ME, host(1, { maker: 'Ubiquiti', kind: 'firewall' }), ...crowd(9)], asking: 0 })).toEqual(['ask-unifi']);
    expect(ids({ asking: 0 })).toEqual(['no-switch']);
    expect(ids({ asking: 0, hosts: [ME, router, host(20)] })).toEqual([]);
  });
  it('passes on what went wrong with the switches, in whole sentences', () => {
    const wrong = (n: number): string[] => Array.from({ length: n }, (_, i) => `The UniFi console at 10.20.0.${i + 1} did not accept that key.`);
    expect(text('could-not-ask', { problems: wrong(2), asking: 0 })).toBe(wrong(2).join(' '));
    const long = text('could-not-ask', { problems: wrong(40), asking: 0 });
    expect(long.length).toBeLessThanOrEqual(600);
    expect(long).toMatch(/key\. There are \d\d more like this\.$/);
    expect(text('could-not-ask', { problems: ['x'.repeat(5000), 'y'], asking: 0 })).toMatch(/^x{560} There is 1 more like this\.$/);
  });
  it('explains routers and firewalls that answer for other people', () => {
    expect(text('answers-for-others-1', { standIns: [{ ip: '10.20.0.1', count: 231, unused: true }] })).toMatch(/^10\.20\.0\.1 answered for 231 other addresses/);
    expect(text('many-addresses-1', { standIns: [{ ip: '10.20.0.9', count: 80, unused: false }] })).toContain('answers at 80 addresses');
    expect(text('turned-away', { ...far, turnedAway: 240 })).toContain('10.40.0.0/24 turned down calls to 240 addresses');
  });
  it('explains several devices on one hardware address, and asks when it can’t tell', () => {
    const [extender, server] = [2, 3].map((n) => ({ mac: `00:00:5e:00:53:0${n}`, ips: Array.from({ length: 5 }, (_, i) => `10.20.0.${n}${i}`) }));
    expect(text('shared-hardware', { shared: [{ ...extender, sure: true }] })).toBe('A Wi-Fi extender lends its own hardware address to everything connected through it, and an Apple TV does the same for Macs that are asleep. Each device is listed by itself, but its real hardware address can’t be seen from here, so one that gets a new IP address will look like a new device. 10.20.0.20, 10.20.0.21, 10.20.0.22 and 2 more all answered with 00:00:5e:00:53:02.');
    expect(text('one-or-several', { shared: [{ ...server, sure: false }] })).toMatch(/^Farend lists .* extender .* 10\.20\.0\.30, 10\.20\.0\.31, 10\.20\.0\.32 and 2 more all answered with 00:00:5e:00:53:03\.$/);
    expect(ids({ shared: [{ ...extender, sure: true }, { ...server, sure: false }] })).toEqual(['shared-hardware', 'one-or-several']);
    expect(text('one-or-several', { shared: Array(9).fill({ ...server, sure: false }) })).toMatch(/53:03\. There are \d more like this\.$/);
  });
  it('warns about phones that change, when there are enough of them to matter', () => {
    expect(ids({ hosts: [ME, router, ...crowd(5, { privateMac: true })] })).toEqual(['made-up-hardware']);
    expect(ids({ hosts: [ME, router, ...crowd(4, { privateMac: true })] })).toEqual([]);
    expect(ids({ hosts: [ME, router, ...crowd(5, { privateMac: true }), ...crowd(30)] })).toEqual([]);
  });
  it('suggests a smaller scan after a big one, when that would really help', () => {
    const asked = { near: 65_533, far: 0, tunnel: 0 };
    expect(text('smaller-next-time', { big: true, asked })).toBe('Everything that answered is in 10.20.0.0/24. Scan just that next time.');
    expect(text('smaller-next-time', { big: true, asked, hosts: [router, host(5, { ips: ['10.20.7.5'] })] })).toBe('Everything that answered is in 10.20.0.0/24 and 10.20.7.0/24. Scan just those next time.');
    expect(ids({ big: true, asked, hosts: Array.from({ length: 40 }, (_, i) => host(1, { ips: [`10.20.${i}.5`] })) })).toEqual([]);
    expect(ids({ big: true, asked: { ...asked, near: 900 } })).toEqual([]);
  });
  it('says so when someone scans the computer itself', () => {
    expect(ids({ loopback: true, asked: { near: 0, far: 14, tunnel: 0 }, hosts: [] })).toEqual(['this-computer']);
  });
  it('always fits the report, whatever the names are like', () => {
    const awful = crowd(20, { name: 'n'.repeat(160), kind: 'switch', privateMac: true });
    const all = [
      { hosts: awful, asking: 0, targets: Array(300).fill('255.255.255.250-255.255.255.255') }, { problems: Array(500).fill('It broke.') }, { hosts: [] },
      { standIns: Array(50).fill({ ip: '10.20.0.1', count: 5000, unused: true }), shared: [true, false].map((sure) => ({ mac: '00:00:5e:00:53:02', ips: Array(64).fill('255.255.255.255'), sure })), turnedAway: 60_000, pingMissing: true, big: true, asked: { near: 1, far: 60_000, tunnel: 1 } },
    ];
    for (const s of all) for (const a of adviseOn(scene(s))) expect(Advice.parse(a)).toEqual(a);
    expect(new Set(ids(all[3])).size).toBe(ids(all[3]).length);
  });
});
