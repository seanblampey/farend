// Building blocks for tests: hosts, switch ports and live pictures with only the interesting parts spelled out.
import { emptyLive, internetEnd, makeCable, makeDevice, makeSite, placeEnd, portEnd } from '../make.ts';
import { applyOps } from '../ops.ts';
import { Ops, type Cable, type CableEnd, type Device, type Host, type SeenLink, type Site, type SiteLive, type SwitchPort, type SwitchView } from '../schema.ts';
import { GENERIC } from '../library/generic.ts';
import type { Suggestion } from './types.ts';

export const AT = '2026-12-23T04:00:00.000Z';
export const mac = (n: number): string => `00:00:5e:00:53:${n.toString(16).padStart(2, '0')}`;
export const keyOf = (m: string): string => m.replaceAll(':', '-');

export function host(p: Partial<Host>): Host {
  const ip = p.ips?.[0] ?? '';
  return {
    key: p.mac ? keyOf(p.mac) : `ip-${ip.replace(/[^0-9a-z]+/gi, '-')}`, mac: '', ips: [], name: '', names: [], maker: '', model: '', system: '',
    kind: 'other', confidence: 0.6, because: [], services: [], link: '', online: true, rtt: 1, privateMac: false, wifiVia: '', firstSeen: AT, lastSeen: AT, ...p,
  };
}

export function port(index: number, p: Partial<SwitchPort> = {}): SwitchPort {
  return {
    index, name: `Port ${index}`, alias: '', number: index, kind: 'rj45', up: false, enabled: true, speed: p.up ? 1000 : null, maxSpeed: 1000,
    watts: null, poe: 'none', vlan: '1', macs: [], neighbour: null, errors: 0, ...p,
  };
}

export const view = (hostKey: string, ports: SwitchPort[], p: Partial<SwitchView> = {}): SwitchView =>
  ({ hostKey, name: '', maker: '', model: '', serial: '', firmware: '', source: 'snmp', ports, ...p });

export const seenLink = (switchKey: string, portIndex: number, hostKey: string, p: Partial<SeenLink> = {}): SeenLink =>
  ({ switchKey, portIndex, hostKey, farPort: '', confidence: 'likely', because: `The switch hears only this device on port ${portIndex}`, ...p });

export const live = (p: Partial<SiteLive>): SiteLive => ({ ...emptyLive('test'), ...p });

/** A host for every recorded device with an address, all answering. */
export const hostsFor = (site: Site): Host[] => site.devices.filter((d) => d.mac || d.ip).map((d) => host({ mac: d.mac, ips: d.ip ? [d.ip] : [], name: d.hostname, kind: d.kind }));
/** The end of a scan of the sample network. */
export const scanned = (targets = ['10.20.0.0/24', '192.168.8.1']): SiteLive['lastScan'] =>
  ({ id: 'scan', startedAt: AT, finishedAt: AT, vantage: { machine: 'helper', networks: [], targets }, stages: [], advice: [] });

/** A device out in the building, drawn with the everyday equipment of its kind. */
export function device(id: string, kind: Device['kind'], p: Partial<Device> = {}): Device {
  const template = GENERIC.find((t) => t.kind === kind) ?? GENERIC.find((t) => t.id === 'gen-other')!;
  return makeDevice({ id, name: id, kind, templateId: template.id, place: { type: 'room', roomId: null, spot: '' }, status: 'confirmed', ...p });
}

export function siteOf(devices: Device[], p: Partial<Site> = {}): Site {
  return makeSite({ id: 'test', name: 'Test', templates: Object.fromEntries(GENERIC.map((t) => [t.id, t])), devices, ...p });
}

/** 'sw/lan-1', 'panel/p-4/back', 'Internet: fibre' or any other words. */
export function end(text: string): CableEnd {
  const [deviceId, portId, side] = text.split('/');
  if (!portId) return text.startsWith('Internet') ? internetEnd(text) : placeEnd(text);
  return portEnd(deviceId, portId, side === 'back' ? 'back' : 'front');
}
export const cord = (a: string, b: string, p: Partial<Cable> = {}): Cable => makeCable({ id: `${a}--${b}`.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 80), a: end(a), b: end(b), status: 'confirmed', ...p });

/** A 48-port switch that is recorded, on the network and willing to talk. */
export const CORE = device('sw', 'switch', { name: 'Core switch', templateId: 'gen-switch-48-poe', mac: mac(200), ip: '10.20.0.2' });
export const CORE_HOST = host({ mac: mac(200), ips: ['10.20.0.2'], name: 'sbc-core', kind: 'switch' });

/** The record after saying yes to each of these. Throws when one of them could not really be done, by itself or along with the rest. */
export function sayYes(site: Site, list: Suggestion[]): Site {
  for (const s of list) if (s.ops.length) applyOps(site, Ops.parse(s.ops));
  const all = list.flatMap((s) => s.ops);
  return all.length ? applyOps(site, Ops.parse(all)).site : site;
}
