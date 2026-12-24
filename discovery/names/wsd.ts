// WS-Discovery: how Windows computers, printers and most cameras (ONVIF) say hello.
import { randomUUID } from 'node:crypto';
import type { Door } from '../net/http.ts';
import { isFactoryName } from './choose.ts';
import { type Clue, clue } from './clues.ts';
import { decode } from './text.ts';
import { pageOn } from './upnp.ts';
import { type Leaf, first, leaves } from './xml.ts';

const SOAP = 'http://www.w3.org/2003/05/soap-envelope';
const ADDRESSING = 'http://schemas.xmlsoap.org/ws/2004/08/addressing';
const DISCOVERY = 'http://schemas.xmlsoap.org/ws/2005/04/discovery';
const CAMERAS = '<d:Types xmlns:n="http://www.onvif.org/ver10/network/wsdl">n:NetworkVideoTransmitter</d:Types>';

const envelope = (to: string, action: string, extra: string, body: string): string => `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="${SOAP}" xmlns:a="${ADDRESSING}" xmlns:d="${DISCOVERY}"><s:Header>`
  + `<a:To>${to}</a:To><a:Action>${action}</a:Action><a:MessageID>urn:uuid:${randomUUID()}</a:MessageID>${extra}</s:Header><s:Body>${body}</s:Body></s:Envelope>`;

/** One question for anything, one for cameras, because many cameras only answer to their own kind. */
export const wsdQuestions = (): Buffer[] => ['', CAMERAS].map((types) =>
  Buffer.from(envelope('urn:schemas-xmlsoap-org:ws:2005:04:discovery', `${DISCOVERY}/Probe`, '', `<d:Probe>${types}</d:Probe>`)));

/** Asks a device for its own description, the way Windows Explorer does. */
export const wsdDetailsRequest = (id: string): string => envelope(id, 'http://schemas.xmlsoap.org/ws/2004/09/transfer/Get',
  `<a:ReplyTo><a:Address>${ADDRESSING}/role/anonymous</a:Address></a:ReplyTo><a:From><a:Address>urn:uuid:${randomUUID()}</a:Address></a:From>`, '');

export type WsdAnswer = { clue: Clue; /** Where to ask for its name, when it has one to give. */ details: { page: Door & { path: string }; id: string } | null };

/** A tag that holds several things with spaces between them. A camera has a lot to say in one, so it gets more room than a name. */
const listIn = (all: Leaf[], tag: string): string[] => first(all, tag, 4000).split(/\s+/).filter(Boolean).slice(0, 40);
const words = (text: string): string => { try { return decodeURIComponent(text.replaceAll('+', ' ')); } catch { return text; } };

export function readWsd(ip: string, buf: Buffer): WsdAnswer | null {
  const all = leaves(decode(buf.subarray(0, 16_384)));
  if (!all.some((l) => l.inside.some((t) => /^(ProbeMatch|Hello)$/.test(t)))) return null;
  const offers = listIn(all, 'Types').map((t) => `wsd:${t.replace(/^.*:/, '').toLowerCase()}`);
  // Cameras put their name and model in web addresses: onvif://www.onvif.org/hardware/IPC-HFW4431R-Z
  const scopes = new Map(listIn(all, 'Scopes').flatMap((s) => { const m = /^onvif:\/\/www\.onvif\.org\/(\w+)\/(.+)$/i.exec(s); return m ? [[m[1].toLowerCase(), words(m[2])] as const] : []; }).reverse());
  const [name, model] = [scopes.get('name') ?? '', scopes.get('hardware') ?? ''];
  const page = listIn(all, 'XAddrs').map((x) => pageOn(ip, x)).find((x) => x != null) ?? null;
  const id = all.find((l) => l.tag === 'Address' && /^(urn:)?uuid:[\w-]{8,80}$|^urn:uuid:/i.test(l.text))?.text.replace(/[^\w:.-]/g, '').slice(0, 120) ?? '';
  const talks = offers.some((o) => /computer|print|scan|device$/.test(o)) && !offers.includes('wsd:networkvideotransmitter');
  return {
    clue: clue(ip, 'wsd', {
      // A camera's 'name' is usually its maker and model again. Only keep it when it says something else.
      name: name && !isFactoryName(name) && model && !name.toLowerCase().includes(model.toLowerCase()) ? name : '',
      model, offers, said: [name, [...scopes.values()].join(' ')],
    }),
    details: page && id && talks ? { page, id } : null,
  };
}

export function readWsdDetails(ip: string, xml: string): Clue | null {
  const all: Leaf[] = leaves(xml);
  const computer = /^([^/]+)\/(Workgroup|Domain):/i.exec(first(all, 'Computer'))?.[1] ?? '';
  const [name, maker, model] = ['FriendlyName', 'Manufacturer', 'ModelName'].map((t) => first(all, t));
  if (!computer && !name && !model) return null;
  const windows = /^microsoft/i.test(maker) && /publication service|computer/i.test(`${name} ${model}`); // describes Windows, not the PC
  return clue(ip, 'wsd', { name: computer || (windows ? '' : name), maker: windows ? '' : maker, model: windows ? '' : model, offers: computer ? ['wsd:computer'] : [] });
}
