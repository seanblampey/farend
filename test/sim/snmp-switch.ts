// A pretend switch that answers real SNMP (versions 1, 2c and 3), for tests and for trying things by hand.
// It only ever listens on this computer (127.x.x.x), holds made-up devices, and can misbehave the way real ones do.
//
//   const sim = await startSnmp(SCENARIOS.bar(), { quirks: { bulk: 'ignored' } });
//   ... ask sim.address on sim.port ...
//   await sim.stop();
//
// By hand:  node test/sim/snmp-switch.ts bar --port 1161
// then start Farend with FAREND_SNMP_PORT=1161 and scan 127.0.0.1.
//
// The addresses of things (OIDs) are written out here on purpose, not shared with discovery/snmp, so that a mistake there shows up.
import dgram, { type RemoteInfo, type Socket } from 'node:dgram';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import snmp, { type Message, type Varbind } from 'net-snmp';
import '../../discovery/snmp/des.ts';
import type { Login } from '../../discovery/snmp/session.ts';

/* ------------------------------------------------------------------ what a device knows */

/** A number is an INTEGER, words are text and a Buffer is raw bytes. The rest name their type. */
export type SimValue = number | string | Buffer | { gauge: number } | { counter: number } | { oid: string } | { ip: string };
export type Mib = Record<string, SimValue>;
/** `vlans` holds what is seen when asked as 'public@10', or with the version 3 context 'vlan-10'. */
export type SimDevice = { mib: Mib; vlans?: Record<number, Mib> };

/** From the range set aside for examples: exampleMac(0x17) is '00:00:5e:00:53:17'. */
export const exampleMac = (n: number): string => `00:00:5e:00:53:${n.toString(16).padStart(2, '0')}`;
export const macBytes = (mac: string): Buffer => Buffer.from(mac.replaceAll(':', ''), 'hex');
const macRow = (mac: string): string => [...macBytes(mac)].join('.');

export type SimNeighbour = {
  /** [subtype, value] as LLDP has them. Chassis: 4 hardware address, 5 network address, 7 anything. */
  chassis: [number, string | Buffer];
  /** Port: 1 description, 3 hardware address, 5 interface name, 7 anything. */
  port: [number, string | Buffer];
  portAbout?: string; name?: string; about?: string; address?: string;
  /** The byte of LLDP capabilities: 0x20 bridge, 0x10 access point, 0x08 router, 0x04 phone, 0x01 ordinary device. */
  does?: number;
};
export type SimCdp = { id: string; port: string; platform: string; address?: string; about?: string; does?: number };

export type SimPort = {
  /** The switch's own number for it. */
  index: number;
  name: string; about?: string; alias?: string;
  /** 6 is a network port, 161 a group of ports working as one, 53 or 135 a VLAN, 24 a loopback. */
  type?: number;
  up?: boolean; enabled?: boolean;
  /** Mb/s. */
  speed?: number;
  mac?: string; errors?: number;
  /** Its number in the bridge tables, or null when it isn't in them. Counts from 1 when left out. */
  bridge?: number | null;
  vlan?: number; tagged?: number[];
  /** Learned addresses, on this port's own VLAN unless one is given. */
  macs?: (string | [mac: string, vlan: number])[];
  /** The index of the group it belongs to. */
  lag?: number;
  poe?: { on: boolean; class?: number; at?: [group: number, port: number] };
  lldp?: SimNeighbour[]; cdp?: SimCdp[];
};

export type SimSwitch = {
  name: string; about: string; objectId?: string; services?: number | null; mac?: string;
  ports: SimPort[];
  vlans?: Record<number, string>;
  /** Where it keeps learned addresses. 'cisco' keeps one table for each VLAN. */
  tables?: 'q-bridge' | 'bridge' | 'cisco' | 'none';
  chassis?: { maker?: string; model?: string; serial?: string; firmware?: string }[];
  arp?: [ip: string, mac: string][];
  /** How it says which ports work as one. */
  lagBy?: 'lacp' | 'stack';
  /** What the port calls itself in LLDP. */
  lldpPorts?: 'name' | 'index' | 'mac';
  extra?: Mib;
};

