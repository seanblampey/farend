// Replies with the oddities seen in ones that people have published: numbers as words, fields missing, memories out of date.
import { describe, expect, it } from 'vitest';
import { exampleMac as mac } from '../../test/sim/snmp-switch.ts';
import { classicSites, readClassic } from './classic.ts';
import { UnifiProblem } from './client.ts';
import { joinSite } from './join.ts';
import type { Gear, SiteAnswer } from './model.ts';
import { officialSites, readOfficial } from './official.ts';

const ok = (data: unknown[]) => ({ meta: { rc: 'ok' }, data });
const read = (devices: unknown[], clients: unknown[] = []): Promise<SiteAnswer> => readClassic(async (path) => ok(path.endsWith('/device') ? devices : clients), 'default');
const one = async (device: object): Promise<Gear> => (await read([{ mac: mac(1), type: 'usw', state: 1, ...device }])).gear[0];

describe('the older half of the API', () => {
  it('reads numbers that arrive as words, and copes with fields that are missing', async () => {
    const { ports } = await one({ model: 'US8P60', port_table: [
      { port_idx: 5, name: 'Port 5', media: 'GE', up: true, speed: 1000, port_poe: true, poe_caps: 7, poe_enable: true, poe_good: true, poe_power: '4.40', rx_errors: 3, tx_errors: 1 },
      { port_idx: '6', up: 'true', port_poe: true, poe_caps: 1, poe_enable: false, poe_power: '0.00', aggregated_by: false },
      { port_idx: 7, up: true, port_poe: true, poe_caps: 7, poe_enable: true, poe_power: '51.20', speed: 2500 }, {}, 'nonsense',
    ] });
    expect(ports).toHaveLength(4);
    expect(ports[0]).toMatchObject({ idx: 5, kind: 'rj45', up: true, speed: 1000, poe: 'at', watts: 4.4, errors: 4, group: null });
    expect(ports[1]).toMatchObject({ idx: 6, up: true, speed: null, poe: 'af', watts: 0, errors: null });
    expect(ports[2]).toMatchObject({ poe: 'bt', watts: 51.2, maxSpeed: 2500 });
    expect(ports[3]).toMatchObject({ up: false, poe: 'none', watts: null });
  });

  it('knows a socket by what it takes', async () => {
    const { ports } = await one({ port_table: ['GE', 'FE', '2P5GE', '10GE', 'SFP', 'SFP+', 'SFP28', 'QSFP28', ''].map((media, i) => ({ port_idx: i + 1, media, name: i === 8 ? 'SFP+ 1' : '' })) });
    expect(ports.map((p) => [p.kind, p.maxSpeed])).toEqual([['rj45', 1000], ['rj45', 100], ['rj45', 2500], ['rj45', 10_000], ['sfp', 1000], ['sfp', 10_000], ['sfp', 25_000], ['qsfp', 100_000], ['sfp', null]]);
  });

  it('does not number the ports of old gateways, which do not either', async () => {
    const { ports, kind, ip } = await one({ type: 'ugw', model: 'UGW3', ip: '203.0.113.7', connect_request_ip: '10.20.0.1', port_table: [{ name: 'wan', ifname: 'eth0', up: true }, { name: 'lan', ifname: 'eth1', up: true }] });
    expect(ports.map((p) => [p.idx, p.number, p.label])).toEqual([[1, null, 'wan'], [2, null, 'lan']]);
    expect([kind, ip]).toEqual(['firewall', '10.20.0.1']);
  });

  it('believes where a device is over where it remembers being', async () => {
    const moved = { uplink: { type: 'wire', up: true, port_idx: 8 }, last_uplink: { uplink_mac: mac(2), uplink_remote_port: 6 } };
    expect((await one(moved)).uplink).toEqual({ to: '', port: null, from: 8, radio: false }); // now on a switch the console knows nothing about
    expect((await one({ uplink: { type: 'wire', uplink_mac: mac(2) }, last_uplink: { uplink_mac: mac(2), uplink_remote_port: 6, port_idx: 1 } })).uplink).toEqual({ to: mac(2), port: 6, from: 1, radio: false });
    expect((await one({ uplink: { type: 'wire', uplink_mac: mac(3) }, last_uplink: { uplink_mac: mac(2), uplink_remote_port: 6 } })).uplink).toMatchObject({ to: mac(3), port: null });
    expect((await one({ ...moved, state: 0 })).uplink).toMatchObject({ to: mac(2), port: 6 }); // gone quiet, so memory is all there is
  });

  it('uses what a small device heard on its own port to find which one it is in', async () => {
    const heard = (port_id: string) => ({ uplink: { type: 'wire', uplink_mac: mac(2) }, lldp_table: [{ chassis_id: mac(2), is_wired: true, local_port_idx: 1, local_port_name: 'eth0', port_id }] });
    expect((await one(heard('Port 13'))).uplink).toEqual({ to: mac(2), port: 13, from: 1, radio: false });
    expect((await one(heard('local Port 1'))).uplink!.port).toBe(1);
    expect((await one(heard('Port '))).uplink!.port).toBeNull(); // some versions cut the number off
  });

  it('does not take what is plugged into a device for the way it is plugged in itself', async () => {
    const bar = { chassis_id: mac(2), is_wired: true, local_port_idx: 5, port_id: 'Port 8' };
    const away = { type: 'wire', up: true, port_idx: 1 }; // to the internet, or a router the console doesn't know
    expect((await one({ type: 'udm', uplink: away, lldp_table: [bar] })).uplink).toEqual({ to: '', port: null, from: 1, radio: false });
    expect((await one({ uplink: away, lldp_table: [bar] })).uplink).toEqual({ to: '', port: null, from: 1, radio: false });
    expect((await one({ port_table: [{ port_idx: 1, is_uplink: true }, { port_idx: 5 }], lldp_table: [bar] })).uplink).toMatchObject({ to: '', from: 1 });
    expect((await one({ type: 'udm', lldp_table: [bar] })).uplink).toBeNull();
  });

  it('knows which gear is up, and which is not a switch at all', async () => {
    const up = async (state: unknown) => (await one({ state })).online;
    expect(await Promise.all([0, 1, 2, 4, 5, 6, undefined].map(up))).toEqual([false, true, false, true, true, true, true]);
    const kinds = await Promise.all([['usw', 'USWDA25'], ['usw', 'USPPDUP'], ['uap', 'UP6'], ['usw', 'USPRPS'], ['umbb', 'UMBBE630'], ['usw', 'BRANDNEW1'], ['uap', 'BRANDNEW2'], ['uxg', 'BRANDNEW3'], ['ubb', 'UBBXG']].map(async ([type, model]) => (await one({ type, model })).kind));
    expect(kinds).toEqual(['ups', 'pdu', 'pdu', 'other', 'modem', 'switch', 'access-point', 'router', 'other']);
  });

  it('puts things on Wi-Fi on their access point, not on the switch port behind it', async () => {
    const { clients } = await read([], [
      { mac: mac(0x30).toUpperCase(), is_wired: false, ap_mac: mac(3), sw_mac: mac(1), sw_port: 5, sw_depth: -1, hostname: 'galaxy-s24', name: '', last_ip: '10.20.0.48', oui: 'Example Devices', vlan: 0 },
      { mac: mac(0x31), is_wired: true, sw_mac: mac(1), sw_port: 4, name: mac(0x31), ip: '10.20.0.49', _last_seen_by_usw: 1764550800 }, { mac: mac(0x32), is_wired: true, _last_seen_by_uap: 1764550500 }, { hostname: 'no address' },
    ]);
    expect(clients).toEqual([
      { mac: mac(0x30), ip: '10.20.0.48', name: 'galaxy-s24', maker: 'Example Devices', on: { mac: mac(3), port: null }, wifi: true, wasOnWifi: true, network: '', vlan: null },
      { mac: mac(0x31), ip: '10.20.0.49', name: '', maker: '', on: { mac: mac(1), port: 4 }, wifi: false, wasOnWifi: false, network: '', vlan: null }, // its address is no name
      { mac: mac(0x32), ip: '', name: '', maker: '', on: null, wifi: false, wasOnWifi: true, network: '', vlan: null }, // left the Wi-Fi a moment ago
    ]);
  });

  it('knows a refusal from a fault, both of which can arrive as a normal page', async () => {
    const why = async (body: unknown): Promise<string> => { try { await classicSites(async () => body); return ''; } catch (e) { return e instanceof UnifiProblem ? e.why : 'something else'; } };
    expect(await why({ meta: { rc: 'error', msg: 'api.err.LoginRequired' }, data: [] })).toBe('refused');
    expect(await why({ meta: { rc: 'error', msg: 'api.err.NoPermission' }, data: [] })).toBe('refused');
    expect(await why({ meta: { rc: 'error', msg: 'api.err.ServerError' }, data: [] })).toBe('broken');
    expect(await why({ hello: 'there' })).toBe('missing');
  });
});

