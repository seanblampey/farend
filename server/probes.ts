// On-site helpers: small programs on networks this server can't reach, which send back what they find.
import { randomBytes } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { newId } from '../shared/make.ts';
import type { Probe } from '../shared/schema.ts';
import type { Db } from './db.ts';
import type { Handlers } from './http.ts';
import { countAs } from './ip.ts';
import { createLimit } from './limits.ts';
import { Refusal, notFound } from './problems.ts';
import type { Scans } from './scans.ts';
import { sha256 } from './sessions.ts';
import type { SiteStore } from './sites.ts';

const COLUMNS = 'id, name, site_id AS siteId, created_at AS createdAt, last_report_at AS lastReportAt, machine';

export function probeHandlers({ db, sites, scans, now }: { db: Db; sites: SiteStore; scans: Scans; now: () => number }): Pick<Handlers, 'probes' | 'addProbe' | 'removeProbe' | 'probeReport'> & {
  /** Checks the token before a report is read, so a stranger can't make us take in 50 MB. */
  checkToken: (req: FastifyRequest) => void;
} {
  const wrong = createLimit({ most: 20, minutes: 15, now, words: 'Too many tokens that don’t work.' });
  const reports = createLimit({ most: 20, minutes: 10, now, words: 'This helper is reporting too often.' });
  const iso = (): string => new Date(now()).toISOString();

  const whose = (req: FastifyRequest): Probe => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? '';
    const probe = db.get<Probe>(`SELECT ${COLUMNS} FROM probes WHERE token_hash = ?`, sha256(token));
    if (!probe) throw new Refusal(401, 'signed-out', 'Farend doesn’t know this helper. Its token may be mistyped, or the helper may have been removed. Add it again to get a new token.');
    return probe;
  };

  return {
    checkToken: (req) => {
      const from = countAs(req.ip);
      wrong.take(from);
      const probe = whose(req);
      wrong.giveBack(from);
      reports.take(probe.id);
    },
    probes: ({ params }) => {
      sites.get(params.id);
      return db.all(`SELECT ${COLUMNS} FROM probes WHERE site_id = ? ORDER BY name COLLATE NOCASE`, params.id);
    },
    addProbe: ({ params, body }) => {
      sites.get(params.id);
      const token = `far_${randomBytes(32).toString('base64url')}`;
      const probe: Probe = { id: newId('h'), name: body.name, siteId: params.id, createdAt: iso(), lastReportAt: null, machine: '' };
      db.run('INSERT INTO probes (id, site_id, name, token_hash, created_at, machine) VALUES (?, ?, ?, ?, ?, ?)', probe.id, probe.siteId, probe.name, sha256(token), probe.createdAt, '');
      return { probe, token };
    },
    removeProbe: ({ params }) => {
      if (db.run('DELETE FROM probes WHERE id = ? AND site_id = ?', params.probeId, params.id) === 0) throw notFound('That helper has already been removed.');
      return { ok: true };
    },
    probeReport: ({ body, req }) => {
      const probe = whose(req); // looked up again: it may have been removed while the report was arriving
      scans.take(probe.siteId, body);
      db.run('UPDATE probes SET last_report_at = ?, machine = ? WHERE id = ?', iso(), body.vantage.machine, probe.id);
      return { ok: true };
    },
  };
}