const system = (s: { name: string; about: string; objectId?: string; services?: number | null }): Mib => ({
  '1.3.6.1.2.1.1.1.0': s.about,
  '1.3.6.1.2.1.1.2.0': { oid: s.objectId ?? '1.3.6.1.4.1.8072.3.2.10' },
  '1.3.6.1.2.1.1.5.0': s.name,
  ...(s.services === null ? {} : { '1.3.6.1.2.1.1.7.0': s.services ?? 2 }),
});

export function switchDevice(s: SimSwitch): SimDevice {
  const mib = system(s);
  const own = s.mac ?? exampleMac(0xf0);
  const bridgePort = new Map(s.ports.map((p, i) => [p, p.bridge === undefined ? i + 1 : p.bridge]));
  const learned = s.ports.flatMap((p) => (p.macs ?? []).map((m) => (typeof m === 'string' ? { p, mac: m, vlan: p.vlan ?? 1 } : { p, mac: m[0], vlan: m[1] })));
  const vlans = s.vlans ?? { 1: 'default' };

  for (const p of s.ports) {
    const [i, up, speed, row] = [p.index, p.up ?? true, p.speed ?? 1000, bridgePort.get(p)];
    Object.assign(mib, {
      [`1.3.6.1.2.1.2.2.1.1.${i}`]: i, [`1.3.6.1.2.1.2.2.1.2.${i}`]: p.about ?? p.name, [`1.3.6.1.2.1.2.2.1.3.${i}`]: p.type ?? 6,
      [`1.3.6.1.2.1.2.2.1.5.${i}`]: { gauge: Math.min(speed * 1e6, 4_294_967_295) }, [`1.3.6.1.2.1.2.2.1.6.${i}`]: macBytes(p.mac ?? own),
      [`1.3.6.1.2.1.2.2.1.7.${i}`]: (p.enabled ?? true) ? 1 : 2, [`1.3.6.1.2.1.2.2.1.8.${i}`]: up ? 1 : 2,
      [`1.3.6.1.2.1.2.2.1.14.${i}`]: { counter: p.errors ?? 0 },
      [`1.3.6.1.2.1.31.1.1.1.1.${i}`]: p.name, [`1.3.6.1.2.1.31.1.1.1.15.${i}`]: { gauge: speed }, [`1.3.6.1.2.1.31.1.1.1.18.${i}`]: p.alias ?? '',
    } satisfies Mib);
    if (p.lag !== undefined) mib[s.lagBy === 'stack' ? `1.3.6.1.2.1.31.1.2.1.3.${p.lag}.${i}` : `1.2.840.10006.300.43.1.2.1.1.13.${i}`] = s.lagBy === 'stack' ? 1 : p.lag;
    if (p.poe) {
      const at = (p.poe.at ?? [1, i]).join('.');
      Object.assign(mib, { [`1.3.6.1.2.1.105.1.1.1.3.${at}`]: 1, [`1.3.6.1.2.1.105.1.1.1.6.${at}`]: p.poe.on ? 3 : 2, [`1.3.6.1.2.1.105.1.1.1.10.${at}`]: (p.poe.class ?? 0) + 1 });
    }
    const lldpPort = row ?? i;
    if (s.ports.some((x) => x.lldp)) {
      const [subtype, id] = s.lldpPorts === 'mac' ? [3, macBytes(p.mac ?? own)] : s.lldpPorts === 'index' ? [7, String(i)] : [5, p.name];
      Object.assign(mib, { [`1.0.8802.1.1.2.1.3.7.1.2.${lldpPort}`]: subtype, [`1.0.8802.1.1.2.1.3.7.1.3.${lldpPort}`]: id, [`1.0.8802.1.1.2.1.3.7.1.4.${lldpPort}`]: p.about ?? p.name });
    }
    p.lldp?.forEach((n, k) => {
      const at = `0.${lldpPort}.${k + 1}`;
      const field = (column: number, value: SimValue): void => { mib[`1.0.8802.1.1.2.1.4.1.1.${column}.${at}`] = value; };
      field(4, n.chassis[0]); field(5, n.chassis[1]); field(6, n.port[0]); field(7, n.port[1]);
      field(8, n.portAbout ?? ''); field(9, n.name ?? ''); field(10, n.about ?? ''); field(12, Buffer.from([n.does ?? 0]));
      if (n.address) mib[`1.0.8802.1.1.2.1.4.2.1.3.${at}.1.4.${n.address}`] = 2;
    });
    p.cdp?.forEach((n, k) => {
      const field = (column: number, value: SimValue): void => { mib[`1.3.6.1.4.1.9.9.23.1.2.1.1.${column}.${i}.${k + 1}`] = value; };
      field(3, 1); field(4, Buffer.from((n.address ?? '0.0.0.0').split('.').map(Number))); field(5, n.about ?? ''); field(6, n.id); field(7, n.port); field(8, n.platform);
      field(9, Buffer.from([0, 0, 0, n.does ?? 0]));
    });
  }

  /** The tables of an ordinary bridge, for all its ports or only those in one VLAN. */
  const bridgeTables = (vlan: number | null): Mib => {
    const out: Mib = {};
    for (const p of s.ports) {
      const n = bridgePort.get(p);
      if (n && (vlan === null || (p.vlan ?? 1) === vlan || p.tagged?.includes(vlan))) out[`1.3.6.1.2.1.17.1.4.1.2.${n}`] = p.index;
    }
    for (const { p, mac, vlan: v } of learned) if (vlan === null || v === vlan) Object.assign(out, { [`1.3.6.1.2.1.17.4.3.1.2.${macRow(mac)}`]: bridgePort.get(p) ?? 0, [`1.3.6.1.2.1.17.4.3.1.3.${macRow(mac)}`]: 3 });
    return out;
  };
  if (s.tables !== 'none') {
    mib['1.3.6.1.2.1.17.1.1.0'] = macBytes(own);
    mib['1.3.6.1.2.1.17.1.2.0'] = [...bridgePort.values()].filter(Boolean).length;
    Object.assign(mib, bridgeTables(s.tables === 'cisco' ? 1 : null));
  }
  if ((s.tables ?? 'q-bridge') === 'q-bridge') {
    for (const row of Object.keys(mib)) if (row.startsWith('1.3.6.1.2.1.17.4.3.')) delete mib[row];
    for (const { p, mac, vlan } of learned) mib[`1.3.6.1.2.1.17.7.1.2.2.1.2.${vlan}.${macRow(mac)}`] = bridgePort.get(p) ?? 0;
    for (const p of s.ports) if (bridgePort.get(p)) mib[`1.3.6.1.2.1.17.7.1.4.5.1.1.${bridgePort.get(p)}`] = { gauge: p.vlan ?? 1 };
    for (const [id, name] of Object.entries(vlans)) {
      const map = (has: (p: SimPort) => boolean): Buffer => {
        const bytes = Buffer.alloc(Math.ceil(Math.max(8, ...[...bridgePort.values()].map((n) => n ?? 0)) / 8));
        for (const p of s.ports) { const n = bridgePort.get(p); if (n && has(p)) bytes[(n - 1) >> 3] |= 0x80 >> ((n - 1) & 7); }
        return bytes;
      };
      const untagged = (p: SimPort): boolean => (p.vlan ?? 1) === Number(id);
      Object.assign(mib, {
        [`1.3.6.1.2.1.17.7.1.4.3.1.1.${id}`]: name, [`1.3.6.1.2.1.17.7.1.4.3.1.2.${id}`]: map((p) => untagged(p) || !!p.tagged?.includes(Number(id))),
        [`1.3.6.1.2.1.17.7.1.4.3.1.4.${id}`]: map(untagged),
      });
    }
  }
  if (s.tables === 'cisco') {
    for (const [id, name] of Object.entries(vlans)) Object.assign(mib, { [`1.3.6.1.4.1.9.9.46.1.3.1.1.2.1.${id}`]: 1, [`1.3.6.1.4.1.9.9.46.1.3.1.1.4.1.${id}`]: name });
    for (const p of s.ports) if ((p.type ?? 6) === 6) mib[p.tagged ? `1.3.6.1.4.1.9.9.46.1.6.1.1.14.${p.index}` : `1.3.6.1.4.1.9.9.68.1.2.2.1.2.${p.index}`] = p.tagged ? 1 : p.vlan ?? 1;
  }
  s.chassis?.forEach((c, k) => {
    const field = (column: number, value: SimValue): void => { mib[`1.3.6.1.2.1.47.1.1.1.1.${column}.${1000 * (k + 1)}`] = value; };
    field(4, 0); field(5, 3); field(7, `Unit ${k + 1}`); field(10, c.firmware ?? ''); field(11, c.serial ?? ''); field(12, c.maker ?? ''); field(13, c.model ?? '');
  });
  for (const [ip, mac] of s.arp ?? []) mib[`1.3.6.1.2.1.4.22.1.2.1.${ip}`] = macBytes(mac);
  Object.assign(mib, s.extra);
  return { mib, vlans: s.tables !== 'cisco' ? undefined : Object.fromEntries(Object.keys(vlans).map((id) => [id, { ...system(s), ...bridgeTables(Number(id)) }])) };
}

