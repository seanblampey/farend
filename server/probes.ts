// On-site helpers: small programs on networks this server can't reach, which send back what they find.
import { randomBytes } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { clean } from '../discovery/names/text.ts';
import { newId } from '../shared/make.ts';
import type { Advice, Probe, ScanReport } from '../shared/schema.ts';
import type { Db } from './db.ts';
import type { Handlers } from './http.ts';
import { createLimit } from './limits.ts';
import { Refusal, notFound } from './problems.ts';
import type { Scans } from './scans.ts';
import { sha256 } from './sessions.ts';
import type { SiteStore } from './sites.ts';

const COLUMNS = 'id, name, site_id AS siteId, created_at AS createdAt, last_report_at AS lastReportAt, machine';

/**
 * What a helper can tell people, by the ids in discovery/fingerprint/advice.ts. The words are ours, because the computer it runs on
 * may be somebody else's. Anything else it sends is left out, and so is asking a UniFi console, which a helper has no login for.
 */
const ADVICE = new Map(Object.entries<[tone: Advice['tone'], title: string, text: string]>({
  'inside-docker': ['warning', 'The helper can only see inside Docker', 'It is running in a container with a small network of its own, so most of what is around its computer is out of sight. Start it with host networking (--network host). On a Mac or a Windows PC, run it without Docker instead.'],
  'inside-wsl': ['warning', 'The helper can only see inside WSL', 'It is running in the Linux part of a Windows computer, which has a small network of its own, so most of what is around that computer is out of sight. Run it in Windows itself instead.'],
  'nobody-answered': ['warning', 'Nobody answered the helper', 'It called every address and heard nothing. Check that its computer is connected to the network you mean. Guest networks and some Wi-Fi keep devices apart, so try a cable or the main Wi-Fi. If that network is reached through a router or a VPN, that may not be letting it in.'],
  'this-computer': ['info', 'The helper only looked at its own computer', 'Addresses that start with 127 never leave the computer. Start it again with one of the networks there after --targets.'],
  'only-the-router': ['tip', 'Only the router answered the helper', 'Guest networks and some Wi-Fi keep devices apart, so they can’t see each other. If there should be more there, connect the helper’s computer with a cable or to the main Wi-Fi.'],
  'could-not-ask': ['warning', 'Some equipment couldn’t be asked', 'A switch answered the helper, but didn’t say everything about its ports. The helper asks again each time it looks.'],
  'made-up-address': ['warning', 'Nothing there is handing out addresses', 'The helper’s computer made up its own address, because no router gave it one. Check that the router there is on and the cable to it is in. Until then only devices that did the same can be seen.'],
  'no-router': ['info', 'No router that the helper knows of', 'Its computer has no way out through that network, so Farend can’t tell which device there is the router. That is normal for a network kept separate, such as one only for cameras. If you expected a way out, check the cable to the router.'],
  'ask-the-switches': ['tip', 'The switches there can tell you more', 'The helper doesn’t have the logins saved in Farend. It can only ask a switch what is plugged in if the switch answers to the SNMP community “public”.'],
  'no-switch': ['info', 'No switch showed itself', 'Simple switches can’t be seen on a network, so Farend can’t tell what is plugged into them. Add yours to the rack by hand and match each cable as you trace it.'],
  'answers-for-others': ['info', 'Something answers for addresses nobody is using', 'Those addresses were left out. Some routers do this on purpose and call it proxy ARP. A device that ignores every kind of call could be hidden among them.'],
  'many-addresses': ['info', 'One device has a great many addresses', 'Only the first 64 are listed with it.'],
  'turned-away': ['info', 'A firewall answered for everybody', 'Something on the way turned down calls itself, whether or not a device is there, so those addresses were left out. Only devices that answered in some other way are listed.'],
  'from-a-distance': ['info', 'Hardware addresses can’t be seen from there', 'The helper reaches some or all of that network through a router or a VPN. That hides hardware addresses, and devices that ignore every call. For the full picture, run a helper on a computer on that network.'],
  'no-ping': ['info', 'The helper’s computer isn’t able to ping', 'It knocked on a few common doors instead. Devices beyond the router that keep those closed may be missing.'],
  'made-up-hardware': ['info', 'Some phones may show up as new one day', 'Many of the devices there use a made-up hardware address, as phones and laptops do for privacy. Most keep the same one on each network. One that changes it will look like a new device.'],
  'smaller-next-time': ['tip', 'The helper could be much quicker', 'Everything that answered is in a small part of what it looks at. Start it with just that part after --targets.'],
}));

export function probeHandlers({ db, sites, scans, now }: { db: Db; sites: SiteStore; scans: Scans; now: () => number }): Pick<Handlers, 'probes' | 'addProbe' | 'removeProbe' | 'probeReport'> & {
  /** Checks the token before a report is read, so a stranger can't make us take in 50 MB. */
  checkToken: (req: FastifyRequest) => void;
} {
  const reports = createLimit({ most: 20, minutes: 10, now, words: 'This helper is reporting too often.' });
  const iso = (): string => new Date(now()).toISOString();

  const whose = (req: FastifyRequest): Probe => {
    const token = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? '';
    const probe = db.get<Probe>(`SELECT ${COLUMNS} FROM probes WHERE token_hash = ?`, sha256(token));
    if (!probe) throw new Refusal(401, 'signed-out', 'Farend doesn’t know this helper. Its token may be mistyped, or the helper may have been removed. Add it again to get a new token.');
    return probe;
  };

  return {
    checkToken: (req) => reports.take(whose(req).id),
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
      const report = tidy(body, Date.parse(sites.get(probe.siteId).createdAt), now());
      scans.take(probe.siteId, report);
      db.run('UPDATE probes SET last_report_at = ?, machine = ? WHERE id = ?', iso(), report.vantage.machine, probe.id);
      return { ok: true };
    },
  };
}

/** A helper sends each report as soon as it is finished, so if it seems much older or newer than this, its computer has the wrong time. */
const MOST_LATE = 15 * 60_000;

/**
 * Our own scanner tidies everything it hears. This does the same to a whole report, whatever is in it, puts its dates right when the
 * helper's clock is wrong, and holds them to the time since the site began. A report can fill much of the memory, so it is tidied where it is.
 */
function tidy(report: ScanReport, from: number, to: number): ScanReport {
  const behind = to - Date.parse(report.finishedAt);
  const wrong = Math.abs(behind) > MOST_LATE ? behind : 0;
  const neat = (text: string): string => {
    const at = /^\d{4}-\d\d-\d\dT.*Z$/.test(text) ? Date.parse(text) + wrong : NaN;
    return Number.isNaN(at) ? clean(text, text.length) : new Date(Math.min(to, Math.max(from, at))).toISOString();
  };
  const walk = (x: Record<string, unknown>): void => {
    for (const [k, v] of Object.entries(x)) {
      if (typeof v === 'string') x[k] = neat(v);
      else if (v && typeof v === 'object') walk(v as Record<string, unknown>);
    }
  };
  walk(report);
  const advice = report.advice.flatMap(({ id }): Advice[] => {
    const words = ADVICE.get(id.replace(/-\d+$/, '')); // some come more than once and are numbered
    return words ? [{ id, tone: words[0], title: words[1], text: words[2] }] : [];
  });
  return { ...report, advice };
}
