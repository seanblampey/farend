// UPnP: TVs, speakers, consoles and home routers. A device answers with the address of a page that describes it.
import type { Door } from '../net/http.ts';
import { isFactoryName } from './choose.ts';
import { type Clue, clue, pageLink } from './clues.ts';
import { decode } from './text.ts';
import { first, leaves } from './xml.ts';

export const upnpQuestion = (host: string, target = 'upnp:rootdevice'): Buffer =>
  Buffer.from(['M-SEARCH * HTTP/1.1', `HOST: ${host}:1900`, 'MAN: "ssdp:discover"', 'MX: 1', `ST: ${target}`, '', ''].join('\r\n'));

export type UpnpAnswer = { /** Where its description is, or null when it is missing or not on the device that answered. */ page: (Door & { path: string }) | null; clue: Clue };

export function readUpnp(ip: string, buf: Buffer): UpnpAnswer | null {
  const [start, ...lines] = decode(buf.subarray(0, 4096)).split(/\r?\n/);
  if (!/^(HTTP\/1\.[01] 200|NOTIFY )/i.test(start)) return null;
  const headers = new Map(lines.flatMap((line) => { const m = /^([\w.-]+):\s*(.*)$/.exec(line); return m ? [[m[1].toLowerCase(), m[2].trim()] as const] : []; }));
  const kind = headers.get('st') || headers.get('nt') || '';
  return { page: pageOn(ip, headers.get('location') ?? ''), clue: clue(ip, 'upnp', { offers: [offer(kind)], said: [headers.get('server') ?? ''] }) };
}

/** Descriptions are only ever fetched from the device that told us about them. */
export function pageOn(ip: string, address: string): (Door & { path: string }) | null {
  let u: URL;
  try { u = new URL(address); } catch { return null; }
  if (u.hostname !== ip || !/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  const secure = u.protocol === 'https:';
  return { ip, port: Number(u.port) || (secure ? 443 : 80), secure, path: u.pathname + u.search };
}

/** 'urn:schemas-upnp-org:device:MediaRenderer:1' to 'upnp:mediarenderer'. */
const offer = (kind: string): string => { const m = /:(?:device|service):([\w.-]+)/i.exec(kind); return m ? `upnp:${m[1].toLowerCase()}` : ''; };

/** Programs that share music and video. They say who wrote the program, not who made the computer it runs on. */
const PROGRAMS = /plex|minidlna|readymedia|justin maggard|windows media|jellyfin|emby|kodi|xbmc|serviio|twonky|universal media server|rygel|gerbera|mediatomb|miniupnp|cyberlink|foobar|logitech media|^linux$|^openwrt$|roon|asset upnp|bubbleupnp|home ?assistant/i;

export function readDescription(ip: string, page: Door, xml: string): Clue | null {
  const all = leaves(xml);
  const name = first(all, 'roomName') || first(all, 'friendlyName'); // Sonos puts the room apart from its serial number
  const maker = first(all, 'manufacturer');
  const model = first(all, 'modelName');
  if (!name && !maker && !model) return null;
  const software = PROGRAMS.test(maker) || PROGRAMS.test(model);
  const number = first(all, 'modelNumber');
  // 'Living room - Sonos One' and '10.20.0.7 - Sonos Play:1' and 'sbc-pc1: Media library:' all hide a name.
  const person = name.replace(/^\d+\.\d+\.\d+\.\d+ - /, '').replace(/^([^:]{2,}): .*:$/, '$1').replace(/ - (Sonos .*|RINCON_.*|.*Media (Renderer|Server))$/i, '');
  const kinds = all.filter((l) => l.tag === 'deviceType' || l.tag === 'serviceType').map((l) => offer(l.text));
  const own = first(all, 'presentationURL');
  const link = own ? pageOn(ip, own.startsWith('http') ? own : `http${page.secure ? 's' : ''}://${ip}:${page.port}${own.startsWith('/') ? '' : '/'}${own}`) : null;
  return clue(ip, 'upnp', {
    name: isFactoryName(person) ? '' : person,
    maker: software ? '' : maker,
    // 'BRAVIA' says less than 'BRAVIA KD-55X85J', and '1.0' says nothing at all.
    model: software || isFactoryName(model) ? '' : number && /[a-z]/i.test(number) && /\d/.test(number) && !model.includes(number) ? `${model} ${number}` : model,
    offers: kinds,
    said: [first(all, 'modelDescription'), model, maker],
    link: link ? pageLink(ip, link.port, link.secure, link.path) : '',
  });
}
