import { afterEach, describe, expect, it } from 'vitest';
import { host, mac } from '../shared/live/test-kit.ts';
import type { Host, Vantage } from '../shared/schema.ts';
import { BREWERY, type Device, type Sim, startSim } from '../test/sim/devices.ts';
import type { System } from './net/system.ts';
import { type Look, placeNow, placeOf } from './place.ts';

const HERE = '10.20.0';
const on = (net = HERE, me = 50): Vantage['networks'] => [{ adapter: 'eth0', ip: `${net}.${me}`, cidr: `${net}.0/24`, gateway: `${net}.1` }];
type Things = Look['hosts'];
/** Everyone who answered when a whole network was looked at. */
const all = (hosts: Things, net = HERE): Look => ({ vantage: { networks: on(net), targets: [`${net}.0/24`] }, hosts });
/** Everyone who answered when only these addresses were called. */
const few = (hosts: Things, asked: number[], net = HERE): Look => ({ vantage: { networks: on(net), targets: asked.map((n) => `${net}.${n}`) }, hosts });
const at = (n: number, p: Partial<Host> = {}, net = HERE): Host => host({ mac: mac(n), ips: [`${net}.${n}`], ...p });
/** Somebody we have never met, at an address we may well know. */
const stranger = (n: number, net = HERE): Host => at(n, { mac: mac(n + 100) }, net);
const phone = (n: number, tail: number): Host => at(n, { mac: `da:00:5e:00:53:${tail}`, privateMac: true, kind: 'mobile' });
const quiet = (h: Host): Host => ({ ...h, online: false });

const [ROUTER, NAS, PRINTER, PC, TV, CAMERA] = [at(1, { kind: 'router' }), at(20, { kind: 'storage' }), at(30, { kind: 'printer' }), at(31, { kind: 'computer' }), at(40, { kind: 'tv' }), at(41, { kind: 'camera' })];
const ME = at(50, { kind: 'computer' });
const HOME = all([ROUTER, NAS, PRINTER, PC, TV, CAMERA, phone(70, 11), ME]);
const CALLED = [1, 20, 30, 31, 40, 41];
const CAFE = [stranger(1), stranger(20), stranger(21), stranger(22), stranger(23), phone(24, 77)];

describe('at home', () => {
  it('is known by its router, even at night when nearly everything is off', () => {
    expect(placeOf(HOME, few([ROUTER], []))).toBe('same');
    expect(placeOf(HOME, all([ROUTER, ME]))).toBe('same');
  });

  it('is known by everything else after the router was replaced', () => {
    expect(placeOf(HOME, few([stranger(1), NAS, PRINTER, TV, CAMERA], CALLED))).toBe('same');
    expect(placeOf(HOME, all([stranger(1), NAS, PRINTER, PC, TV, CAMERA, ME]))).toBe('same');
  });

  it('is not given up when the router was replaced and only a few things are on, whoever else is about', () => {
    const laptops = [60, 61, 62].map((n) => at(n, { kind: 'laptop' }));
    const visitors = [70, 71, 72].map((n) => at(n, { mac: `da:00:5e:00:53:${n}`, privateMac: true }));
    const home = all([...HOME.hosts, ...laptops]);
    // A glance can't tell what kind of thing it sees.
    for (const about of [[], laptops.map((h) => at(+h.ips[0].slice(-2), {})), visitors]) {
      for (const now of [few([stranger(1), NAS, ...about], CALLED), all([stranger(1), NAS, ...about, ME])]) expect(placeOf(home, now)).toBe('unsure');
    }
  });

  it('is known by what stayed when much besides the router is new', () => {
    expect(placeOf(HOME, all([stranger(1), NAS, PRINTER, PC, TV, ...[60, 61, 62, 63].map((n) => stranger(n)), ME]))).toBe('same');
  });

  it('is known by its router after the network was given other addresses, or from another part of the same site', () => {
    expect(placeOf(HOME, few([at(1, {}, '10.30.0')], [], '10.30.0'))).toBe('same');
  });

  it('is known by its devices after a new router gave everything other addresses', () => {
    const moved = [stranger(1, '10.30.0'), at(7, { mac: NAS.mac }, '10.30.0'), at(8, { mac: PRINTER.mac }, '10.30.0')];
    expect(placeOf(HOME, few(moved, [1], '10.30.0'))).toBe('unsure'); // two of them said hello, so it is worth a proper look
    expect(placeOf(HOME, all([...moved, ...[PC, TV].map((h, i) => at(i + 9, { mac: h.mac }, '10.30.0'))], '10.30.0'))).toBe('same');
  });

  it('is still looked at when nothing answers any more, because that is news', () => {
    for (const now of [few([], CALLED), all([]), all([ME])]) expect(placeOf(HOME, now)).toBe('unsure');
  });

  it('is not doubted for new things in it, or for visitors', () => {
    expect(placeOf(HOME, all([ROUTER, ...CAFE.slice(1), ME]))).toBe('same');
  });
});

