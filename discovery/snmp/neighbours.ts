// What the far end of each cable says about itself. Managed switches, access points and desk phones announce their name
// and port every half minute (LLDP, or Cisco's older CDP), and a switch remembers the last announcement it heard.
import { isIP } from 'node:net';
import type { DeviceKind, Neighbour, SwitchPort } from '../../shared/schema.ts';
import { readPortName } from '../../shared/live/port-names.ts';
import type { Interface } from './interfaces.ts';
import { CDP_FAR, LLDP_FAR, LLDP_FAR_ADDRESS, LLDP_LOCAL } from './oids.ts';
import type { Device, Value } from './session.ts';
import { asMac, asNumber, asText, ipOfBytes } from './values.ts';
import { type Column, walk, walkAll } from './walk.ts';

export type Heard = { index: number; neighbour: Neighbour; kind: DeviceKind | null };

/** Which interface a local LLDP port number means. Makers disagree, so go by what the port calls itself before trusting the number. */
async function lldpPorts(device: Device, all: Interface[], bridgeToInterface: (port: number) => number | null, sockets: ReadonlySet<number>): Promise<(port: number) => number | null> {
  const c = await walkAll(device, { idType: LLDP_LOCAL.idType, id: LLDP_LOCAL.id, about: LLDP_LOCAL.about }, 4096);
  const only = (list: Interface[]): number | null => (list.length === 1 ? list[0].index : null);
  const same = (text: string) => (i: Interface): boolean => text !== '' && [i.name, i.about].some((n) => n.toLowerCase() === text.toLowerCase());
  const found = new Map<number, number>();
  for (const [row, id] of c.id) {
    const [type, text, about] = [asNumber(c.idType.get(row)), asText(id), asText(c.about.get(row))];
    const index = only(all.filter(same(text))) ?? only(all.filter(same(about)))
      ?? (type === 3 ? only(all.filter((i) => i.mac !== '' && i.mac === asMac(id))) : null)
      ?? (type === 1 ? only(all.filter((i) => i.alias !== '' && i.alias === text)) : null)
      ?? (/^\d+$/.test(text) && sockets.has(Number(text)) ? Number(text) : null);
    if (index !== null) found.set(Number(row), index);
  }
  return (port) => found.get(port) ?? (sockets.has(port) ? port : bridgeToInterface(port));
}

/** Bits count from the left: other, repeater, bridge, access point, router, phone, cable modem, ordinary device. */
function lldpKind(value: Value | undefined): DeviceKind | null {
  const bits = Buffer.isBuffer(value) ? value[0] ?? 0 : 0;
  if (bits & 0x04) return 'phone';
  if (bits & 0x10) return bits & 0x08 ? 'router' : 'access-point';
  if (bits & 0x20) return 'switch'; // a switch that also routes says both
  return bits & 0x08 ? 'router' : null;
}

/** An identity is only text when its type says so. A type we don't know, or one that lies, may still hold a hardware address. */
const macIn = (type: number | null, macType: number, value: Value | undefined): string =>
  (type === macType || (Buffer.isBuffer(value) && value.length === 17) ? asMac(value) : '');
/** The first byte says what kind of address follows: 1 for IPv4, 2 for IPv6. */
const ipIn = (value: Value | undefined): string => (Buffer.isBuffer(value) && value.length > 1 ? ipOfBytes(value.subarray(1)) : '');

function manageAddresses(rows: Column): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of rows.keys()) {
    const parts = row.split('.').map(Number);
    const [at, type, ...rest] = [parts.slice(0, 3).join('.'), parts[3], ...parts.slice(4)];
    const size = type === 1 ? 4 : type === 2 ? 16 : 0;
    const ip = size && rest.length >= size ? ipOfBytes(Uint8Array.from(rest.slice(-size))) : ''; // some leave out the length before it
    if (ip && (!out.has(at) || (type === 1 && out.get(at)!.includes(':')))) out.set(at, ip);
  }
  return out;
}

export async function readNeighbours(device: Device, all: Interface[], sockets: ReadonlySet<number>, bridgeToInterface: (port: number) => number | null, isCisco: boolean): Promise<Heard[]> {
  const out: Heard[] = [];
  const far = await walkAll(device, LLDP_FAR, 4096);
  if (far.chassis.size) {
    const toInterface = await lldpPorts(device, all, bridgeToInterface, sockets);
    const addresses = manageAddresses(await walk(device, LLDP_FAR_ADDRESS, 4096));
    for (const [row, chassis] of far.chassis) {
      const index = toInterface(Number(row.split('.')[1]));
      if (index === null) continue;
      const [chassisType, portType, port] = [asNumber(far.chassisType.get(row)), asNumber(far.portType.get(row)), far.port.get(row)];
      const mac = macIn(chassisType, 4, chassis) || macIn(portType, 3, port);
      const portAbout = asText(far.portAbout.get(row), 120);
      const id = portType === 3 || portType === 4 || macIn(portType, 3, port) ? '' : asText(port, 120);
      // Juniper calls a port by its row in a table, and puts what is printed on the front in the description.
      const isRow = /^\d+$/.test(id) && portAbout.includes('/') && readPortName(portAbout) !== null;
      out.push({
        index, kind: lldpKind(far.does.get(row)),
        neighbour: {
          source: 'lldp', mac, ip: addresses.get(row) ?? (chassisType === 5 ? ipIn(chassis) : ''),
          name: asText(far.name.get(row)) || (chassisType === 7 || chassisType === 6 ? asText(chassis) : ''),
          port: isRow ? portAbout : id || portAbout, about: asText(far.about.get(row), 400),
        },
      });
    }
  }
  return isCisco ? [...out, ...await readCdp(device)] : out;
}

