// What a device's own web page gives away: its title, the program serving it, and the name on its certificate.
// Only the front page, a few kilobytes of it, and never a login.
import { type Page, getPage } from '../net/http.ts';
import type { System } from '../net/system.ts';
import { type Clue, clue, pageLink } from '../names/clues.ts';
import { clean } from '../names/text.ts';
import { leaves } from '../names/xml.ts';
import { pageOn } from '../names/upnp.ts';
import { saysNothing } from './titles.ts';

const WAIT = 3000;
const ENOUGH = 48 * 1024; // a title is near the top, or it isn't there
const HOPS = 2;
/** Doors that expect a secure connection. */
const SECURE = new Set([443, 8443, 5001, 8006]);

/** The title of a page, or ''. */
export function titleOf(html: string): string {
  const raw = /<title[^<>]{0,200}>([^<]{0,400})/i.exec(html)?.[1] ?? '';
  return clean(leaves(`<t>${raw}</t>`)[0]?.text ?? '', 120);
}

/** Where a page sends us next: by header, or by the older trick inside the page. */
export function nextStop(page: Page): string {
  if (page.status >= 300 && page.status < 400) return page.headers.location ?? '';
  return page.status < 300 && !titleOf(page.body) ? /<meta[^<>]{1,80}refresh[^<>]{1,40}url=['"]?([^'">\s]{1,200})/i.exec(page.body)?.[1] ?? '' : '';
}

/** What a page gives away. `start` is the page that sent us on to it, if one did. */
export function readPage(ip: string, port: number, secure: boolean, page: Page, start = page): Clue {
  const title = titleOf(page.body) || titleOf(start.body);
  const server = page.headers.server ?? start.headers.server ?? '';
  const realm = /realm="?([^",]{1,80})/i.exec(start.headers['www-authenticate'] ?? page.headers['www-authenticate'] ?? '')?.[1] ?? '';
  const useful = saysNothing(title) || title.startsWith(`${page.status} `) ? '' : title; // '404 There is no such page'
  return clue(ip, 'web', {
    name: useful,
    said: [title, server, realm, ...start.certificate, ...page.certificate],
    link: pageLink(ip, port, secure),
    services: [{ port, proto: 'tcp', name: 'Web page', detail: useful || clean(realm, 80) || title }],
  });
}

export type Behind = { clue: Clue; /** Good enough to send a person to. */ works: boolean };

export async function lookAtPage(system: System, ip: string, port: number, signal?: AbortSignal): Promise<Behind | null> {
  const ask = (p: number, secure: boolean, path: string): Promise<Page | null> => getPage(system, { ip, port: p, secure }, { path, timeout: WAIT, limit: ENOUGH, signal });
  let secure = SECURE.has(port);
  let page = await ask(port, secure, '/');
  // Not every door expects what its number suggests.
  if (!page || (!secure && page.status === 400 && /https/i.test(page.body))) {
    const other = await ask(port, !secure, '/');
    if (other) { page = other; secure = !secure; }
  }
  if (!page) return null;
  const start = page;
  let here = { port, secure, path: '/' };
  for (let hop = 0; hop < HOPS; hop++) {
    const next = nextStop(page);
    if (!next) break;
    // Only ever on to another page of the same device.
    const base = `http${here.secure ? 's' : ''}://${ip}:${here.port}${here.path}`;
    const to = pageOn(ip, URL.canParse(next, base) ? new URL(next, base).href : '');
    if (!to) break;
    const got = await ask(to.port, to.secure, to.path);
    if (!got) break;
    page = got;
    here = to;
  }
  return { clue: readPage(ip, port, secure, page, start), works: page.status < 500 && page.status !== 404 };
}