describe('somewhere else', () => {
  it('is a cafe that hands out the same addresses', () => {
    expect(placeOf(HOME, few([stranger(1)], CALLED))).toBe('elsewhere'); // guests can often see the router and nobody else
    expect(placeOf(HOME, few([stranger(1), stranger(20)], CALLED))).toBe('elsewhere');
    expect(placeOf(HOME, all([...CAFE, ME]))).toBe('elsewhere');
  });

  it('is a cafe even if only one address was looked at last time, because the rest was known before', () => {
    const last = { ...HOME, vantage: { ...HOME.vantage, targets: ['10.20.0.30'] } };
    for (const now of [few([stranger(1), stranger(20)], CALLED), all([...CAFE, ME])]) expect(placeOf(last, now)).toBe('elsewhere');
  });

  it('is a hotel with other addresses', () => {
    const [router, desk] = [stranger(1, '10.77.0'), stranger(20, '10.77.0')];
    expect(placeOf(HOME, few([router], [1], '10.77.0'))).toBe('elsewhere');
    expect(placeOf(HOME, all([router, desk], '10.77.0'))).toBe('elsewhere');
    expect(placeOf(all([ROUTER, ME]), few([router], [1], '10.77.0'))).toBe('elsewhere'); // even when a router is all there is to know home by
  });

  it('is another part of the same site when even its router is unknown, so whoever moved the computer there has to say so', () => {
    expect(placeOf(HOME, few([stranger(1, '10.30.0'), stranger(8, '10.30.0')], [1], '10.30.0'))).toBe('elsewhere');
  });

  it('is not taken for home because something from home came along', () => {
    const console = at(40, { mac: TV.mac });
    expect(placeOf(HOME, few([stranger(1), console], CALLED))).toBe('unsure');
    expect(placeOf(HOME, all([...CAFE, console, ME]))).toBe('elsewhere');
    for (const kind of ['mobile', 'laptop'] as const) expect(placeOf(all([...HOME.hosts, at(60, { kind })]), few([stranger(1), at(60, { kind })], [...CALLED, 60])), kind).toBe('elsewhere');
  });

  it('is anywhere at all when this computer is on no network', () => {
    expect(placeOf(HOME, { vantage: { networks: [], targets: [] }, hosts: [] })).toBe('elsewhere');
  });

  it('is not hidden by an address that pairs of routers share, which is the same in every office', () => {
    const shared = at(1, { mac: '00:00:5e:00:01:0a', kind: 'router' });
    expect(placeOf(all([shared, NAS, PRINTER, PC]), all([shared, ...CAFE.slice(1)]))).toBe('elsewhere');
    expect(placeOf(all([shared, NAS, PRINTER, PC]), all([shared, NAS]))).toBe('unsure');
  });
});