/* ------------------------------------------------------------------ answering */

export type Quirks = {
  /** Milliseconds before each answer. */
  delay?: number;
  /** Asking for many rows at once is never answered, or answered with an error. */
  bulk?: 'ignored' | 'error';
  /** After the last row under this address it starts again from the first. */
  loopAt?: string;
  /** Never answers anything about this address. */
  deafAt?: string;
  /** What asking past the very last value does. */
  end?: 'silence' | 'error' | 'repeat';
  /** Most rows in one answer. */
  rows?: number;
  /** Loses the first few questions. */
  lose?: number;
  /** Sends rubbish and a booby-trapped packet ahead of its answers to version 1 and 2c. */
  hostile?: boolean;
  /** Stops answering for good after this many questions. */
  diesAfter?: number;
  /** Has a table for each VLAN but won't open them to this login. */
  locked?: boolean;
};
export type SnmpOptions = {
  address?: string; port?: number; communities?: string[]; users?: Extract<Login, { kind: 'v3' }>[];
  versions?: ('v1' | 'v2c' | 'v3')[]; quirks?: Quirks;
};
export type SnmpSim = {
  address: string; port: number;
  /** Every question so far, oldest first. */
  asked: { version: string; community: string; context: string; oids: string[] }[];
  /** How many times someone tried to change something. Farend never should. */
  writes: () => number;
  stop: () => Promise<void>;
};

