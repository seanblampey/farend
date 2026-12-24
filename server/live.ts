// What the network has told us about each site. Kept apart from the record, which only people change.
import { emptyLive } from '../shared/make.ts';
import type { SiteLive } from '../shared/schema.ts';
import { createCache } from './cache.ts';
import type { Db } from './db.ts';
import type { Events } from './events.ts';
import { siteGone } from './problems.ts';

export type LiveStore = ReturnType<typeof createLive>;

/** Where a saved document lists the logins its watch uses. */
const LOGINS = '$.watch.request.credentialIds';

export function createLive({ db, events, now }: { db: Db; events: Events; now: () => number }) {
  const cache = createCache<SiteLive>(64_000_000); // enough for the biggest site there can be, and plenty of ordinary ones beside it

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

    /** Takes a saved login out of every watch in the same go as `remove`, which removes the login itself, so neither is ever done alone. */
    dropLogin(id: string, remove: () => void): void {
      const changed = db.tx(() => {
        remove();
        return db.all<{ site_id: string }>(
          `UPDATE live SET doc = json_set(doc, '${LOGINS}', json((SELECT json_group_array(value) FROM json_each(doc, '${LOGINS}') WHERE value <> ?)))
          WHERE ? IN (SELECT value FROM json_each(doc, '${LOGINS}')) RETURNING site_id`, id, id);
      });
      for (const { site_id: siteId } of changed) {
        cache.drop(siteId);
        events.send(siteId, { type: 'live', live: get(siteId) });
      }
    },

    /** Notes that someone has just looked at this site's network, so the next look is counted from now, or from `ago` when it should come sooner. */
    looked: (siteId: string, ago = 0): void => {
      const at = now() - ago;
      if (db.run('UPDATE live SET looked_at = ? WHERE site_id = ?', at, siteId) === 0) db.run('INSERT INTO live (site_id, doc, looked_at) VALUES (?, ?, ?)', siteId, JSON.stringify(emptyLive(siteId)), at);
    },
    /** Watched sites that are due another look, the most overdue first. A last look in the future means the clock was wrong, so those are due too. */
    due: (): string[] => db.all<{ site_id: string }>('SELECT site_id FROM live WHERE watch_every > 0 AND (looked_at + watch_every * 60000 <= ? OR looked_at > ?) ORDER BY looked_at + watch_every * 60000', now(), now()).map((r) => r.site_id),
  };
}
