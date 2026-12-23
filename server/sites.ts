// The record of each site. It only changes through applyOps(), one change at a time, and every change is written down.
import { newId } from '../shared/make.ts';
import { applyOps, describeOps } from '../shared/ops.ts';
import type { Activity, Op, Site } from '../shared/schema.ts';
import { createCache } from './cache.ts';
import type { Db } from './db.ts';
import type { Events } from './events.ts';
import type { Photos } from './photos.ts';
import { Refusal, siteGone } from './problems.ts';

/** The most a site may hold, as set in shared/schema.ts. Checked after each change, because changes arrive a few at a time. */
export const MOST = { rooms: 500, racks: 200, devices: 5000, cables: 20_000, photos: 5000 } as const;
const MOST_TEXT = 64_000_000;
const PAGE = 50;

export type SiteStore = ReturnType<typeof createSites>;

export function createSites({ db, events, photos, now }: { db: Db; events: Events; photos: Photos; now: () => number }) {
  const cache = createCache<Site>(48_000_000);
  const iso = (): string => new Date(now()).toISOString();

  const get = (id: string): Site => {
    const hit = cache.get(id);
    if (hit) return hit;
    const row = db.get<{ doc: string }>('SELECT doc FROM sites WHERE id = ?', id);
    if (!row) throw siteGone();
    const site = JSON.parse(row.doc) as Site;
    cache.set(id, site, row.doc.length);
    return site;
  };
  const note = (site: Site, who: string, text: string): void => {
    db.run('INSERT INTO activity (site_id, at, who, text, version) VALUES (?, ?, ?, ?, ?)', site.id, site.updatedAt, who, text, site.version);
  };
  const checkSize = (site: Site, doc: string): void => {
    for (const part of Object.keys(MOST) as (keyof typeof MOST)[]) {
      if (site[part].length > MOST[part]) throw new Refusal(409, 'too-many', `A site can hold ${MOST[part].toLocaleString('en-AU')} ${part} at most. Split it into two sites.`);
    }
    if (doc.length > MOST_TEXT) throw new Refusal(409, 'too-many', 'This site has grown too big to save. Split it into two sites, or shorten the longest notes.');
  };

  return {
    get,
    has: (id: string): boolean => db.get('SELECT 1 FROM sites WHERE id = ?', id) !== undefined,
    all: (): Site[] => db.all<{ id: string }>('SELECT id FROM sites').map((r) => get(r.id)),

    /** Puts a whole new site in place. `also` runs in the same all-or-nothing step. */
    add(site: Site, who: string, text: string, also: () => void = () => {}): Site {
      const doc = JSON.stringify(site);
      checkSize(site, doc);
      db.tx(() => {
        db.run('INSERT INTO sites (id, version, doc) VALUES (?, ?, ?)', site.id, site.version, doc);
        note(site, who, text);
        also();
      });
      return site;
    },

    /** Applies a list of changes, all or nothing. Everything here happens without waiting, so two people's changes can't mix. */
    change(id: string, ops: Op[], who: string, from: string, also: () => void = () => {}): Site {
      const { after, size } = db.tx(() => {
        const before = get(id);
        also();
        const { site } = applyOps(before, ops, iso());
        photos.follow(id, before, site);
        const doc = JSON.stringify(site);
        checkSize(site, doc);
        db.run('UPDATE sites SET version = ?, doc = ? WHERE id = ?', site.version, doc, id);
        note(site, who, describeOps(before, site, ops));
        return { after: site, size: doc.length };
      });
      cache.set(id, after, size); // only once it is safely on disk
      events.send(id, { type: 'ops', ops, version: after.version, who, from });
      return after;
    },

    remove(id: string): void {
      if (db.run('DELETE FROM sites WHERE id = ?', id) === 0) throw siteGone();
      cache.drop(id);
      events.cutSite(id);
    },

    /** History, newest first, a page at a time. */
    activity(id: string, before: number | undefined): Activity[] {
      get(id);
      return db.all('SELECT id, site_id AS siteId, at, who, text, version FROM activity WHERE site_id = ? AND id < ? ORDER BY id DESC LIMIT ?', id, before ?? Number.MAX_SAFE_INTEGER, PAGE);
    },
  };
}

export const freshSiteId = (): string => newId('s');
