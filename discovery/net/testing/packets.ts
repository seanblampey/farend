// Builds the packets real devices send, for tests and for the pretend devices in test/sim.
import { type Answer, encode } from 'dns-packet';

const bytes = (mac: string): Buffer => Buffer.from(mac.replaceAll(':', ''), 'hex');
const u16 = (n: number): Buffer => Buffer.from([n >> 8, n & 255]);

/* ---------------------------------------------------------------- mDNS */

export type Announcement = { type: string; label: string; host: string; ip: string; port: number; text?: string[] };

export const mdnsReply = (...answers: Answer[]): Buffer => encode({ type: 'response', id: 0, flags: 0x0400, answers });
export const pointer = (name: string, data: string): Answer => ({ type: 'PTR', name, data, ttl: 10 });
export const address = (name: string, data: string): Answer => ({ type: 'A', name, data, ttl: 10 });
/** Everything about one announcement, the way a well-behaved device sends it. */
export function announced({ type, label, host, ip, port, text = [] }: Announcement): Answer[] {
  const name = `${label}.${type}.local`;
  return [
    pointer(`${type}.local`, name), { type: 'SRV', name, data: { target: host, port, priority: 0, weight: 0 }, ttl: 10 },
    { type: 'TXT', name, data: text.length ? text : [''], ttl: 10 }, address(host, ip),
  ];
}

/* ---------------------------------------------------------------- NetBIOS */

export function netbiosReply(names: [name: string, use: number, group?: boolean][], mac = '00:00:00:00:00:00'): Buffer {
  const list = names.map(([name, use, group]) => Buffer.concat([Buffer.from(name.padEnd(15).slice(0, 15), 'latin1'), Buffer.from([use, group ? 0x84 : 0x04, 0])]));
  const data = Buffer.concat([Buffer.from([list.length]), ...list, bytes(mac), Buffer.alloc(40)]);
  return Buffer.concat([
    Buffer.from([0x46, 0x61, 0x84, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0x20]), Buffer.from(`CK${'A'.repeat(30)}`), Buffer.from([0, 0, 0x21, 0, 1, 0, 0, 0, 0]), u16(data.length), data,
  ]);
}

/* ---------------------------------------------------------------- Ubiquiti and MikroTik */

export type Fact = [number: number, value: string | Buffer];
const value = (v: string | Buffer): Buffer => (typeof v === 'string' ? Buffer.from(v) : v);

export function ubiquitiReply(version: 1 | 2, list: Fact[]): Buffer {
  const body = Buffer.concat(list.map(([n, v]) => Buffer.concat([Buffer.from([n]), u16(value(v).length), value(v)])));
  return Buffer.concat([Buffer.from([version, version === 1 ? 0 : 6]), u16(body.length), body]);
}
export const ubiquitiAddress = (mac: string, ip: string): Buffer => Buffer.concat([bytes(mac), Buffer.from(ip.split('.').map(Number))]);

export const mikrotikReply = (mac: string, list: Fact[]): Buffer =>
  Buffer.concat([Buffer.from([0, 0, 0, 7]), ...([[1, bytes(mac)], ...list] as Fact[]).map(([n, v]) => Buffer.concat([u16(n), u16(value(v).length), value(v)]))]);

/* ---------------------------------------------------------------- UPnP and WS-Discovery */

export const upnpReply = (location: string, server = 'Linux/4.4 UPnP/1.0 Example/1.0', target = 'upnp:rootdevice'): Buffer =>
  Buffer.from(['HTTP/1.1 200 OK', 'CACHE-CONTROL: max-age=1800', 'EXT:', `LOCATION: ${location}`, `SERVER: ${server}`, `ST: ${target}`, `USN: uuid:00005e00-5300-0000-0000-000000000000::${target}`, '', ''].join('\r\n'));

export type Description = { friendlyName: string; manufacturer: string; modelName: string; deviceType?: string; modelNumber?: string; presentationURL?: string; roomName?: string; services?: string[] };
export function upnpDescription({ deviceType = 'Basic', services = [], ...d }: Description): string {
  const fields = Object.entries(d).map(([k, v]) => `<${k}>${v.replaceAll('&', '&amp;')}</${k}>`).join('');
  const list = services.map((s) => `<service><serviceType>urn:schemas-upnp-org:service:${s}:1</serviceType></service>`).join('');
  return `<?xml version="1.0"?>\n<root xmlns="urn:schemas-upnp-org:device-1-0"><specVersion><major>1</major><minor>0</minor></specVersion><device><deviceType>urn:schemas-upnp-org:device:${deviceType}:1</deviceType>${fields}<serviceList>${list}</serviceList></device></root>`;
}

export const wsdReply = (types: string, address = '', scopes = '', id = 'urn:uuid:00005e00-5300-1000-8000-000000000001'): Buffer =>
  Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://www.w3.org/2003/05/soap-envelope" xmlns:wsa="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery"><SOAP-ENV:Header><wsa:RelatesTo>urn:uuid:00005e00-5300-1000-8000-0000000000ff</wsa:RelatesTo><wsa:To>http://schemas.xmlsoap.org/ws/2004/08/addressing/role/anonymous</wsa:To></SOAP-ENV:Header><SOAP-ENV:Body><d:ProbeMatches><d:ProbeMatch><wsa:EndpointReference><wsa:Address>${id}</wsa:Address></wsa:EndpointReference><d:Types>${types}</d:Types><d:Scopes>${scopes}</d:Scopes><d:XAddrs>${address}</d:XAddrs><d:MetadataVersion>1</d:MetadataVersion></d:ProbeMatch></d:ProbeMatches></SOAP-ENV:Body></SOAP-ENV:Envelope>`);

export const wsdDescription = (d: { computer?: string; name?: string; maker?: string; model?: string }): string =>
  `<?xml version="1.0"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:wsdp="http://schemas.xmlsoap.org/ws/2006/02/devprof" xmlns:pub="http://schemas.microsoft.com/windows/pub/2005/07"><soap:Body><wsdp:ThisDevice><wsdp:FriendlyName>${d.name ?? ''}</wsdp:FriendlyName></wsdp:ThisDevice><wsdp:ThisModel><wsdp:Manufacturer>${d.maker ?? ''}</wsdp:Manufacturer><wsdp:ModelName>${d.model ?? ''}</wsdp:ModelName></wsdp:ThisModel><wsdp:Host>${d.computer ? `<pub:Computer>${d.computer}/Workgroup:WORKGROUP</pub:Computer>` : ''}</wsdp:Host></soap:Body></soap:Envelope>`;