const under = (oid: string, top?: string): boolean => top !== undefined && (oid === top || oid.startsWith(`${top}.`));
const compare = (a: number[], b: number[]): number => {
  for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
};

function varbind(oid: string, v: SimValue): Varbind {
  const T = snmp.ObjectType;
  if (typeof v === 'number') return { oid, type: T.Integer, value: v };
  if (typeof v === 'string') return { oid, type: T.OctetString, value: v };
  if (Buffer.isBuffer(v)) return { oid, type: T.OctetString, value: v.length ? v : '' };
  if ('gauge' in v) return { oid, type: T.Gauge, value: v.gauge };
  if ('counter' in v) return { oid, type: T.Counter, value: v.counter };
  return 'oid' in v ? { oid, type: T.OID, value: v.oid } : { oid, type: T.IpAddress, value: v.ip };
}

/** A device's values in the order SNMP walks them. */
function reader(mib: Mib, loopAt?: string) {
  const list = Object.keys(mib).map((oid) => ({ oid, parts: oid.split('.').map(Number) })).sort((a, b) => compare(a.parts, b.parts));
  return {
    get: (oid: string): Varbind | null => (oid in mib ? varbind(oid, mib[oid]) : null),
    last: list[list.length - 1]?.oid ?? '',
    next(oid: string): Varbind | null {
      const parts = oid.split('.').map(Number);
      let [low, high] = [0, list.length];
      while (low < high) { const mid = (low + high) >> 1; if (compare(list[mid].parts, parts) <= 0) low = mid + 1; else high = mid; }
      let found = list[low];
      if (oid !== loopAt && under(oid, loopAt) && !under(found?.oid ?? '', loopAt)) found = list.find((x) => under(x.oid, loopAt))!;
      return found ? varbind(found.oid, mib[found.oid]) : null;
    },
  };
}

/** A version 3 reply to a version 2 question, claiming to be signed. net-snmp trips over it. */
function boobyTrap(id: number): Buffer {
  const tlv = (tag: number, ...parts: (Buffer | number[])[]): Buffer => { const body = Buffer.concat(parts.map((p) => Buffer.from(p))); return Buffer.concat([Buffer.from([tag, body.length]), body]); };
  const int = (n: number): Buffer => { const b = Buffer.alloc(4); b.writeInt32BE(n); return tlv(2, b); };
  const security = tlv(0x30, tlv(4, [1, 2, 3, 4, 5]), int(0), int(0), tlv(4), tlv(4, Buffer.alloc(12)), tlv(4));
  return tlv(0x30, int(3), tlv(0x30, int(id), int(65507), tlv(4, [1]), int(3)), tlv(4, security), tlv(0x30, tlv(4), tlv(4), tlv(0xa2, int(id), int(0), int(0), tlv(0x30))));
}

