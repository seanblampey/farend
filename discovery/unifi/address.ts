// Reads what people type for their UniFi console: '192.168.1.1', 'https://unifi.local', '10.0.0.5:8443', or a whole page address.
import { isIP } from 'node:net';
import { mayAsk, TOO_FAR } from '../snmp/allowed.ts';

export type Place = {
  host: string;
  /** Null when nobody said, so the usual ones are tried. */
  port: number | null;
};

const INFORM_PORT = 8080; // where devices report in. People often have this one written down, but questions aren't answered there.

export function readPlace(typed: string): Place | { message: string } {
  const text = typed.trim();
  const url = URL.parse(/^https?:\/\//i.test(text) ? text : `https://${isIP(text) === 6 ? `[${text}]` : text}`);
  const host = url?.hostname.replace(/^\[|\]$/g, '') ?? '';
  if (!url || !/^[a-z0-9.:_-]+$/i.test(host) || /\s/.test(text)) return { message: 'Type the address of the UniFi console, such as 192.168.1.1.' };
  if (/(^|\.)ui\.com$/i.test(host)) return { message: 'That is Ubiquiti’s cloud site. Use the console’s own address on your network, such as 192.168.1.1.' };
  if (isIP(host) && !mayAsk(host)) return { message: TOO_FAR };
  const port = Number(url.port) || null;
  return { host, port: port === INFORM_PORT ? null : port };
}
