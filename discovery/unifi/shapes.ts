// What a UniFi console sends, read loosely: a missing or odd field becomes empty rather than an error, and new fields are ignored,
// because Ubiquiti changes these often. Official half: Ubiquiti's API description for Network 11.1.65 (developer.ui.com).
// Older half (undocumented): real replies published by the aiounifi and unpoller projects. A key was seen to work there on Network
// 11.1.61 (github.com/aioue/ansible-unifi-inventory issue 47), and a UCG Ultra to call itself a 'udm' (github.com/unpoller/unpoller issue 1104).
import { z } from 'zod';
import { asMac, tidyText } from '../snmp/values.ts';
import { MOST } from './model.ts';

const any = z.unknown().optional();
const text = (most = 200) => any.transform((v) => (typeof v === 'string' || typeof v === 'number' ? tidyText(String(v), most) : ''));
const mac = any.transform((v) => (typeof v === 'string' ? asMac(v) : ''));
/** Many numbers arrive as words. Nothing here counts from zero or goes below it. */
const amount = any.transform((v) => { const n = typeof v === 'string' && v.trim() ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null; });
const place = amount.transform((n) => (n && Number.isInteger(n) ? n : null));
const yes = any.transform((v) => v === true || v === 1 || v === 'true');
const list = <T extends z.ZodType>(item: T, most: number) => any.transform((v): z.output<T>[] => (Array.isArray(v) ? v.slice(0, most) : []).flatMap((x) => { const r = item.safeParse(x); return r.success ? [r.data] : []; }));
const part = <T extends z.ZodRawShape>(shape: T) => any.transform((v) => z.object(shape).parse(v && typeof v === 'object' ? v : {}));

/* ------------------------------------------------------------------ official: /integration/v1 */

export const Info = z.object({ applicationVersion: z.string() });
/** Every list comes in pages like this. */
export const Page = z.object({ data: z.array(z.unknown()), totalCount: amount });
export const OfficialSite = z.object({ id: z.string().regex(/^[\w-]+$/), internalReference: text(80), name: text() });

const OfficialPort = z.object({
  idx: place, state: text(), connector: text(), maxSpeedMbps: amount, speedMbps: amount,
  poe: any.transform((v) => (v && typeof v === 'object' ? z.object({ standard: text(), state: text(), enabled: yes }).parse(v) : null)),
});
const names = any.transform((v) => (Array.isArray(v) ? v.slice(0, 64).filter((x) => typeof x === 'string') : v && typeof v === 'object' ? Object.keys(v).slice(0, 64) : []));
export const OfficialDevice = z.object({ id: z.string().regex(/^[\w-]+$/), macAddress: mac, ipAddress: text(45), name: text(), model: text(80), state: text(), firmwareVersion: text(80), features: names, interfaces: names });
export const OfficialDetails = z.object({
  interfaces: part({ ports: list(OfficialPort, MOST.ports) }), uplink: part({ deviceId: text() }),
  features: part({ switching: part({ lags: list(z.object({ portIdxs: list(z.int(), MOST.ports) }), MOST.lags) }) }),
});
export const OfficialClient = z.object({ type: text(), name: text(), ipAddress: text(45), macAddress: mac, uplinkDeviceId: text() });

/* ------------------------------------------------------------------ the older half: /api/s/<site>/stat */

/** Its failures come as 200 too, with 'error' in here. */
export const Envelope = z.object({ meta: part({ rc: text(), msg: text() }), data: z.array(z.unknown()) });
export const ClassicSite = z.object({ name: z.string().regex(/^[\w-]+$/), desc: text() });

const Uplink = part({ uplink_mac: mac, uplink_remote_port: place, port_idx: place, type: text() });
const ClassicPort = z.object({
  port_idx: place, name: text(120), media: text(40), up: yes, enable: any.transform((v) => v !== false), speed: amount, max_speed: amount, is_uplink: yes, aggregated_by: place,
  port_poe: yes, poe_caps: amount, poe_good: yes, poe_enable: yes, poe_power: amount, rx_errors: amount, tx_errors: amount, mac: mac,
  mac_table: list(z.object({ mac }), MOST.heard), lldp_table: list(z.object({ lldp_chassis_id: mac, lldp_port_id: text(120), lldp_system_name: text() }), MOST.announced),
});
export const ClassicDevice = z.object({
  mac, ip: text(45), lan_ip: text(45), connect_request_ip: text(45), name: text(), model: text(80), type: text(), version: text(80), serial: text(120), state: amount,
  ethernet_table: list(z.object({ mac }), MOST.addresses), uplink: Uplink, last_uplink: Uplink, downlink_table: list(z.object({ port_idx: place, mac }), MOST.heard),
  lldp_table: list(z.object({ chassis_id: mac, local_port_idx: place, port_id: text(120) }), MOST.announced), port_table: list(ClassicPort, MOST.ports),
});
export type ClassicDevice = z.output<typeof ClassicDevice>;
export const ClassicClient = z.object({
  mac, ip: text(45), last_ip: text(45), fixed_ip: text(45), name: text(), hostname: text(), oui: text(120), is_wired: yes, sw_mac: mac, sw_port: place, ap_mac: mac, network: text(60), vlan: place,
  _last_seen_by_uap: amount,
});
