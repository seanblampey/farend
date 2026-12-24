// Folds a finished scan into what we already knew, without forgetting or inventing anything.
import type { Host, ScanReport, SeenLink, SiteLive, SwitchView } from '../schema.ts';
import { plainIp } from './names.ts';
import { covering } from './targets.ts';

const KEEP_PASSERS_BY = 14 * 24 * 60 * 60 * 1000;
const MOST_IPS = 64; // the most the data shape allows
/** Real networks have two or three addresses to a device. Past this many, only the first few of each are kept, because they are compared again and again. */
const MOST_ADDRESSES = 100_000;
const FEW = 4;
/** The most that is kept about one site. A place with 5,000 devices and 300 switches that hear them all needs about 35 million characters. */
const MOST_HOSTS = 20_000;
const MOST_TEXT = 48_000_000; // once it is written out, with what the switches among them said
const isSix = (ip: string): boolean => ip.includes(':');
/** An address that can be asked for by number, unlike the ones gear makes up when nobody gives it one. */
const isEveryday = (ip: string): boolean => !isSix(ip) && !ip.startsWith('169.254.');

function withFewer(hosts: Host[]): Host[] {
  let room = MOST_ADDRESSES;
  return hosts.map((h) => { room -= h.ips.length; return room >= 0 || h.ips.length <= FEW ? h : { ...h, ips: h.ips.slice(0, FEW) }; });
}

/** Puts the hosts in a report beside the ones we knew. The same thing can have been known by its IP address alone, or be seen that way now. */
function pairUp(live: SiteLive, report: ScanReport): { known: Map<string, Host>; seen: Map<string, Host[]>; renamed: Map<string, string> } {
  const known = new Map(live.hosts.map((h) => [h.key, h]));
  const reported = new Set(report.hosts.map((h) => h.key));
  const holding = (hosts: Host[]): Map<string, Host> => new Map(hosts.flatMap((h) => h.ips.map((ip) => [plainIp(ip), h] as const)).filter(([ip]) => ip !== ''));
  const nameless = holding(live.hosts.filter((h) => !h.mac && !reported.has(h.key)));
  const byIp = holding([...live.hosts].filter((h) => h.mac && !reported.has(h.key)).sort((a, b) => Number(a.online) - Number(b.online) || Date.parse(a.lastSeen) - Date.parse(b.lastSeen)));

  const renamed = new Map<string, string>();
  const seen = new Map<string, Host[]>();
  for (const h of report.hosts) {
    const ips = h.ips.map(plainIp);
    let key = h.key;
    if (h.mac) {
      for (const ip of ips) {
        const was = nameless.get(ip);
        if (!was || renamed.has(was.key)) continue;
        renamed.set(was.key, key);
        if (!known.has(key)) known.set(key, was);
      }
    } else {
      const same = ips.map((ip) => byIp.get(ip)).find((x) => x !== undefined);
      if (same) { key = same.key; renamed.set(h.key, key); }
    }
    const list = seen.get(key);
    if (list) list.push(h); else seen.set(key, [h]);
  }
  for (const key of renamed.keys()) known.delete(key);
  return { known, seen, renamed };
}

type Asked = { covered: (ip: string) => boolean; services: boolean; switches: boolean };

/** What we know now about something this scan saw. A quicker look may learn less, so blanks never wipe out what we had. */
function refresh(old: Host | undefined, key: string, [now, ...more]: Host[], asked: Asked): Host {
  const ips = [now, ...more].flatMap((h) => h.ips);
  if (!old) return { ...now, key, ips: [...new Set(ips)].slice(0, MOST_IPS) };
  const stillHas = old.ips.filter((ip) => (isSix(ip) ? !ips.some(isSix) : isEveryday(ip) && !asked.covered(ip)));
  const knowsKind = now.kind !== 'other' || old.kind === 'other';
  const { kind, confidence, because } = knowsKind ? now : old;
  return {
    ...now, key, mac: now.mac || old.mac, privateMac: now.mac ? now.privateMac : old.privateMac,
    ips: [...new Set([...ips, ...stillHas])].slice(0, MOST_IPS),
    name: now.name || old.name, names: now.names.length ? now.names : old.names,
    maker: now.maker || old.maker, model: now.model || old.model, system: now.system || old.system, link: now.link || old.link,
    kind, confidence, because,
    services: asked.services ? now.services : old.services,
    wifiVia: now.wifiVia || (asked.switches ? '' : old.wifiVia),
    firstSeen: old.firstSeen,
    lastSeen: now.online || Date.parse(now.lastSeen) > Date.parse(old.lastSeen) ? now.lastSeen : old.lastSeen,
  };
}

