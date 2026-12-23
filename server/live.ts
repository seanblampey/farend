// What the network has told us about each site. Kept apart from the record, which only people change.
import { emptyLive } from '../shared/make.ts';
import type { SiteLive } from '../shared/schema.ts';
import { createCache } from './cache.ts';
import type { Db } from './db.ts';
import type { Events } from './events.ts';
import { siteGone } from './problems.ts';

export type LiveStore = ReturnType<typeof createLive>;

export function createLive({ db, events, now }: { db: Db; events: Events; now: () => number }) {
  const cache = createCache<SiteLive>(48_000_000);

  const get = (siteId: string): SiteLive => {
    const hit = cache.get(siteId);
    if (hit) return hit;
    const row = db.get<{ doc: string }>('SELECT doc FROM live WHERE site_id = ?', siteId);
    const live = row ? JSON.parse(row.doc) as SiteLive : emptyLive(siteId);
    cache.set(siteId, live, row?.doc.length ?? 100);
    return live;
  };

  return {
    get,
    /** Changes it, saves it and tells every open page. Reading and saving happen in one go, so nothing is lost in between. */
    update(siteId: string, change: (live: SiteLive) => SiteLive): SiteLive {
      const { live, size } = db.tx(() => {
        if (!db.get('SELECT 1 FROM sites WHERE id = ?', siteId)) throw siteGone();
        const next = change(get(siteId));
        const doc = JSON.stringify(next);
        const every = next.watch.on && next.watch.request ? next.watch.every : 0;
        db.run('INSERT INTO live (site_id, doc, watch_every) VALUES (?, ?, ?) ON CONFLICT (site_id) DO UPDATE SET doc = excluded.doc, watch_every = excluded.watch_every', siteId, doc, every);
        return { live: next, size: doc.length };
      });
      cache.set(siteId, live, size); // only once it is safely on disk
      events.send(siteId, { type: 'live', live });
      return live;
    },
    forget: (siteId: string): void => cache.drop(siteId),

    /** Notes that someone has just looked at this site's network, so the next look is counted from now. */
    looked: (siteId: string): void => {
      db.run('INSERT INTO live (site_id, doc, looked_at) VALUES (?, ?, ?) ON CONFLICT (site_id) DO UPDATE SET looked_at = excluded.looked_at', siteId, JSON.stringify(get(siteId)), now());
    },
    /** Watched sites that are due another look, the most overdue first. A last look in the future means the clock was wrong, so those are due too. */
    due: (): string[] => db.all<{ site_id: string }>('SELECT site_id FROM live WHERE watch_every > 0 AND (looked_at + watch_every * 60000 <= ? OR looked_at > ?) ORDER BY looked_at + watch_every * 60000', now(), now()).map((r) => r.site_id),
  };
}
