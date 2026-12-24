// The most a console can say. Whoever answers at its address is believed, so it must not matter how much that is.
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { readClassic } from './classic.ts';
import type { Client, Gear, GearPort, SiteAnswer } from './model.ts';
import { readOfficial } from './official.ts';
import { viewsOf } from './views.ts';

const SOON = 3000; // ms. It takes a fifth of that on a quiet computer, and took from 4 s to forever when everything was searched for one by one
const MOST_PORTS = 256;
const mac = (n: number): string => `00:${[n >> 24, n >> 16, n >> 8, n].map((b) => (b & 255).toString(16).padStart(2, '0')).join(':')}:01`;
const socket = (idx: number, p: Partial<GearPort> = {}): GearPort => ({ idx, number: idx, label: '', kind: 'rj45', up: true, enabled: true, speed: 1000, maxSpeed: 1000, poe: 'none', watts: null, errors: 0, heard: [], lldp: null, group: null, ...p });
const gear = (n: number, p: Partial<Gear> = {}): Gear => ({ mac: mac(n), own: [mac(n)], ip: '', name: `Switch ${n}`, model: 'USW-24', firmware: '', serial: '', online: true, kind: 'switch', ports: [socket(1), socket(2)], uplink: null, below: [], ...p });
const thing = (n: number, on: number, port: number): Client => ({ mac: mac(n), ip: '', name: '', maker: '', on: { mac: mac(on), port }, wifi: false, wasOnWifi: false, network: '', vlan: null });
const many = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i + 1));
const macsIn = ({ found }: ReturnType<typeof viewsOf>): number => found.flatMap((f) => f.view?.ports ?? []).reduce((n, p) => n + p.macs.length, 0);

async function quick<T>(work: () => T | Promise<T>): Promise<T> {
  const from = performance.now();
  const out = await work();
  expect(performance.now() - from).toBeLessThan(SOON);
  return out;
}
const says = (devices: unknown[], clients: unknown[] = []) => async (path: string) => ({ meta: { rc: 'ok' }, data: path.endsWith('/device') ? devices : clients });

describe('a console that says far too much', () => {
  it('reads no more ports than anything has, and does each group that works as one once', async () => {
    const heard = many(4000, (i) => ({ mac: mac(i + 100) }));
    const port_table = many(2600, (i) => ({ port_idx: i, up: 1, aggregated_by: 1, mac_table: i < 200 ? heard : [] }));
    const all = await quick(async () => viewsOf(await readClassic(says([{ mac: mac(1), type: 'usw', state: 1, port_table }]), 'default'), [], ''));
    const { ports } = all.found[0].view!;
    expect(ports).toHaveLength(MOST_PORTS);
    expect(ports[199].macs).toHaveLength(4000);
  });

  it('leaves off what no report could hold when thousands of switches hear everything on every port', async () => {
    const heard = many(4000, (i) => mac(i + 100_000));
    const all = await quick(() => viewsOf({ gear: many(400, (i) => gear(i, { ports: many(MOST_PORTS, (n) => socket(n, { group: 1, heard: n === 1 ? heard : [] })) })), clients: [] }, [], ''));
    expect(all.found[0].view!.ports[200].macs).toHaveLength(4000);
    expect(macsIn(all)).toBeLessThanOrEqual(1_000_000);
  });

  it('gets through a chain of thousands of switches with everything on the last one', async () => {
    const chain: SiteAnswer = { gear: many(4000, (i) => gear(i, { uplink: i > 1 ? { to: mac(i - 1), port: 2, from: 1, radio: false } : null })), clients: many(50_000, (i) => thing(10_000 + i, 4000, 2)) };
    const all = await quick(() => viewsOf(chain, [], ''));
    expect(all.found[0].view!.ports[1].neighbour).toMatchObject({ name: 'Switch 2', port: 'Port 1' });
    expect(all.found[0].view!.ports[1].macs.slice(0, 2)).toEqual([mac(2), mac(3)]);
    expect(macsIn(all)).toBeLessThanOrEqual(1_000_000);
  });

  it('gets through thousands of switches that go round in a ring, or are all on one port, each heard by name', async () => {
    const ring = many(5000, (i) => gear(i, { uplink: { to: mac((i % 5000) + 1), port: 2, from: 1, radio: false } }));
    expect(macsIn(await quick(() => viewsOf({ gear: ring, clients: [] }, [], '')))).toBe(0);
    const own = (n: number): string[] => many(60, (i) => mac(n * 1000 + i));
    const ports = many(MOST_PORTS, (i) => socket(i, { lldp: { mac: mac(77), name: 'Somebody', port: '' } }));
    const star = [gear(1, { ports }), ...many(4999, (i) => gear(i + 1, { own: [mac(i + 1), ...own(i + 1)], uplink: { to: mac(1), port: 1 + (i % 2), from: 1, radio: false } }))];
    expect((await quick(() => viewsOf({ gear: star, clients: [] }, [], ''))).found).toHaveLength(5000);
  });

  it('counts a device or a client once, however often it is listed', async () => {
    const { gear, clients } = await quick(() => readClassic(says(many(3000, () => ({ mac: mac(1), type: 'usw', state: 1, port_table: many(50, (i) => ({ port_idx: (i % 5) + 1, up: 1 })) })), many(30_000, () => ({ mac: mac(9), is_wired: true, sw_mac: mac(1), sw_port: 3 }))), 'default'));
    expect(gear.map((g) => g.ports.map((p) => p.idx).sort())).toEqual([[1, 2, 3, 4, 5]]);
    expect(clients).toHaveLength(1);
  });

  it('is not stopped by pages longer than it asked for, or by thousands of ports said to work as one', async () => {
    const lags = many(3000, () => ({ portIdxs: many(3000, (i) => i) }));
    const devices = many(150_000, (i) => ({ id: `d${i}`, macAddress: mac(i), interfaces: i < 3 ? ['ports'] : [] }));
    const get = async (path: string): Promise<unknown> => (/\/d\d+$/.test(path) ? { interfaces: { ports: many(3000, (i) => ({ idx: i, state: 'UP' })) }, features: { switching: { lags } } }
      : { data: path.includes('/devices') ? devices.slice(Number(/offset=(\d+)/.exec(path)![1])) : [], totalCount: path.includes('/devices') ? devices.length : 0 });
    const { gear } = await quick(() => readOfficial(get, 'x', true, 4));
    expect(gear).toHaveLength(5000);
    expect(gear[0].ports).toHaveLength(MOST_PORTS);
    expect(gear[0].ports[200].group).toBe(1);
  });
});
