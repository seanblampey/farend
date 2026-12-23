// Which of your sites use a type of equipment. There is no quick way to ask, so each site is read once and remembered until it changes.
import type { Site, SiteCard } from '../../../shared/schema.ts';
import type { Backend } from '../../app/backend.ts';

export type Use = { siteId: string; name: string; n: number };
type Reader = Pick<Backend, 'site'>;
type Known = { updatedAt: string; counts: Map<string, number> };

const memory = new WeakMap<Reader, Map<string, Known>>();
const known = (from: Reader): Map<string, Known> => { const m = memory.get(from) ?? new Map<string, Known>(); memory.set(from, m); return m; };

/** Up to this many sites are looked through without asking first. */
export const EASY = 10;
const AT_ONCE = 4;

export function countTypes(site: Pick<Site, 'devices'>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const d of site.devices) counts.set(d.templateId, (counts.get(d.templateId) ?? 0) + 1);
  return counts;
}

const stale = (from: Reader, c: SiteCard): boolean => known(from).get(c.id)?.updatedAt !== c.updatedAt;
/** How many sites would have to be read to know. */
export const toRead = (from: Reader, cards: SiteCard[]): number => cards.filter((c) => c.devices > 0 && stale(from, c)).length;

/** The sites with at least one of this type, most first. */
export async function usesOf(from: Reader, cards: SiteCard[], typeId: string): Promise<Use[]> {
  const queue = cards.filter((c) => c.devices > 0 && stale(from, c));
  const read = async (): Promise<void> => {
    for (let card = queue.shift(); card; card = queue.shift()) {
      const { site } = await from.site(card.id);
      known(from).set(card.id, { updatedAt: card.updatedAt, counts: countTypes(site) });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, read));
  return cards
    .map((c) => ({ siteId: c.id, name: c.name, n: known(from).get(c.id)?.counts.get(typeId) ?? 0 }))
    .filter((u) => u.n > 0)
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'en-AU', { numeric: true }));
}
