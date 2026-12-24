// What a device says about itself, in one shape whichever way it said it. Building a clue is what makes the text safe.
import { MAC_RE, type NameSource, type Service } from '../../shared/schema.ts';
import { tidyMaker } from '../fingerprint/tidy.ts';
import { mayTalk } from '../net/doors.ts';
import { isGroupMac } from '../net/mac.ts';
import { clean } from './text.ts';

export type Clue = {
  /** The device it is about. */
  ip: string;
  source: NameSource;
  name: string;
  maker: string;
  model: string;
  system: string;
  /** Its hardware address, when it said. */
  mac: string;
  /** Where its own web page is, always on the device itself. */
  link: string;
  /** What it says it does, in the protocol's words: 'mdns:_ipp._tcp', 'upnp:mediarenderer', 'wsd:computer'. */
  offers: string[];
  /** Anything else it said that helps to tell what it is. Never shown. */
  said: string[];
  services: Service[];
};

const MOST = 40; // of any one thing. A hostile device could otherwise go on for ever

const cleanAll = (list: string[], longest: number): string[] => [...new Set(list.slice(0, 4 * MOST).map((x) => clean(x, longest)).filter(Boolean))].slice(0, MOST);

export function clue(ip: string, source: NameSource, p: Partial<Omit<Clue, 'ip' | 'source'>>): Clue {
  const mac = (p.mac ?? '').toLowerCase().replaceAll('-', ':');
  return {
    ip, source,
    name: clean(p.name ?? '', 160),
    maker: tidyMaker(clean(p.maker ?? '', 120)),
    model: clean(p.model ?? '', 120),
    system: clean(p.system ?? '', 160),
    mac: MAC_RE.test(mac) && mac !== '00:00:00:00:00:00' && !isGroupMac(mac) ? mac : '',
    link: p.link ?? '',
    offers: cleanAll(p.offers ?? [], 80),
    said: cleanAll(p.said ?? [], 160),
    services: (p.services ?? []).filter((s) => Number.isInteger(s.port) && s.port > 0 && s.port <= 65_535).slice(0, MOST).map((s) => ({ ...s, detail: clean(s.detail, 200) })),
  };
}

/** Nothing worth keeping. */
export const isEmpty = (c: Clue): boolean => !(c.name || c.maker || c.model || c.system || c.mac || c.link || c.offers.length || c.said.length || c.services.length);

const MOST_EACH = 200;
/** Of everything together. A network with 20,000 devices comes to about half of this. */
const MOST_LETTERS = 50_000_000;

export type ClueList = { add(clue: Clue): void; all(): Clue[]; /** Has this device said anything yet? */ has(ip: string): boolean; /** How many devices have. */ devices(): number };

/** Keeps each thing that was said once, and only so much from any device and from all of them. `onNew` hears of each as it comes in. */
export function clueList(onNew: (clue: Clue) => void, letters = MOST_LETTERS): ClueList {
  const clues = new Map<string, Clue>();
  const told = new Map<string, number>();
  let room = letters;
  return {
    add(c) {
      if (isEmpty(c)) return;
      const key = JSON.stringify(c);
      const soFar = told.get(c.ip) ?? 0;
      if (clues.has(key) || soFar >= MOST_EACH || key.length > room) return;
      room -= key.length;
      clues.set(key, c);
      told.set(c.ip, soFar + 1);
      onNew(c);
    },
    all: () => [...clues.values()],
    has: (ip) => told.has(ip),
    devices: () => told.size,
  };
}

/** An address for the device's own web page, built from parts so nothing it says can lead anywhere else. */
export function pageLink(ip: string, port: number, secure = false, path = '/'): string {
  if (!mayTalk(port)) return '';
  const usual = port === (secure ? 443 : 80);
  const safePath = /^\/[\w./~%=&?-]{0,120}$/.test(path) ? path : '/';
  return `http${secure ? 's' : ''}://${ip}${usual ? '' : `:${port}`}${safePath}`;
}