describe('too little to go by', () => {
  it('is the very first look', () => {
    expect(placeOf(null, all(CAFE))).toBe('unsure');
    expect(placeOf({ vantage: { networks: [], targets: [] }, hosts: [] }, all(CAFE))).toBe('unsure');
  });

  it('is a place with only a router, when the router is another one', () => {
    const tiny = all([ROUTER, phone(70, 11), ME]);
    expect(placeOf(tiny, few([stranger(1)], [1]))).toBe('unsure');
    expect(placeOf(tiny, all([stranger(1), phone(71, 12), ME]))).toBe('unsure');
    expect(placeOf(tiny, all([...CAFE, ME]))).toBe('elsewhere');
  });

  it('is not a place with only three devices', () => {
    const three = all([ROUTER, NAS, PRINTER, ME]);
    expect(placeOf(three, few([ROUTER], []))).toBe('same');
    expect(placeOf(three, few([stranger(1), NAS], [1, 20, 30]))).toBe('unsure');
    expect(placeOf(three, few([stranger(1)], [1, 20, 30]))).toBe('elsewhere');
  });

  it('is a network on the far side of a router, where hardware addresses are missing or come from a switch', () => {
    const far = (hosts: Host[], net = HERE): Look => ({ vantage: { networks: on(net), targets: ['10.60.0.0/24'] }, hosts });
    for (const known of [host({ ips: ['10.60.0.5'] }), at(5, {}, '10.60.0')]) {
      expect(placeOf(far([known, ME]), far([], '172.18.0'))).toBe('unsure'); // Docker and WSL often come back with another network of their own
    }
  });

  it('is part of a network, where the neighbours were never asked about', () => {
    const part = (hosts: Host[]): Look => ({ vantage: { networks: on(), targets: ['10.20.0.30-41'] }, hosts });
    const before = part([PRINTER, PC, TV, CAMERA]);
    expect(placeOf(before, few([stranger(1), stranger(20), stranger(99)], [1, 30, 31, 40, 41]))).toBe('unsure'); // all four really went quiet
  });

  it('is a phone or laptop, which comes and goes', () => {
    expect(placeOf(all([phone(70, 11), at(60, { kind: 'laptop' }), ME]), all(CAFE))).toBe('unsure');
  });
});

it('counts something that was off already neither as missing nor as unknown', () => {
  const before = all([quiet(ROUTER), quiet(NAS), quiet(PRINTER), quiet(PC), TV, ME]);
  expect(placeOf(before, all([stranger(1), TV, ME]))).toBe('same');
  expect(placeOf(before, all([stranger(1), NAS, PRINTER, ME]))).toBe('same');
});

/* ------------------------------------------------------------------ a glance round, on a pretend network */

const sims: Sim[] = [];
afterEach(async () => { await Promise.all(sims.splice(0).map((s) => s.stop())); });
const begin = async (devices: Device[], change: Partial<System> = {}): Promise<Sim> => { const s = await startSim(devices, change); sims.push(s); return s; };

const NET = '127.0.1.0/28';
const brewery = (net = '127.0.1'): Look => ({
  vantage: { networks: [{ adapter: 'eth0', ip: `${net}.14`, cidr: `${net}.0/28`, gateway: `${net}.1` }], targets: [`${net}.0/28`] },
  hosts: BREWERY.map((d) => host({ mac: d.mac, ips: [d.ip.replace('127.0.1', net)] })),
});
const others = (): Device[] => BREWERY.map((d, i) => ({ ...d, mac: mac(i + 100) }));
const newRouter = (): Device[] => BREWERY.map((d, i) => (i ? d : { ...d, mac: mac(100) }));
const messages = (s: Sim): number => [...s.nudged.values()].reduce((a, b) => a + b, 0);

