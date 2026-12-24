// Helpers that build complete new things, so no field is ever missing.
import type { Cable, CableEnd, Device, Photo, PhotoOn, Place, PortGroup, PortKind, PortNote, Rack, Room, Site, SiteLive, Template } from './schema.ts';

const ALPHABET = '23456789abcdefghjkmnpqrstvwxyz'; // no 0/o, 1/i/l/u, so ids are easy to read out loud

/** A short random id such as 'd_7k2m9qxw4tzb'. */
export function newId(prefix: string): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) {
    if (b >= 240) continue; // keep every letter equally likely
    out += ALPHABET[b % 30];
    if (out.length === 14) break;
  }
  return out.length === 14 ? `${prefix}_${out}` : newId(prefix);
}

export const nowIso = (): string => new Date().toISOString();
/** '2026-12-20', by this computer's own clock, because that is how people will look for it. */
export function dayOf(at: number): string {
  const d = new Date(at);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

export const RACK_UNIT = 44.45; // mm
export const RACK_WIDTH = { 19: 482.6, 10: 254 } as const; // mm, across the ears

export function makeSite(p: Partial<Site> & { name: string }): Site {
  const at = p.createdAt ?? nowIso();
  return {
    id: newId('s'), schema: 1, version: 0, code: '', address: '', notes: '', createdAt: at, updatedAt: at,
    rooms: [], racks: [], templates: {}, devices: [], cables: [], photos: [], ...p,
  };
}

export const makeRoom = (name: string, id = newId('r')): Room => ({ id, name });

/** What a new site starts with. Nobody has measured it, so its size is only a guess. */
export const FIRST_RACK = { name: 'Main rack', kind: 'wall', units: 12 } as const;

export function makeRack(p: Partial<Rack> & { name: string }): Rack {
  return { id: newId('k'), roomId: null, kind: 'floor', units: 24, inches: 19, depth: 600, order: 0, notes: '', ...p };
}

export function makeDevice(p: Partial<Device> & { name: string; templateId: string; kind: Device['kind']; place: Place }): Device {
  return {
    id: newId('d'), status: 'to-confirm', flag: '', ip: '', mac: '', hostname: '', serial: '', firmware: '', asset: '',
    link: '', notes: '', watch: false, ports: {}, ...p,
  };
}

export const portEnd = (deviceId: string, portId: string, side: 'front' | 'back' = 'front'): CableEnd => ({ type: 'port', deviceId, portId, side });
export const placeEnd = (text: string): CableEnd => ({ type: 'place', text });
export const internetEnd = (text: string): CableEnd => ({ type: 'internet', text });

/** Its type and colour stay open until somebody says. */
export function makeCable(p: Partial<Cable> & { a: CableEnd; b: CableEnd }): Cable {
  return {
    id: newId('c'), kind: 'unknown', color: null, label: '', meters: null, speed: null, watts: null,
    status: 'to-confirm', flag: '', notes: '', origin: 'person', ...p,
  };
}

export const EMPTY_NOTE: PortNote = { label: '', vlan: '', note: '', off: false };

export function makePhoto(p: Partial<Photo> & { on: PhotoOn; width: number; height: number }): Photo {
  return { id: newId('p'), caption: '', takenAt: nowIso(), by: '', ...p };
}

export function makeGroup(p: Partial<PortGroup> & { id: string; kind: PortKind; count: number }): PortGroup {
  const power = p.kind === 'outlet' || p.kind === 'inlet' || p.kind === 'dc';
  const speed = power || ['console', 'usb', 'rj11', 'coax'].includes(p.kind) ? null : p.kind === 'rj45' ? 1000 : p.kind === 'qsfp' ? 40_000 : 10_000;
  return {
    rows: 1, order: 'down', start: 1, prefix: '', labels: [], block: 0, speed, poe: 'none',
    role: power ? 'power' : 'lan', face: 'front', x: null, y: null, ...p,
  };
}

export function makeTemplate(p: Partial<Template> & { id: string; maker: string; model: string; kind: Template['kind'] }): Template {
  const form = p.form ?? 'rack';
  const units = p.units ?? (form === 'rack' ? 1 : 0);
  return {
    form, units,
    width: form === 'rack' ? RACK_WIDTH[19] : 160,
    height: form === 'rack' ? units * RACK_UNIT - 0.8 : 30,
    depth: form === 'rack' ? 260 : 110,
    finish: 'black', groups: [], drives: null, source: '', custom: false, ...p,
  };
}

export const emptyLive = (siteId: string): SiteLive => ({
  siteId, hosts: [], switches: [], links: [], lastScan: null, hidden: [], dismissed: [],
  watch: { on: false, every: 15, request: null },
});

/** What something found on the network goes by, the same on every scan: '00:00:5e:00:53:1b' becomes '00-00-5e-00-53-1b', and with no hardware address '10.0.0.5' becomes 'ip-10-0-0-5'. */
export const hostKey = (mac: string, ip: string): string => (mac ? mac.replaceAll(':', '-') : `ip-${ip.replace(/[^0-9a-zA-Z]+/g, '-')}`);

/** '00-00-5E-00-53-1B', '0000.5e00.531b' or '0:0:5e:…' to '00:00:5e:00:53:1b'. Returns '' when it is not a hardware address. */
export function tidyMac(input: string): string {
  const s = input.trim().toLowerCase();
  const parts = s.split(/[:-]/);
  if (parts.length === 6 && parts.every((x) => /^[0-9a-f]{1,2}$/.test(x))) return parts.map((x) => x.padStart(2, '0')).join(':');
  const bare = s.replace(/[.\s:-]/g, '');
  return /^[0-9a-f]{12}$/.test(bare) ? (bare.match(/../g) as string[]).join(':') : '';
}
