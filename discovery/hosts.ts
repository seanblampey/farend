// Names each host the same way on every scan, so a device keeps its history.
import type { Host } from '../shared/schema.ts';

/** '0c:8d:db:10:0f:1b' becomes '0c-8d-db-10-0f-1b'; with no hardware address, '10.0.0.5' becomes 'ip-10-0-0-5'. */
export const hostKey = (mac: string, ip: string): string => (mac ? mac.replaceAll(':', '-') : `ip-${ip.replace(/[^0-9a-zA-Z]+/g, '-')}`);

export function makeHost(p: Partial<Host> & { mac: string; ips: string[] }, at: string): Host {
  return {
    key: hostKey(p.mac, p.ips[0] ?? ''), name: '', names: [], maker: '', model: '', system: '', kind: 'other', confidence: 0, because: [],
    services: [], link: '', online: true, rtt: null, privateMac: false, wifiVia: '', firstSeen: at, lastSeen: at, ...p,
  };
}
