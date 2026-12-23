// How the lists say where a cable ends: 'Core switch port 17', 'Battery backup outlet 1', or just 'Till 1' for something with a single port.
import { describeEnd, lookup, portName, portsOf, templateOf } from '../../../shared/lookup.ts';
import type { CableEnd, Site } from '../../../shared/schema.ts';

export function endWords(site: Site, e: CableEnd): string {
  const d = e.type === 'port' ? lookup(site).device.get(e.deviceId) : undefined;
  if (e.type !== 'port' || !d) return describeEnd(site, e);
  const ports = portsOf(templateOf(site, d));
  const kind = ports.get(e.portId)?.kind;
  if (ports.size === 1 || (kind === 'inlet' && [...ports.values()].filter((p) => p.kind === 'inlet').length === 1)) return d.name;
  return kind === 'outlet' ? `${d.name} outlet ${portName(site, d.id, e.portId)}` : describeEnd(site, e);
}

/** 'Packaging switch' and 'port 17', so that when there isn't room the name can give way and the port stays. null when it doesn't end in a port. */
export function splitPort(words: string): { name: string; port: string } | null {
  const [, name, port] = /^(.+) ((?:port|outlet) .{1,16})$/.exec(words) ?? [];
  return port ? { name, port } : null;
}
