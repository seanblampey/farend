// The view-only page behind a QR code.
import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Share, Site, SiteLive } from '../shared/schema.ts';
import type { Db } from './db.ts';
import { checkParams, type Handlers } from './http.ts';
import { countAs } from './ip.ts';
import { createLimit } from './limits.ts';
import type { LiveStore } from './live.ts';
import type { Photos } from './photos.ts';
import { notFound } from './problems.ts';
import { sha256 } from './sessions.ts';
import type { SiteStore } from './sites.ts';
import { trimForSharing } from './trim.ts';

type Row = { site_id: string; token: string; is_on: number; details: number; views: number };
/** A page left open keeps asking for news. It only counts as another visit after this long without asking. */
const SAME_VISIT = 10 * 60_000;

export type Shares = ReturnType<typeof createShares>;

export function createShares({ db, base, now }: { db: Db; base: (req: FastifyRequest) => string; now: () => number }) {
  const visits = new Map<string, number>();
  const read = (siteId: string): Row | undefined => db.get<Row>('SELECT * FROM shares WHERE site_id = ?', siteId);
  const get = (siteId: string, req: FastifyRequest): Share => {
    const row = read(siteId);
    return { on: !!row?.is_on, url: row?.is_on ? `${base(req)}/s/${row.token}` : '', details: !!row?.details, views: row?.views ?? 0 };
  };
  return {
    get,
    set(siteId: string, want: { on: boolean; details: boolean; fresh: boolean }, req: FastifyRequest): Share {
      const had = read(siteId);
      const keep = had && !want.fresh;
      const token = keep ? had.token : randomBytes(16).toString('base64url');
      db.run(`INSERT INTO shares (site_id, token, is_on, details, views) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (site_id) DO UPDATE SET token = excluded.token, is_on = excluded.is_on, details = excluded.details, views = excluded.views`,
      siteId, token, Number(want.on), Number(want.details), keep ? had.views : 0);
      return get(siteId, req);
    },
    /** Finds what a code opens. One that never existed and one that has been turned off can't be told apart. */
    find(token: string): Row {
      const row = db.get<Row>('SELECT * FROM shares WHERE token = ? AND is_on = 1', token);
      if (!row) throw notFound('This code doesn’t open anything. It may have been turned off or replaced. Ask whoever looks after the network for a new one.');
      return row;
    },
    countVisit(row: Row, visitor: string): void {
      const at = now();
      const key = sha256(`${row.token} ${visitor}`);
      const before = visits.get(key);
      visits.delete(key);
      visits.set(key, at);
      for (const [k, t] of visits) { if (t > at - SAME_VISIT && visits.size < 10_000) break; visits.delete(k); }
      if (before === undefined || before < at - SAME_VISIT) db.run('UPDATE shares SET views = views + 1 WHERE site_id = ?', row.site_id);
    },
  };
}

type Tools = { shares: Shares; sites: SiteStore; live: LiveStore; photos: Photos; now: () => number };

export function shareHandlers({ shares, sites, live, photos, now }: Tools): Pick<Handlers, 'setShare' | 'shared'> & { photo: (req: FastifyRequest, reply: FastifyReply) => FastifyReply } {
  const pages = createLimit({ most: 120, minutes: 1, now, words: 'This page has been opened too many times in a row.' });
  const pictures = createLimit({ most: 600, minutes: 1, now, words: 'Too many photos at once.' });
  const wrong = createLimit({ most: 20, minutes: 15, now, words: 'Too many codes that don’t work.' });

  /** Counts every code as wrong until it turns out to be right, so guesses made at the same moment all count. */
  const open = (req: FastifyRequest, token: string): Row => {
    const from = countAs(req.ip);
    wrong.take(from);
    const row = shares.find(token);
    wrong.giveBack(from);
    return row;
  };
  const trimmed = new WeakMap<Site, { live: SiteLive; details: number; out: { site: Site; live: SiteLive } }>();
  const view = (row: Row): { site: Site; live: SiteLive } => {
    const [site, seen] = [sites.get(row.site_id), live.get(row.site_id)];
    const had = trimmed.get(site);
    if (had?.live === seen && had.details === row.details) return had.out;
    const out = trimForSharing(site, seen, !!row.details);
    trimmed.set(site, { live: seen, details: row.details, out });
    return out;
  };

  return {
    setShare: ({ params, body, req }) => {
      sites.get(params.id);
      return shares.set(params.id, body, req);
    },
    shared: ({ params, req }) => {
      pages.take(countAs(req.ip));
      const row = open(req, params.token);
      shares.countVisit(row, `${countAs(req.ip)} ${req.headers['user-agent'] ?? ''}`);
      return view(row);
    },
    photo: (req, reply) => {
      const { token, photoId } = checkParams(req.params);
      pictures.take(countAs(req.ip));
      const row = open(req, token);
      if (!view(row).site.photos.some((p) => p.id === photoId)) throw notFound('That photo isn’t here. It may have been removed.');
      return photos.send(req, reply, row.site_id, photoId);
    },
  };
}
