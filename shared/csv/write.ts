// Writing the record out as a spreadsheet, and the few rules that reading one back shares with it.
import { portsOf } from '../faceplate.ts';
import { lookup, templateOf, whereIs } from '../lookup.ts';
import type { CableEnd, DeviceKind, Site, Template } from '../schema.ts';
import { CABLE_KINDS, DEVICE_KINDS, jacketName, STATUS_WORDS } from '../words.ts';

/** Cells a spreadsheet could run as a formula. An apostrophe in front makes them plain text, and comes off again on the way in. */
const RISKY = /^'*[=+\-@\t\r\n＝＋－＠]/;
const guard = (s: string): string => (RISKY.test(s) ? `'${s}` : s);
export const unguard = (s: string): string => (s.startsWith("'") && RISKY.test(s) ? s.slice(1) : s);

function write(rows: string[][]): string {
  const cell = (raw: string): string => {
    const s = guard(raw);
    return /[",;\t\r\n]|^\s|\s$/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return `\uFEFF${rows.map((r) => `${r.map(cell).join(',')}\r\n`).join('')}`;
}

const speedCell = (mbps: number | null): string => (mbps == null ? '' : mbps < 1000 ? `${mbps} Mb` : `${mbps / 1000} Gb`);
/** The same name, port or place however it is typed: 'SW-01' is 'sw1' and 'SFP+ 1' is 'sfp1'. Numbers stay apart, so 1/1 is not 11. */
export const key = (s: string): string => s.normalize('NFKD').toLowerCase().replace(/[\p{M}'’‘`]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  .replace(/(?<=\D) | (?=\D)/g, '').replace(/(?<!\d)0+(?=\d)/g, '');

/** What to call a port in a sheet: its printed label, or its id when two ports share a label. */
function portCell(t: Template, portId: string): string {
  const label = portsOf(t).get(portId)?.label ?? portId;
  return [...portsOf(t).values()].filter((p) => key(p.label) === key(label)).length > 1 ? portId : label;
}

/** The end whose VLAN a sheet talks about: the switch or router if there is one. */
export function vlanEnd<T extends { kind: DeviceKind | null }>(a: T, b: T): T {
  const minds = (e: T): boolean => e.kind === 'switch' || e.kind === 'firewall' || e.kind === 'router';
  return minds(a) || !minds(b) ? a : b;
}

/** One row for each cable, in a form planCsv() reads back without losing anything. */
export function cablesToCsv(site: Site): string {
  const l = lookup(site);
  const end = (e: CableEnd) => {
    if (e.type !== 'port') return { device: e.type === 'internet' ? 'Internet' : '', port: '', place: e.text, vlan: '', kind: null };
    const d = l.device.get(e.deviceId);
    if (!d) return { device: 'Unknown device', port: e.portId, place: '', vlan: '', kind: null };
    return { device: d.name, port: `${portCell(templateOf(site, d), e.portId)}${e.side === 'back' ? ' back' : ''}`, place: whereIs(site, d, true), vlan: d.ports[e.portId]?.vlan ?? '', kind: d.kind };
  };
  const heads = ['From device', 'From port', 'To device', 'To port', 'Label', 'Type', 'Colour', 'Length (m)', 'Speed', 'Power (W)', 'VLAN', 'Status', 'Flagged because', 'Notes', 'From place', 'To place'];
  return write([heads, ...site.cables.map((c) => {
    const [a, b] = [end(c.a), end(c.b)];
    return [a.device, a.port, b.device, b.port, c.label, CABLE_KINDS[c.kind], jacketName(c.color), `${c.meters ?? ''}`, speedCell(c.speed), `${c.watts ?? ''}`, vlanEnd(a, b).vlan, STATUS_WORDS[c.status], c.flag, c.notes, a.place, b.place];
  })]);
}

/** One row for each device. */
export function devicesToCsv(site: Site): string {
  const heads = ['Name', 'Kind', 'Maker', 'Model', 'Place', 'Status', 'Flagged because', 'IP', 'Hardware address (MAC)', 'Hostname', 'Serial number', 'Asset tag', 'Firmware', 'Web page', 'Notes'];
  return write([heads, ...site.devices.map((d) => {
    const t = templateOf(site, d);
    return [d.name, DEVICE_KINDS[d.kind].one, t.maker, t.model, whereIs(site, d, true), STATUS_WORDS[d.status], d.flag, d.ip, d.mac, d.hostname, d.serial, d.asset, d.firmware, d.link, d.notes];
  })]);
}