describe('a glance round', () => {
  it('asks nobody anything when the router is the one it knows', async () => {
    const sim = await begin(BREWERY, { readArp: async () => [{ ip: '127.0.1.1', mac: mac(1), adapter: 'eth0' }] });
    expect(await placeNow(brewery(), [NET], undefined, sim.system)).toBe('same');
    expect([messages(sim), sim.requests]).toEqual([0, []]);
  });

  it('takes no notice of containers and other networks on this computer', async () => {
    const box = (n: number): { ip: string; mac: string; adapter: string } => ({ ip: `172.17.0.${n}`, mac: `02:42:ac:11:00:0${n}`, adapter: 'docker0' });
    const few = [{ ...BREWERY[0], mac: mac(100) }, BREWERY[3]];
    const sim = await begin(few, { readArp: async () => [...few.map((d) => ({ ip: d.ip, mac: d.mac, adapter: 'eth0' })), ...[2, 3, 4, 5, 6].map(box)] });
    expect(await placeNow(brewery(), [NET], undefined, sim.system)).toBe('unsure');
  });

  it('calls a few things it remembers when it is another router', async () => {
    const sim = await begin(newRouter());
    expect(await placeNow(brewery(), [NET], undefined, sim.system)).toBe('same');
    expect(messages(sim)).toBeLessThanOrEqual(30);
    expect([sim.requests, sim.trespasses, sim.connections()]).toEqual([[], [], 0]); // no scan: no doors tried, no pages read
  });

  it('knows another place without scanning it, whether or not it uses the same addresses', async () => {
    const sim = await begin(others());
    expect(await placeNow(brewery(), [NET], undefined, sim.system)).toBe('elsewhere');
    expect(await placeNow(brewery('127.0.2'), [NET], undefined, sim.system)).toBe('elsewhere');
    expect(await placeNow(brewery('127.0.2'), ['127.0.2.0/28'], undefined, sim.system)).toBe('elsewhere'); // a watch keeps to the addresses it was given
    expect([sim.requests, sim.trespasses, sim.connections()]).toEqual([[], [], 0]);
  });

  it('finds what it knows at the usual addresses, even if it never says hello', async () => {
    const sim = await begin(newRouter().map(({ ip, mac: m }) => ({ ip, mac: m })));
    expect(await placeNow(brewery(), [NET], undefined, sim.system)).toBe('same');
  });

  it('finds what it knows at other addresses, because most things say hello when asked', async () => {
    const devices = newRouter();
    // Hearing from something isn't enough to get its hardware address into the table.
    const sim = await begin(devices, { readArp: async () => devices.filter((d) => sims[0].nudged.has(d.ip)).map((d) => ({ ip: d.ip, mac: d.mac, adapter: 'eth0' })) });
    expect(await placeNow(brewery('127.0.2'), [NET], undefined, sim.system)).not.toBe('elsewhere');
  });

  it('isn’t at home just because a VPN leads there', async () => {
    const wifi = { name: 'wlan0', ip: '127.0.1.14', cidr: NET, mac: mac(14), type: 'wifi' } as const;
    const sim = await begin(others(), { adapters: async () => [wifi, { name: 'tun0', ip: '127.0.2.14', cidr: '127.0.2.0/28', mac: '', type: 'vpn' }] });
    expect(await placeNow(brewery('127.0.2'), ['127.0.2.0/28'], undefined, sim.system)).toBe('elsewhere');
  });

  it('goes nowhere near the network when there is nothing to compare it with', async () => {
    const never = async (): Promise<never> => { throw new Error('should not be asked'); };
    const sim = await begin([], { adapters: never, gateways: never, readArp: never });
    const far: Look = { ...brewery(), hosts: [host({ ips: ['10.60.0.5'] })] };
    for (const last of [null, far]) expect(await placeNow(last, [NET], undefined, sim.system)).toBe('unsure');
  });

  it('makes no guess when this computer won’t tell', async () => {
    const broken = async (): Promise<never> => { throw new Error('not allowed'); };
    for (const change of [{ adapters: broken }, { readArp: broken }, { readArp: async () => [] }]) expect(await placeNow(brewery(), [NET], undefined, (await begin(BREWERY, change)).system)).toBe('unsure');
    expect(await placeNow(brewery(), ['nonsense'], undefined, (await begin(others())).system)).toBe('unsure'); // the scan has better words for that
  });

  it('sees that there is no network at all', async () => {
    expect(await placeNow(brewery(), [NET], undefined, (await begin([], { adapters: async () => [] })).system)).toBe('elsewhere');
  });

  it('stops when asked', async () => {
    const stop = new AbortController();
    const going = placeNow(brewery(), [NET], stop.signal, (await begin(others(), { patience: 5 })).system);
    setTimeout(() => stop.abort(), 50);
    await expect(going).rejects.toMatchObject({ name: 'AbortError' });
  });
});