/** Everything this scan saw stays. Of the rest, whatever has been quiet longest goes when there is more than a site can hold. */
function whoStays(hosts: Host[], seen: Map<string, Host[]>, switches: SwitchView[], links: SeenLink[]): Set<string> {
  const about = new Map<string, unknown[]>(hosts.map((h) => [h.key, [h]]));
  for (const v of switches) about.get(v.hostKey)?.push(v);
  for (const k of links) about.get(k.switchKey)?.push(k);
  const isSeen = (h: Host): number => Number(seen.has(h.key));
  const newestFirst = [...hosts].sort((a, b) => isSeen(b) - isSeen(a) || Date.parse(b.lastSeen) - Date.parse(a.lastSeen));
  let room = MOST_TEXT;
  return new Set(newestFirst.map((h) => h.key).filter((k, i) => {
    room -= JSON.stringify(about.get(k)).length;
    return seen.has(k) || (i < MOST_HOSTS && room >= 0);
  }));
}

/** Folds a finished scan into what we already knew: keeps first-seen dates, marks the silent as offline. */
export function mergeScan(live: SiteLive, said: ScanReport): SiteLive {
  const report = { ...said, hosts: withFewer(said.hosts) };
  const { hosts: _h, switches: _s, links: _l, ...lastScan } = report;
  const { known, seen, renamed } = pairUp(live, report);
  const covered = covering(report.vantage.targets);
  const asked: Asked = { covered, services: report.stages.some((s) => s.id === 'services' && s.state === 'done'), switches: report.switches.length > 0 };

  // Something with no everyday address can't be found in a list of targets, but it was due to show up if this scan went everywhere the last one did.
  const sameGround = live.lastScan !== null && live.lastScan.vantage.targets.every((t) => report.vantage.targets.includes(t));
  const wasAsked = (h: Host): boolean => {
    if (h.ips.some(covered)) return true;
    return !h.ips.some(isEveryday) && sameGround && (h.ips.length > 0 || asked.switches);
  };

  const key = (k: string): string => renamed.get(k) ?? k;
  const all = new Map<string, Host>();
  for (const [k, h] of known) if (!seen.has(k)) all.set(k, h.online && wasAsked(h) ? { ...h, online: false } : h);
  for (const [k, list] of seen) all.set(k, refresh(known.get(k), k, list, asked));
  const tooOld = Date.parse(report.finishedAt) - KEEP_PASSERS_BY;
  const order = [...new Set([...known.keys(), ...seen.keys()])];
  const found = order.map((k) => all.get(k)).filter((h): h is Host => h !== undefined && !(h.privateMac && Date.parse(h.lastSeen) < tooOld))
    .map((h) => (h.wifiVia && renamed.has(h.wifiVia) ? { ...h, wifiVia: key(h.wifiVia) } : h));

  const hostOf = new Map(found.map((h) => [h.key, h]));
  const rename = (v: SwitchView): SwitchView => (renamed.has(v.hostKey) ? { ...v, hostKey: key(v.hostKey) } : v);
  const renameLink = (k: SeenLink): SeenLink => (renamed.has(k.switchKey) || renamed.has(k.hostKey) ? { ...k, switchKey: key(k.switchKey), hostKey: key(k.hostKey) } : k);
  const answered = new Set(report.switches.map((v) => key(v.hostKey)));
  // Without logins no switch was asked, so what they said last time still stands. Otherwise only the ones out of reach keep theirs.
  const kept = live.switches.map(rename).filter((v) => {
    const h = hostOf.get(v.hostKey);
    return h && !answered.has(v.hostKey) && (!asked.switches || !wasAsked(h));
  });
  const keptKeys = new Set(kept.map((v) => v.hostKey));
  const switches = [...report.switches.map((v) => ({ ...rename(v), readAt: report.finishedAt })), ...kept];
  const links = [...report.links.map(renameLink), ...live.links.map(renameLink).filter((k) => keptKeys.has(k.switchKey))];
  const here = whoStays(found, seen, switches, links);

  return {
    ...live, hosts: withFewer(found.filter((h) => here.has(h.key))), lastScan,
    switches: switches.filter((v) => here.has(v.hostKey)),
    links: links.filter((k) => here.has(k.switchKey) && here.has(k.hostKey)),
    hidden: [...new Set(live.hidden.map(key))],
    // Ids of suggestions have host keys in them, so a 'no' has to follow the host to its new key.
    dismissed: renamed.size ? [...new Set(live.dismissed.map((id) => id.split(':').map(key).join(':')))] : live.dismissed,
  };
}
