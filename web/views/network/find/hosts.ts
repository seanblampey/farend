// Everything on the network as rows for a table: what it is, whether it is in the record, and which of them to show.
import { matchHosts } from '../../../../shared/live.ts';
import { hostTitle, mainIp } from '../../../../shared/live/names.ts';
import { lookup } from '../../../../shared/lookup.ts';
import type { Device, Host, Site, SiteLive } from '../../../../shared/schema.ts';
import { searchSite } from '../../../../shared/search.ts';
import { DEVICE_KINDS } from '../../../../shared/words.ts';
import { ago } from '../../../app/time.ts';
import { ipNumber } from './targets.ts';

export type FoundRow = {
  /** The host's key. */
  id: string;
  host: Host;
  name: string;
  /** What it is in the record, once it is. */
  device: Device | null;
  hidden: boolean;
  /** A phone or laptop that makes up a new MAC for privacy, and that nobody wrote down. They come and go, so nothing about them is news. */
  passing: boolean;
  address: string;
  /** When it last answered. */
  seen: string;
  /** Puts addresses in the order people count, with things that have none last. */
  order: number;
};

const NO_ADDRESS = 2 ** 33;

export function foundRows(site: Site, live: SiteLive): FoundRow[] {
  const recorded = matchHosts(site, live).device;
  const { device: devices } = lookup(site);
  const hidden = new Set(live.hidden);
  // A scan stamps what it heard with when it began. People are told when it finished, so the two have to agree.
  const seenAt = (at: string): string => (live.lastScan && at === live.lastScan.startedAt ? live.lastScan.finishedAt : at);
  return live.hosts.map((host) => {
    const device = devices.get(recorded.get(host.key) ?? '') ?? null;
    const address = mainIp(host);
    const { steady } = DEVICE_KINDS[host.kind];
    return { id: host.key, host, name: hostTitle(host), device, hidden: hidden.has(host.key), passing: !device && host.privateMac && !steady, address, seen: seenAt(host.lastSeen), order: ipNumber(address) ?? NO_ADDRESS };
  });
}

/** 'Monday at 1:28 pm': the same words as in a sentence, but standing on their own in a column. */
export const seenWords = (iso: string, now: number): string => ago(iso, now).replace(/^(on|at) /, '').replace(/^./, (c) => c.toUpperCase());

export type Filter = 'all' | 'new' | 'quiet' | 'wifi' | 'passing' | 'hidden';

/** What each filter lets through. Hidden things only show when they are asked for. */
const LETS_THROUGH: Record<Filter, (r: FoundRow) => boolean> = {
  all: (r) => !r.hidden,
  new: (r) => !r.hidden && !r.device && !r.passing,
  quiet: (r) => !r.hidden && !r.host.online && !r.passing,
  wifi: (r) => !r.hidden && r.host.wifiVia !== '',
  passing: (r) => !r.hidden && r.passing,
  hidden: (r) => r.hidden,
};
/** Ways to show only some of them, and what to say once the last of them has been dealt with. */
export const FILTERS: { id: Exclude<Filter, 'all'>; name: string; about: string; none: { title: string; text: string } }[] = [
  { id: 'new', name: 'Not in the record', about: 'Nobody has written these down yet.', none: { title: 'Nothing is missing from the record', text: 'When something new answers a scan, it will be listed here.' } },
  { id: 'quiet', name: 'Gone quiet', about: 'These have answered before, but not last time.', none: { title: 'Nothing has gone quiet', text: 'When something stops answering, it will be listed here.' } },
  { id: 'wifi', name: 'On Wi-Fi', about: 'On the Wi-Fi when Farend last asked the access points.', none: { title: 'Nothing is on Wi-Fi', text: 'At least, no access point that Farend can ask has said so.' } },
  { id: 'passing', name: 'Passing through', about: 'Phones and laptops that make up a new MAC for privacy. They come and go, so Farend doesn’t offer to add them.', none: { title: 'Nobody is passing through', text: 'Phones and laptops that come and go will be listed here.' } },
  { id: 'hidden', name: 'Hidden', about: 'Someone asked for these to be left out.', none: { title: 'Nothing is hidden', text: 'When someone hides something they don’t need to see, it will be listed here.' } },
];

export function countFilters(rows: FoundRow[]): Record<Filter, number> {
  const n: Record<Filter, number> = { all: 0, new: 0, quiet: 0, wifi: 0, passing: 0, hidden: 0 };
  for (const r of rows) for (const id of Object.keys(n) as Filter[]) if (LETS_THROUGH[id](r)) n[id]++;
  return n;
}

export const only = (rows: FoundRow[], filter: Filter): FoundRow[] => rows.filter(LETS_THROUGH[filter]);

/** The rows that fit what someone typed, best first. It is the search the rest of Farend uses, so the same words find the same things. */
export function searchRows(site: Site, live: SiteLive, rows: FoundRow[], q: string): FoundRow[] {
  if (!q.trim()) return rows;
  const known = new Map<string, FoundRow[]>(); // one thing in the record can be here twice, by its cable and by Wi-Fi
  for (const r of rows) { const id = r.device ? `device ${r.device.id}` : `host ${r.id}`; known.set(id, [...(known.get(id) ?? []), r]); }
  return [...new Set(searchSite(site, live, q, Infinity).flatMap((hit) => known.get(`${hit.type} ${hit.id}`) ?? []))];
}

/** When a filter leaves none of what a search found: where to look instead, and how many are there. */
export function elsewhere(found: FoundRow[], filter: Filter): { filter: 'all' | 'hidden'; many: number } | null {
  for (const id of ['all', 'hidden'] as const) {
    const many = id === filter ? 0 : only(found, id).length;
    if (many) return { filter: id, many };
  }
  return null;
}

export type Tally = {
  /** How many the last scan heard from. Hidden things count too: hiding one changes the list, not what answered. */
  answered: number;
  /** Of those, how many had never answered before. 0 on a very first scan, when that would be all of them. */
  first: number;
  /** Answered an earlier scan of addresses that the last one left out. */
  earlier: number;
  counts: Record<Filter, number>;
  /** Of the ones gone quiet, how many aren't on watch. The ones that are turn up as things that need fixing. */
  quietUnwatched: number;
  /** Whether any of what answers is in the record, and whether all of it is. */
  anyRecorded: boolean;
  allRecorded: boolean;
};
export function tallyOf(rows: FoundRow[], live: SiteLive): Tally {
  const here = rows.filter((r) => r.host.online);
  const began = Date.parse(live.lastScan?.startedAt ?? '');
  const isFirst = (r: FoundRow): boolean => Date.parse(r.host.firstSeen) >= began;
  const heard = here.filter((r) => Date.parse(r.host.lastSeen) >= began);
  return {
    answered: heard.length, first: rows.every(isFirst) ? 0 : heard.filter(isFirst).length, earlier: here.length - heard.length,
    counts: countFilters(rows), quietUnwatched: rows.filter((r) => LETS_THROUGH.quiet(r) && !r.device?.watch).length,
    anyRecorded: here.some((r) => r.device !== null), allRecorded: here.every((r) => r.device !== null),
  };
}
