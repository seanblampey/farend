// Names each host the same way on every scan, so a device keeps its history.
import { hostKey } from '../shared/make.ts';
import type { Host } from '../shared/schema.ts';

export { hostKey };

export function makeHost(p: Partial<Host> & { mac: string; ips: string[] }, at: string): Host {
  return {
    key: hostKey(p.mac, p.ips[0] ?? ''), name: '', names: [], maker: '', model: '', system: '', kind: 'other', confidence: 0, because: [],
    services: [], link: '', online: true, rtt: null, privateMac: false, wifiVia: '', firstSeen: at, lastSeen: at, ...p,
  };
}