export async function startSnmp(device: SimDevice, o: SnmpOptions = {}): Promise<SnmpSim> {
  const { address = '127.0.0.1', port = 0, communities = ['public'], users = [], versions = ['v1', 'v2c', 'v3'], quirks: q = {} } = o;
  if (!/^127\.\d+\.\d+\.\d+$/.test(address)) throw new Error('This pretend switch only listens on this computer. Use 127.0.0.1 or another 127 address.');
  const main = reader(device.mib, q.loopAt);
  const inVlan = new Map(Object.entries(device.vlans ?? {}).map(([id, mib]) => [id, reader(mib, q.loopAt)]));
  const asked: SnmpSim['asked'] = [];
  let [writes, stopped] = [0, false];
  let socket!: Socket;
  const agent = snmp.createAgent({
    port: 161, address, // what net-snmp insists on being told; the line below is what really happens
    dgramModule: { createSocket: (type) => { socket = dgram.createSocket(type); const bind = socket.bind.bind(socket); socket.bind = () => bind(port, address); return socket; } },
  }, () => { /* questions from strangers are ignored, as a real switch does */ });
  const [L, P] = [snmp.SecurityLevel, { none: 'none', des: 'des', aes: 'aes', aes256: 'aes256r', 'aes256-blumenthal': 'aes256b' }];
  for (const c of communities) for (const name of [c, ...[...inVlan.keys()].map((id) => `${c}@${id}`)]) agent.getAuthorizer().addCommunity(name);
  for (const u of users) {
    agent.getAuthorizer().addUser({
      name: u.user, level: u.auth === 'none' ? L.noAuthNoPriv : u.priv === 'none' ? L.authNoPriv : L.authPriv,
      authProtocol: snmp.AuthProtocols[u.auth], authKey: u.authKey, privProtocol: snmp.PrivProtocols[P[u.priv]], privKey: u.privKey,
    });
  }

  const answer = (sock: Socket, message: Message, from: RemoteInfo): void => {
    const { pdu } = message;
    const version = message.version === snmp.Version1 ? 'v1' : message.version === snmp.Version2c ? 'v2c' : 'v3';
    const oids = pdu.varbinds.map((v) => v.oid);
    const [community = '', vlan = ''] = (message.community ?? '').split('@');
    asked.push({ version, community: message.community ?? '', context: pdu.contextName ?? '', oids });
    if (!versions.includes(version) || asked.length <= (q.lose ?? 0) || asked.length > (q.diesAfter ?? Infinity) || (version !== 'v3' && !communities.includes(community))) return;
    const inside = vlan || (pdu.contextName ?? '').replace(/^vlan-/, '');
    if (q.locked && inside && version !== 'v3') return;
    const view = inVlan.get(inside) ?? main;
    const out = pdu.getResponsePduForRequest();
    const fail = (status: number, at = 1): void => { Object.assign(out, { errorStatus: status, errorIndex: at, varbinds: pdu.varbinds.map((v) => ({ oid: v.oid, type: snmp.ObjectType.Null, value: null })) }); };
    const { NoSuchName, GeneralError, AuthorizationError } = snmp.ErrorStatus;
    const end = (oid: string): Varbind => (q.end === 'repeat' ? view.get(view.last)! : { oid, type: snmp.ObjectType.EndOfMibView, value: null });
    const bulk = pdu.type === snmp.PduType.GetBulkRequest;
    if (bulk && q.bulk === 'ignored') return;
    if (oids.some((x) => under(x, q.deafAt))) return;

    if (pdu.type === snmp.PduType.SetRequest) { writes++; fail(snmp.ErrorStatus.NotWritable); }
    else if (q.locked && inside) fail(AuthorizationError);
    else if (bulk && q.bulk === 'error') fail(GeneralError);
    else if (pdu.type === snmp.PduType.GetRequest) {
      const missing = oids.findIndex((x) => !view.get(x));
      if (version === 'v1' && missing >= 0) fail(NoSuchName, missing + 1);
      else out.varbinds = oids.map((x) => view.get(x) ?? { oid: x, type: snmp.ObjectType.NoSuchObject, value: null });
    } else {
      const rows = bulk ? Math.min(pdu.maxRepetitions ?? 1, q.rows ?? 64) : 1;
      let at = oids;
      for (let r = 0; r < rows; r++) {
        const step = at.map((x) => view.next(x) ?? end(x));
        const over = at.some((x) => !view.next(x));
        if (over && q.end === 'silence') { if (!r) return; break; }
        if (over && (version === 'v1' || q.end === 'error')) { if (!r) fail(version === 'v1' ? NoSuchName : GeneralError); break; }
        out.varbinds.push(...step);
        if (over) break;
        at = step.map((v) => v.oid);
      }
    }
    setTimeout(() => {
      if (stopped) return;
      if (q.hostile && version !== 'v3') for (const packet of [Buffer.from('not SNMP at all'), Buffer.from([0x30, 0x84, 0xff]), ...(asked.length % 5 ? [] : [boobyTrap(pdu.id)])]) sock.send(packet, from.port, from.address);
      agent.sendResponse(sock, from, message, out);
    }, q.delay ?? 0);
  };
  Object.assign(agent, { getRequest: answer, getNextRequest: answer, getBulkRequest: answer, setRequest: answer, onProxyRequest: answer });
  await once(socket, 'listening');
  return {
    address, port: socket.address().port, asked, writes: () => writes,
    stop: async () => { if (stopped) return; stopped = true; const closed = once(socket, 'close'); agent.close(); await closed; },
  };
}

