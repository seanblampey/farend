// What happens at the door: which rack to open on, and handing over what has already been fetched.
import type { Target } from '../../../shared/live.ts';
import { lookup, portInfo } from '../../../shared/lookup.ts';
import type { SearchHit, Site, SiteLive } from '../../../shared/schema.ts';
import { searchSite } from '../../../shared/search.ts';
import type { Backend } from '../../app/backend.ts';
import { viewOf } from '../rack/views.ts';

export type Opened = Awaited<ReturnType<Backend['site']>>;
/** Long enough for the page to be put together from what was just fetched, short enough that nobody looks at old news. */
const FRESH = 5000;

const alike = <T>(a: T, b: T): T => (JSON.stringify(a) === JSON.stringify(b) ? b : a);

/**
 * The same backend, except that it starts with a site that is already here. When it asks again and nothing has changed it hands
 * back the very same objects, so the 3D rack is only drawn again when there is something new to draw.
 */
export function openedWith(backend: Backend, first: Opened, now: () => number = Date.now): Backend {
  const at = now();
  let last = first;
  return {
    ...backend,
    site: async (id) => {
      if (now() - at < FRESH) return last;
      const next = await backend.site(id);
      last = { ...next, site: alike(next.site, last.site), live: alike(next.live, last.live) };
      return last;
    },
  };
}

export const racksInOrder = (site: Site): Site['racks'] => [...site.racks].sort((a, b) => a.order - b.order);

export type Start = {
  /** The rack to show first. null when the site has none. */
  rackId: string | null;
  /** The rack whose sign was scanned, when we know. */
  signId: string | null;
  /** The sign was made for a rack that has since left the record, so the one showing is not the one in front of them. */
  lost: boolean;
};
/**
 * `at` is what the address asks for, and `before` is the rack this visitor's sign was for, kept from earlier. `ours` means the page wrote
 * that address itself as they looked around, so a rack in it is only the one they were at and not one they scanned.
 */
export function startAt(site: Site, at: Target | null, before: string | null, ours = false): Start {
  const has = (id: string | null): id is string => !!id && lookup(site).rack.has(id);
  const asked = at?.type === 'rack' ? at.id : null;
  const signed = ours ? before : asked ?? before;
  const signId = has(signed) ? signed : null;
  const holds = at && at.type !== 'rack' ? viewOf(site, at)?.rackId ?? null : null;
  return { rackId: [holds, asked, signId].find(has) ?? racksInOrder(site)[0]?.id ?? null, signId, lost: !!signed && !signId && site.racks.length > 0 };
}

/** Whether something is still in the record. An old link can ask for what has since been taken out. */
export function isHere(site: Site, t: Target): boolean {
  const l = lookup(site);
  return t.type === 'device' ? l.device.has(t.id) : t.type === 'port' ? !!portInfo(site, t.deviceId, t.portId) : t.type === 'cable' ? l.cable.has(t.id) : t.type === 'rack' ? l.rack.has(t.id) : t.type === 'host';
}

/** What a visitor's search finds. The site itself is what they are already looking at. */
export const finds = (site: Site, live: SiteLive, text: string, most: number): SearchHit[] =>
  searchSite(site, live, text, most + 1).filter((h) => h.type !== 'site').slice(0, most);

/** A name and a label from this very site to try the search with, so it's plain what can be typed. Names out in the building make the best examples. */
export function searchHint(site: Site): string {
  const l = lookup(site);
  const short = (d: { name: string }): boolean => d.name.length <= 14;
  const named = l.loose.find((d) => short(d) && l.cablesOf.get(d.id)?.some((c) => c.label.length > 0 && c.label.length <= 8)) ?? l.loose.find(short) ?? site.devices.find(short);
  const label = named && l.cablesOf.get(named.id)?.find((c) => c.label)?.label;
  return named ? `Try “${named.name}”${label ? ` or “${label}”` : ''}` : 'A name or a label';
}