async function readCdp(device: Device): Promise<Heard[]> {
  const far = await walkAll(device, CDP_FAR, 4096);
  return [...far.id].map(([row, id]) => {
    const address = far.address.get(row);
    const name = asText(id);
    const bits = far.does.get(row);
    const does = Buffer.isBuffer(bits) ? bits[bits.length - 1] ?? 0 : 0;
    return {
      index: Number(row.split('.')[0]),
      // 0x80 phone, 0x08 switch, 0x01 router, 0x02 bridge: access points say bridge.
      kind: does & 0x80 ? 'phone' : does & 0x08 ? 'switch' : does & 0x01 ? 'router' : does & 0x02 ? 'access-point' : null,
      neighbour: {
        source: 'cdp',
        // Phones put their hardware address in the name: SEP00005e005317. Some switches add a serial: 'core(FDO1234X0AB)'.
        name: name.replace(/\([A-Z0-9]{8,}\)$/, ''), mac: asMac(Buffer.from(/^SEP([0-9a-f]{12})$/i.exec(name)?.[1] ?? '', 'hex')) || asMac(Buffer.isBuffer(id) && id.length === 6 ? id : name),
        port: asText(far.port.get(row), 120), ip: Buffer.isBuffer(address) ? ipOfBytes(address) : '',
        about: tidyJoin(asText(far.platform.get(row)), asText(far.version.get(row), 300)),
      },
    };
  });
}

const tidyJoin = (a: string, b: string): string => [a, b].filter(Boolean).join(', ').slice(0, 400);

/**
 * The one device at the far end of a port, when the announcements agree there is only one. Announcements are meant to stop
 * at the first switch. Hearing several devices on one port means something cheap in between is passing them along, so none
 * of them is on the end of this cable. A desk phone with a computer plugged in behind it is the exception.
 */
export function onlyNeighbour(heard: Heard[]): Heard | null {
  const groups: Heard[][] = [];
  for (const h of heard) {
    const mine = groups.find((g) => g.some((x) => sameDevice(x.neighbour, h.neighbour)));
    if (mine) mine.push(h); else groups.push([h]);
  }
  const devices = groups.map(combine);
  if (devices.length <= 1) return devices[0] ?? null;
  const phones = devices.filter((d) => d.kind === 'phone');
  return devices.length === 2 && phones.length === 1 ? phones[0] : null;
}

/**
 * Many devices announce themselves with one hardware address and talk with the next one along. When nothing else says who
 * it is, and exactly one address on the port is that close, that is the one everybody else knows it by.
 */
export function usualMac({ mac, ip }: Pick<Neighbour, 'mac' | 'ip'>, macs: string[]): string {
  if (!mac || ip || macs.includes(mac)) return mac;
  const number = (x: string): number => Number.parseInt(x.replaceAll(':', ''), 16);
  const near = macs.filter((x) => Math.abs(number(x) - number(mac)) <= 64); // a big switch has one for every port
  return near.length === 1 ? near[0] : mac;
}

/** 'Core-SW1.example.net' and 'core-sw1' are the same device. */
export const shortName = (name: string): string => { const n = name.trim().toLowerCase(); return isIP(n) ? n : n.split('.')[0]; };
function sameDevice(a: Neighbour, b: Neighbour): boolean {
  if (a.mac && b.mac) return a.mac === b.mac;
  if (a.ip && b.ip) return a.ip === b.ip;
  if (a.name && b.name) return shortName(a.name) === shortName(b.name);
  return a.source !== b.source; // LLDP gave one half of the story and CDP the other
}

/** Finds a port by what others call it. The same one can be 'Gi1/0/47', 'GigabitEthernet1/0/47', '0/47' or 'Port 47'. */
export function portCalled(ports: SwitchPort[], name: string): SwitchPort | undefined {
  if (!name) return undefined;
  const only = (test: (p: SwitchPort) => boolean): SwitchPort | undefined => { const list = ports.filter(test); return list.length === 1 ? list[0] : undefined; };
  type Parts = { n: number; unit: number; type: string; path: string };
  const take = (text: string): Parts | null => {
    const read = readPortName(text);
    if (!read) return null;
    const [, type, path] = /^(.*?)((?:\d+\/?)*)$/.exec(read.series)!;
    return { n: read.n, unit: read.unit, type: type === 'port' ? '' : type.replace(/\d/g, ''), path };
  };
  const said = take(name);
  const like = (agree: (mine: Parts, said: Parts) => boolean) => (p: SwitchPort): boolean => {
    const mine = take(p.name);
    return !!mine && !!said && mine.n === said.n && (!mine.type || !said.type || mine.type[0] === said.type[0]) && agree(mine, said);
  };
  return only((p) => [p.name, p.alias].some((x) => x.toLowerCase() === name.trim().toLowerCase()))
    ?? only(like((x, y) => x.path === y.path)) ?? only(like((x, y) => !x.unit || !y.unit));
}

/** The same device heard two ways: LLDP first, with the gaps filled from the other. */
function combine(heard: Heard[]): Heard {
  const [first, ...rest] = [...heard].sort((a, b) => Number(b.neighbour.source === 'lldp') - Number(a.neighbour.source === 'lldp'));
  const out = { ...first, neighbour: { ...first.neighbour } };
  for (const { neighbour: n, kind } of rest) {
    out.kind ??= kind;
    for (const key of ['name', 'port', 'mac', 'ip', 'about'] as const) out.neighbour[key] ||= n[key];
  }
  return out;
}
