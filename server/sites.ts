// The record of each site. It only changes through applyOps(), one change at a time, and every change is written down.
import { newId } from '../shared/make.ts';
import { applyOps } from '../shared/ops.ts';
import { describeOps } from '../shared/ops.words.ts';
import { pastOf, type PastChange } from '../shared/past-change.ts';
import type { Activity, Op, Site } from '../shared/schema.ts';
import { createCache } from './cache.ts';
import type { Db } from './db.ts';
import type { Events } from './events.ts';
import type { Photos } from './photos.ts';
import { Refusal, notFound, siteGone } from './problems.ts';

/** The biggest one there can be, in letters. Five thousand devices and twenty thousand cables with a few words on each take a third of this. */
const MOST_TEXT = 32_000_000;
const PAGE = 50;
/** How far back each site's changes can be undone: so many of them, and so many letters altogether. Every daily copy holds them too. */
export const MOST_PAST = { changes: 500, letters: 16_000_000 };

export type SiteStore = ReturnType<typeof createSites>;

export function createSites({ db, events, photos, now }: { db: Db; events: Events; photos: Photos; now: () => number }) {
  const cache = createCache<Site>(2 * MOST_TEXT); // with less than the biggest one there can be, that would be read again for every list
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
  /** Keeps what it takes to go back on the change just noted. The oldest make room for it. */
  const keepPast = (site: Site, undo: Op[]): void => {
    const doc = JSON.stringify(pastOf(undo, site));
    if (!undo.length || doc.length > MOST_PAST.letters) return; // one that big would push out all the others
    db.run('INSERT INTO past_changes (activity_id, site_id, size, doc) VALUES (last_insert_rowid(), ?, ?, ?)', site.id, doc.length, doc);
    let letters = 0;
    const kept = db.all<{ id: number; size: number }>('SELECT activity_id AS id, size FROM past_changes WHERE site_id = ? ORDER BY activity_id DESC', site.id);
    const last = kept.find(({ size }, i) => (letters += size) > MOST_PAST.letters || i >= MOST_PAST.changes);
    if (last) db.run('DELETE FROM past_changes WHERE site_id = ? AND activity_id <= ?', site.id, last.id);
  };
  const checkSize = (doc: string): void => {
    if (doc.length > MOST_TEXT) throw new Refusal(409, 'too-many', 'This site has grown too big to save. Split it into two sites, or shorten the longest notes.');
  };

  return {
    get,
    has: (id: string): boolean => db.get('SELECT 1 FROM sites WHERE id = ?', id) !== undefined,
    ids: (): string[] => db.all<{ id: string }>('SELECT id FROM sites').map((r) => r.id),

    /** Puts a whole new site in place. `also` runs in the same all-or-nothing step. */
    add(site: Site, who: string, text: string, also: () => void = () => {}): Site {
      const doc = JSON.stringify(site);
      checkSize(doc);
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
        const { site, undo } = applyOps(before, ops, iso());
        photos.follow(id, before, site);
        const doc = JSON.stringify(site);
        checkSize(doc);
        db.run('UPDATE sites SET version = ?, doc = ? WHERE id = ?', site.version, doc, id);
        note(site, who, describeOps(before, site, ops));
        keepPast(site, undo);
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
      return db.all<Omit<Activity, 'canUndo'> & { past: number }>(`
        SELECT id, site_id AS siteId, at, who, text, version, EXISTS (SELECT 1 FROM past_changes WHERE activity_id = activity.id) AS past
        FROM activity WHERE site_id = ? AND id < ? ORDER BY id DESC LIMIT ?`, id, before ?? Number.MAX_SAFE_INTEGER, PAGE).map(({ past, ...a }) => ({ ...a, canUndo: past === 1 }));
    },

    /** What it takes to go back on a change from the history, less any photos whose pictures are gone for good. */
    pastChange(id: string, entry: string): PastChange {
      get(id);
      const row = db.get<{ doc: string }>('SELECT doc FROM past_changes WHERE site_id = ? AND activity_id = ?', id, Number(entry));
      if (!row) throw notFound('That change was too long ago. Farend no longer has what it takes to undo it.');
      const past = JSON.parse(row.doc) as PastChange;
      const gone = new Set(past.undo.flatMap((op) => (op.op === 'photo.add' && !photos.has(id, op.photo.id) ? [op.photo.id] : [])));
      const undo = past.undo.filter((op) => !(op.op === 'photo.add' ? gone.has(op.photo.id) : op.op === 'photo.update' && gone.has(op.id)));
      return { ...past, undo, lost: gone.size };
    },
  };
}

export const freshSiteId = (): string => newId('s');