describe('the official half of the API', () => {
  const pages = (lists: Record<string, unknown[]>) => async (path: string): Promise<unknown> => {
    const [name, query] = path.replace('/integration/v1/', '').split('?');
    if (!query) return lists[name]?.[0] ?? (() => { throw new UnifiProblem('missing'); })();
    const [offset, limit] = [...new URLSearchParams(query).values()].map(Number);
    const data = (lists[name] ?? []).slice(offset, offset + limit);
    return { offset, limit, count: data.length, totalCount: (lists[name] ?? []).length, data };
  };

  it('keeps going when it cannot describe one device, and notices ports that work as one', async () => {
    const device = (id: string, n: number, more: object = {}) => ({ id, macAddress: mac(n), ipAddress: `10.20.0.${n}`, name: `Switch ${n}`, model: 'USW Pro 24 PoE', state: 'ONLINE', firmwareVersion: '7.1.26', features: ['switching'], interfaces: ['ports'], ...more });
    const { gear } = await readOfficial(pages({
      'sites/s1/devices': [device('d1', 1), device('d2', 2), { id: 'no address' }],
      'sites/s1/devices/d1': [{ ...device('d1', 1), features: { switching: { lags: [{ id: 1, portIdxs: [24, 23] }] } }, interfaces: { ports: [
        { idx: 22, state: 'UP', connector: 'RJ45', maxSpeedMbps: 2500, speedMbps: 2500, poe: { standard: '802.3bt', type: 3, enabled: true, state: 'LIMITED' } },
        { idx: 23, state: 'UP', connector: 'SFPPLUS', maxSpeedMbps: 10_000, speedMbps: 10_000 }, { idx: 24, state: 'DOWN', connector: 'SFPPLUS', maxSpeedMbps: 10_000 }, { state: 'UP' },
      ] } }],
      'sites/s1/clients': [{ type: 'WIRED', id: 'c1', name: mac(0x30), macAddress: mac(0x30), uplinkDeviceId: 'd2' }],
    }), 's1', true, 2);
    expect(gear.map((g) => [g.name, g.model, g.kind, g.ports.length])).toEqual([['Switch 1', 'USW Pro 24 PoE', 'switch', 3], ['Switch 2', 'USW Pro 24 PoE', 'switch', 0]]);
    expect(gear[0].ports).toEqual([
      expect.objectContaining({ idx: 22, kind: 'rj45', speed: 2500, maxSpeed: 2500, poe: 'bt', watts: null, group: null }),
      expect.objectContaining({ idx: 23, kind: 'sfp', speed: 10_000, group: 23 }), expect.objectContaining({ idx: 24, up: false, speed: null, group: 23 }),
    ]);
  });

  it('finds every site, even past the first page', async () => {
    const many = Array.from({ length: 230 }, (_, i) => ({ id: `site-${i}`, internalReference: i ? `ref${i}` : 'default', name: `Site ${i}` }));
    const sites = await officialSites(pages({ sites: many }));
    expect(sites).toHaveLength(230);
    expect(sites[0]).toEqual({ id: 'site-0', ref: 'default', name: 'Site 0' });
  });

  it('fills in what the older half leaves out, and the other way round', async () => {
    const port = { up: true, enabled: true, errors: null, heard: [], lldp: null, group: null, label: '', number: 5, idx: 5 };
    const base = { mac: mac(1), own: [mac(1)], serial: '', online: true, below: [], uplink: { to: mac(2), port: null, from: 5, radio: false } };
    const official: SiteAnswer = { gear: [{ ...base, ip: '', name: 'Core switch', model: 'USW Pro 24 PoE', kind: 'switch', firmware: '7.1.26', ports: [{ ...port, kind: 'sfp', speed: 1000, maxSpeed: 10_000, poe: 'bt', watts: null }] }], clients: [] };
    const classic: SiteAnswer = { gear: [{ ...base, uplink: { to: '', port: null, from: 5, radio: false }, ip: '10.20.0.2', name: '', model: 'BRANDNEW1', kind: 'switch', firmware: '7.1.26.15869', ports: [{ ...port, kind: 'rj45', speed: null, maxSpeed: 1000, poe: 'at', watts: 12.5, errors: 3, label: 'To the bar' }] }], clients: [] };
    expect(joinSite(official, classic).gear).toEqual([{
      ...base, ip: '10.20.0.2', name: 'Core switch', model: 'USW Pro 24 PoE', kind: 'switch', firmware: '7.1.26', ports: [{ ...port, kind: 'sfp', speed: 1000, maxSpeed: 10_000, poe: 'bt', watts: 12.5, errors: 3, label: 'To the bar' }],
    }]);
  });
});