/* ------------------------------------------------------------------ ready-made devices */

const ports = (n: number, make: (i: number) => Partial<SimPort> = () => ({})): SimPort[] =>
  Array.from({ length: n }, (_, k) => ({ index: k + 1, name: `0/${k + 1}`, about: `Slot: 0 Port: ${k + 1} Gigabit - Level`, up: false, speed: 1000, ...make(k + 1) }));

export const SCENARIOS = {
  /** A 48 port switch that keeps a table for each VLAN. The bar switch is on port 47, the firewall on 48 and a server on two ports working as one. */
  core: (): SimDevice => switchDevice({
    name: 'Core switch', about: 'Cisco IOS Software, C2960X Software (C2960X-UNIVERSALK9-M), Version 15.2(7)E8, RELEASE SOFTWARE (fc1)', objectId: '1.3.6.1.4.1.9.1.1208', services: 6, mac: exampleMac(0x01),
    tables: 'cisco', vlans: { 1: 'default', 20: 'Tills', 30: 'Cameras', 1002: 'fddi-default' },
    chassis: [{ maker: 'Cisco', model: 'WS-C2960X-48LPS-L', serial: 'SAMPLE-CORE-01', firmware: '15.2(7)E8' }],
    arp: [['10.20.0.1', exampleMac(0x03)], ['10.20.0.3', exampleMac(0x10)], ['10.20.0.117', exampleMac(0x20)]],
    ports: [
      { index: 1, name: 'Vl1', about: 'Vlan1', type: 53, bridge: null },
      { index: 5001, name: 'Po1', about: 'Port-channel1', type: 161, speed: 2000, bridge: 56, macs: [exampleMac(0x05), '00:50:56:00:53:01'] },
      { index: 10001, name: 'Fa0', about: 'FastEthernet0', up: false, speed: 10, bridge: null },
      ...Array.from({ length: 52 }, (_, k): SimPort => ({
        index: 10101 + k, name: `Gi1/0/${k + 1}`, about: `GigabitEthernet1/0/${k + 1}`, up: false, bridge: k + 1, mac: exampleMac(0x80 + k), ...(k < 48 ? { poe: { on: false, at: [1, k + 1] } } : {}),
        ...({
          4: { up: true, alias: 'Office printer', macs: [exampleMac(0x06)], errors: 3 },
          9: { up: true, lag: 5001, bridge: null }, 10: { up: true, lag: 5001, bridge: null },
          11: { up: true, speed: 100, vlan: 1, macs: [exampleMac(0x07), exampleMac(0x08)], poe: { on: true, class: 2, at: [1, 12] }, cdp: [{ id: 'SEP00005E005307', port: 'Port 1', platform: 'Cisco IP Phone 8841', address: '10.20.0.150', does: 0x90 }] },
          46: { up: true, alias: 'To the bar', tagged: [20, 30], macs: [exampleMac(0x10), exampleMac(0x20), [exampleMac(0x21), 20], [exampleMac(0x22), 30]], lldp: [{ chassis: [4, macBytes(exampleMac(0x10))], port: [5, '0/9'], portAbout: 'Port 9', name: 'Bar switch', about: 'USW-Lite-8-PoE, 7.1.26', does: 0x20, address: '10.20.0.3' }] },
          47: { up: true, alias: 'Firewall', macs: [exampleMac(0x03)] },
          48: { enabled: false },
        } as Record<number, Partial<SimPort>>)[k],
      })),
    ],
    extra: { [`1.3.6.1.4.1.9.9.402.1.2.1.9.1.12`]: { gauge: 6300 } },
  }),
  /** A small PoE switch: an access point on port 2, a till on 3, a camera on 5, and the core switch on 9. */
  bar: (): SimDevice => switchDevice({
    name: 'Bar switch', about: 'USW-Lite-8-PoE, 7.1.26, Linux 4.4.153', objectId: '1.3.6.1.4.1.4413', mac: exampleMac(0x10),
    vlans: { 1: 'Main', 20: 'Tills', 30: 'Cameras' }, chassis: [{ maker: 'Ubiquiti', model: 'USW-Lite-8-PoE', serial: 'SAMPLE-BAR-01', firmware: '7.1.26' }],
    ports: ports(10, (i) => ({ ...(i < 9 ? { poe: { on: false } } : {}), ...({
      1: { alias: 'Spare' },
      2: { up: true, alias: 'Taproom access point', poe: { on: true, class: 4 }, macs: [exampleMac(0x20)], lldp: [{ chassis: [4, macBytes(exampleMac(0x20))], port: [3, macBytes(exampleMac(0x20))], portAbout: 'eth0', name: 'Taproom access point', about: 'U6-Lite, 6.6.77', does: 0x30, address: '10.20.0.117' }] },
      3: { up: true, vlan: 20, macs: [exampleMac(0x21)] },
      5: { up: true, vlan: 30, speed: 100, macs: [exampleMac(0x22)], poe: { on: true, class: 2 } },
      9: { up: true, name: '0/9', alias: 'To the core switch', tagged: [20, 30], macs: [exampleMac(0x01), exampleMac(0x03), [exampleMac(0x05), 30]], lldp: [{ chassis: [4, macBytes(exampleMac(0x01))], port: [5, '0/47'], name: 'Core switch', about: 'USW-48-PoE, 7.1.66', does: 0x28, address: '10.20.0.2' }] },
    } as Record<number, Partial<SimPort>>)[i] })),
    extra: { '1.3.6.1.4.1.4413.1.1.15.1.1.1.2.1.2': { gauge: 8200 }, '1.3.6.1.4.1.4413.1.1.15.1.1.1.2.1.5': { gauge: 3900 } },
  }),
  printer: (): SimDevice => ({
    mib: {
      ...system({ name: 'OFFICE-PRINTER', about: 'Example Laser 4250; firmware 2309081', objectId: '1.3.6.1.4.1.11.2.3.9.1', services: 72 }),
      '1.3.6.1.2.1.2.2.1.3.1': 6, '1.3.6.1.2.1.25.3.2.1.3.1': 'Example LaserJet 4250', '1.3.6.1.2.1.43.5.1.1.17.1': 'SAMPLE-PRN-01',
    },
  }),
  ups: (): SimDevice => ({
    mib: {
      ...system({ name: 'rack-ups', about: 'Example UPS network card', objectId: '1.3.6.1.4.1.318.1.3.27', services: 72 }),
      '1.3.6.1.2.1.33.1.1.1.0': 'Example Power', '1.3.6.1.2.1.33.1.1.2.0': 'Smart 1500', '1.3.6.1.4.1.318.1.1.1.1.2.3.0': 'SAMPLE-UPS-01',
    },
  }),
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: 'string', default: '1161' }, address: { type: 'string', default: '127.0.0.1' }, community: { type: 'string', default: 'public' } } });
  const name = (positionals[0] ?? 'bar') as keyof typeof SCENARIOS;
  if (!SCENARIOS[name]) throw new Error(`Choose one of: ${Object.keys(SCENARIOS).join(', ')}`);
  const sim = await startSnmp(SCENARIOS[name](), { port: Number(values.port), address: values.address, communities: [values.community] });
  console.log(`The pretend ${name} is answering SNMP at ${sim.address}, port ${sim.port}, community ${values.community}. Press Ctrl+C to stop.`);
}
