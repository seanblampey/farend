// Writing the record out as a spreadsheet.
import { portsOf } from '../faceplate.ts';
import { isPanel, lookup, templateOf, whereIs } from '../lookup.ts';
import type { CableEnd, Device, Site } from '../schema.ts';
import { CABLE_KINDS, DEVICE_KINDS, STATUS_WORDS, isUsualJacket, jacketName } from '../words.ts';
import { CABLE_HEADS, DEVICE_HEADS } from './ours.ts';
import { isSeveral } from './ports.ts';
import { guard, key, PANEL_SIDE, remembering, vlanEnd } from './rules.ts';

function write(rows: string[][]): string {
  const cell = (raw: string): string => {
    const s = guard(raw);
    return /[",;\t\r\n]|^\s|\s$/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return `\uFEFF${rows.map((r) => `${r.map(cell).join(',')}\r\n`).join('')}`;
}

const speedCell = (mbps: number | null): string => (mbps == null ? '' : mbps < 1000 ? `${mbps} Mb` : `${mbps / 1000} Gb`);

/** What to call each port of a device in a sheet: what somebody wrote on it, or else its printed label. Its id when either could mean another port as well. */
function portCells(site: Site, d: Device): (portId: string) => string {
  const ports = portsOf(templateOf(site, d));
  const written = (portId: string): string => d.ports[portId]?.label ?? '';
  /** By key(): which ports go by a name. */
  const known = new Map<string, Set<string>>();
  for (const p of ports.values()) for (const name of [p.label, written(p.id)]) known.set(key(name), (known.get(key(name)) ?? new Set()).add(p.id));
  const isPlain = (name: string): boolean => {
    if (!key(name) || isSeveral(name, true) || (isPanel(d) && PANEL_SIDE.test(name))) return false;
    const all = new Set(known.get(key(name)));
    if (ports.has(name.toLowerCase())) all.add(name.toLowerCase());
    return all.size === 1;
  };
  return (portId) => [written(portId), ports.get(portId)?.label ?? portId].find(isPlain) ?? portId;
}

/** One row for each cable, in a form planCsv() reads back without losing anything. */
export const cablesToCsv = (site: Site): string => remembering(() => cables(site));
function cables(site: Site): string {
  const l = lookup(site);
  const cells = new Map<string, ReturnType<typeof portCells>>();
  const end = (e: CableEnd) => {
    if (e.type !== 'port') return { device: e.type === 'internet' ? 'Internet' : '', port: '', place: e.text, vlan: '', kind: null };
    const d = l.device.get(e.deviceId);
    if (!d) return { device: 'Unknown device', port: e.portId, place: '', vlan: '', kind: null };
    const portCell = cells.get(d.id) ?? portCells(site, d);
    cells.set(d.id, portCell);
    return { device: d.name, port: `${portCell(e.portId)}${e.side === 'back' ? ' back' : ''}`, place: whereIs(site, d, true), vlan: d.ports[e.portId]?.vlan ?? '', kind: d.kind };
  };
  return write([[...CABLE_HEADS], ...site.cables.map((c) => {
    const [a, b] = [end(c.a), end(c.b)];
    return [a.device, a.port, b.device, b.port, c.label, c.kind === 'unknown' ? '' : CABLE_KINDS[c.kind], isUsualJacket(c.color) ? jacketName(c.color) : c.color ?? '', `${c.meters ?? ''}`, speedCell(c.speed), `${c.watts ?? ''}`, vlanEnd(a, b).vlan, STATUS_WORDS[c.status], c.flag, c.notes, a.place, b.place];
  })]);
}

/** One row for each device. */
export function devicesToCsv(site: Site): string {
  return write([[...DEVICE_HEADS], ...site.devices.map((d) => {
    const t = templateOf(site, d);
    return [d.name, DEVICE_KINDS[d.kind].one, t.maker, t.model, whereIs(site, d, true), STATUS_WORDS[d.status], d.flag, d.ip, d.mac, d.hostname, d.serial, d.asset, d.firmware, d.link, d.notes];
  })]);
}
