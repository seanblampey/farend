// What someone with only the code from a label may see. It is built up from nothing, field by field, so anything added to a
// site later stays private until somebody decides otherwise.
//
// Something hidden on the network page isn't mentioned at all. Switches spell its name their own way, and people type it
// wherever they like, so every piece of text is searched for it.
import { matchHosts, portLive } from '../shared/live.ts';
import { hostNames, plainIp, plainName } from '../shared/live/names.ts';
import { lookup, portsOf, templateOf } from '../shared/lookup.ts';
import { tidyMac } from '../shared/make.ts';
import type { Cable, CableEnd, Device, Host, Neighbour, Photo, Place, PortNote, Site, SiteLive, SwitchPort, SwitchView, Template } from '../shared/schema.ts';
import { DEVICE_KINDS } from '../shared/words.ts';
import { sha256 } from './sessions.ts';

type Both = { site: Site; live: SiteLive };

/** `details` adds addresses, network names, photos and devices nobody has written down. Everything else private is never shared. */
export function trimForSharing(site: Site, live: SiteLive, details: boolean): Both {
  const secrets = secretsOf(site, live, details);
  const told = trimSite(site, details, secrets);
  const shared = { site: told, live: trimLive({ site, live }, told, details, secrets) };
  return { ...shared, live: withoutFalseAlarms(shared, { site, live }) };
}

/**
 * A link can look slower than it should be only because the page isn't told that something slow is plugged in there.
 * Its speed is left out as well, so that a light is never orange here and green for everyone who has signed in.
 */
function withoutFalseAlarms({ site, live }: Both, real: Both): SiteLive {
  const switches = new Set(live.switches.map((v) => v.hostKey)); // one that is in the record goes by its device's id here
  const alarms = new Set<SwitchPort>();
  for (const d of site.devices) {
    if (!switches.has(d.id)) continue;
    for (const portId of portsOf(templateOf(site, d)).keys()) {
      const { slow, port } = portLive(site, live, d.id, portId);
      if (slow && port && !portLive(real.site, real.live, d.id, portId).slow) alarms.add(port);
    }
  }
  if (!alarms.size) return live;
  return { ...live, switches: live.switches.map((v) => ({ ...v, ports: v.ports.map((p) => (alarms.has(p) ? { ...p, speed: null } : p)) })) };
}

/* ------------------------------------------------------------------ what gives a hidden thing away */

type Secrets = {
  /** Host keys. */
  keys: Set<string>;
  macs: Set<string>;
  ips: Set<string>;
  /** Names and addresses, down to their letters and numbers. */
  words: Set<string>;
  /** The text, or '' when something hidden is mentioned in it. */
  say: (text: string) => string;
  /** The text without any address in it, unless those are shared. */
  bare: (text: string) => string;
};

const wordsIn = (text: string): string[] => text.toLowerCase().normalize('NFKD').match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Which of these names are in a piece of text, however it is written. A name starts where a word does, and only a long one may
 * stop halfway: 'safe-room-cam' is in 'Safe room camera', but 'bar' isn't in 'Barrel room', nor 'till-1' in 'Till 12'.
 */
function namesIn(text: string, names: Set<string>): string[] {
  const words = names.size ? wordsIn(text) : [];
  return words.flatMap((_, i) => {
    const found: string[] = [];
    let before = '';
    for (const word of words.slice(i)) {
      for (let n = 1; n <= word.length; n++) {
        const name = before + word.slice(0, n);
        const isCutOff = n < word.length && (name.length < 6 || /^\d\d$/.test(word.slice(n - 1, n + 1)));
        if (names.has(name) && !isCutOff) found.push(name);
      }
      before += word;
    }
    return found;
  });
}

function secretsOf(site: Site, live: SiteLive, details: boolean): Secrets {
  const keys = new Set(live.hidden);
  const hosts = live.hosts.filter((h) => keys.has(h.key));
  const macs = new Set([...hosts.map((h) => h.mac), ...live.hidden.map(tidyMac)].filter(Boolean)); // its key stays when it hasn't been seen for weeks
  const ips = hosts.flatMap((h) => h.ips);
  const words = new Set([...hosts.flatMap((h) => [...hostNames(h)]), ...[...macs, ...ips].map((x) => wordsIn(x).join(''))]);
  // A name that is on the page anyway gives nothing away, such as the name of a room, or of something else that is in the record.
  const { device } = matchHosts(site, live);
  const onThePage = words.size === 0 ? [] : [
    site.name, site.code, ...site.rooms.map((r) => r.name), ...site.racks.map((r) => r.name), ...Object.values(site.templates).map((t) => `${t.maker} ${t.model}`),
    ...site.devices.flatMap((d) => [d.name, details ? d.hostname : '']),
    ...live.hosts.filter((h) => device.has(h.key) && !keys.has(h.key)).flatMap((h) => [h.name, ...h.names.map((n) => n.name)]),
  ];
  for (const text of onThePage) for (const name of namesIn(text, words)) words.delete(name);
  return {
    keys, macs, ips: new Set(ips.map(plainIp).filter(Boolean)), words, say: (text) => (namesIn(text, words).length ? '' : text), bare: details ? (text) => text : withoutAddresses(site, live),
  };
}

/** Whatever could be an address: 00:00:5e:00:53:04, 0000.5e00.5304, 00005e005304, 10.20.0.30, 10-20-0-30 and 2001:db8::1. */
const MAYBE_ADDRESS = /(?<![\da-f])(?:(?:[\da-f]{2}[:-]){5}[\da-f]{2}|(?:[\da-f]{4}\.){2}[\da-f]{4}|[\da-f]{12})(?![\da-f])|(?<!\d)(?:\d{1,3}[.-]){3}\d{1,3}(?!\d)|(?<![\da-z:])[\da-f]{0,4}(?::[\da-f]{0,4}){2,7}(?![\da-z:])/gi;
/** What only leads up to one, such as 'at' and '(IP:'. */
const LEADS_UP = /^\W*(at|on|ip|mac|address)?\W*$/i;

/**
 * Takes the addresses out of a name. Farend itself calls something without a name 'Battery backup at 10.20.0.30', and nobody who
 * keeps addresses private would expect to find one there. A word with an address in it goes altogether.
 */
function withoutAddresses(site: Site, live: SiteLive): (text: string) => string {
  const squash = (x: string): string => wordsIn(x).join('');
  // Four numbers with dashes or twelve digits in a row are more often something else, so those have to be an address we know.
  const known = new Set([...site.devices.flatMap((d) => [d.ip, d.mac]), ...live.hosts.flatMap((h) => [h.mac, ...h.ips])].map(squash).filter(Boolean));
  const isOne = (x: string): boolean => plainIp(x) !== '' || (/[:.-]/.test(x) && tidyMac(x) !== '') || known.has(squash(x));
  return (text) => {
    const words = text.split(' ');
    const kept: string[] = [];
    for (const word of words) {
      if (!word.match(MAYBE_ADDRESS)?.some(isOne)) kept.push(word);
      else while (kept.length > 0 && LEADS_UP.test(kept.at(-1)!)) kept.pop();
    }
    return kept.length === words.length ? text : kept.join(' ').replace(/[\s,;:([{–—-]+$/, '');
  };
}

/* ------------------------------------------------------------------ the record */

function trimSite(s: Site, details: boolean, { say, bare }: Secrets): Site {
  // A label is on the thing itself, for anyone standing there to read, so it is told as it is.
  const port = (p: PortNote): PortNote => ({ label: say(p.label), vlan: details ? say(p.vlan) : '', note: '', off: p.off });
  const place = (p: Place): Place => (p.type === 'rack' ? { type: p.type, rackId: p.rackId, u: p.u, offset: p.offset, side: p.side } : { type: p.type, roomId: p.roomId, spot: say(bare(p.spot)) });
  const device = (d: Device): Device => ({
    id: d.id, name: bare(d.name) || DEVICE_KINDS[d.kind].one, kind: d.kind, templateId: d.templateId, place: place(d.place), status: d.status,
    ip: details ? d.ip : '', mac: details ? d.mac : '', hostname: details ? d.hostname : '',
    flag: '', serial: '', firmware: '', asset: '', link: '', notes: '', watch: d.watch, // it is what turns a dead link's light red
    ports: Object.fromEntries(Object.entries(d.ports).map(([id, p]) => [id, port(p)] as const).filter(([, p]) => p.label || p.vlan || p.off)),
  });
  const end = (e: CableEnd): CableEnd => (e.type === 'port' ? { type: e.type, deviceId: e.deviceId, portId: e.portId, side: e.side } : { type: e.type, text: say(bare(e.text)) || 'Somewhere else' });
  const cable = (c: Cable): Cable => ({
    id: c.id, a: end(c.a), b: end(c.b), kind: c.kind, color: c.color, label: say(c.label), meters: c.meters, speed: c.speed, watts: c.watts, status: c.status,
    flag: '', notes: '', origin: 'person',
  });
  const template = (t: Template): Template => ({
    id: t.id, maker: t.maker, model: t.model, kind: t.kind, form: t.form, units: t.units, width: t.width, height: t.height, depth: t.depth, finish: t.finish, groups: t.groups, drives: t.drives, source: '', custom: t.custom,
  });
  // Photos show serial numbers, sticky notes and whoever was in the room, so they count as details.
  const photo = (p: Photo): Photo => ({ id: p.id, on: p.on, caption: say(p.caption), width: p.width, height: p.height, takenAt: p.takenAt, by: '' });
  return {
    id: s.id, schema: s.schema, version: s.version, name: bare(s.name) || 'This network', code: s.code, address: details ? s.address : '', notes: '',
    createdAt: s.createdAt, updatedAt: s.updatedAt,
    rooms: s.rooms.map((r) => ({ id: r.id, name: bare(r.name) || 'Room' })),
    racks: s.racks.map((r) => ({ id: r.id, name: bare(r.name) || 'Rack', roomId: r.roomId, kind: r.kind, units: r.units, inches: r.inches, depth: r.depth, order: r.order, notes: '' })),
    templates: Object.fromEntries(Object.entries(s.templates).map(([id, t]) => [id, template(t)])),
    devices: s.devices.map(device), cables: s.cables.map(cable), photos: details ? s.photos.map(photo) : [],
  };
}

/* ------------------------------------------------------------------ what the network says */

/** The words in the names switches give their own ports, such as 'Gi1/0/17', 'ether5' and 'Slot: 0 Port: 17 Gigabit - Level'. Any other word is somebody's own. */
const PORT_WORD = /^(\p{L}|port|unit|slot|level|\w*(ethernet|gige|gigabit)|eth|ether|et|fa|fe|gi|ge|mge|xge|te|ten|tw|twe|xe|xle|fo|hu|swp|igb|igc|q?sfp(plus)?|lan|wan|dmz|internal|ha|mgmt|management)$/u;
const isUsualName = (name: string): boolean => (name.toLowerCase().match(/\p{L}+/gu) ?? []).every((word) => PORT_WORD.test(word));

/** `told` is the record as they are given it. */
function trimLive({ site, live }: Both, told: Site, details: boolean, { keys: hidden, macs, ips, words, say, bare }: Secrets): SiteLive {
  const recorded = matchHosts(site, live).device;
  const { device } = lookup(told);
  const shown = live.hosts.filter((h) => recorded.has(h.key) || (details && !hidden.has(h.key)));
  /** What was hidden before it was written down still answers or doesn't, but whatever else the network said about it stays hidden. */
  const inFull = (k: string): boolean => details && !hidden.has(k);
  // The usual keys are made from hardware and IP addresses, so each is swapped for the device's id in the record. Something that
  // isn't in the record gets one made from its key. It stays the same from visit to visit, so a link never opens another device.
  const taken = new Set<string>();
  const madeUp = (k: string): string => {
    for (let n = 0; ; n++) {
      const id = `h${sha256(n ? `${k} ${n}` : k).slice(0, 10)}`;
      if (!device.has(id) && !taken.has(id)) { taken.add(id); return id; }
    }
  };
  const keys = new Map(shown.map((h) => [h.key, recorded.get(h.key) ?? madeUp(h.key)]));
  const key = (k: string): string => keys.get(k) ?? '';
  const known = (k: string): Device | undefined => device.get(recorded.get(k) ?? '');
  const isSecret = (name: string): boolean => words.has(plainName(name));
  /** The name in the record stands in for one that isn't shared. */
  const called = (k: string, name: string): string => (inFull(k) && !isSecret(name) ? name : known(k)?.name ?? '');

  const host = (h: Host): Host => {
    const [all, isHidden] = [inFull(h.key), hidden.has(h.key)];
    return {
      key: key(h.key), name: called(h.key, h.name), kind: isHidden ? known(h.key)!.kind : h.kind, confidence: isHidden ? 1 : h.confidence, online: h.online,
      mac: all ? h.mac : '', ips: all ? h.ips : [], names: all ? h.names.filter((x) => !isSecret(x.name)).map((x) => ({ source: x.source, name: x.name })) : [], maker: all ? h.maker : '', model: all ? h.model : '',
      system: '', because: [], services: [], link: '', rtt: null, privateMac: !isHidden && h.privateMac, wifiVia: isHidden || hidden.has(h.wifiVia) ? '' : key(h.wifiVia), firstSeen: h.firstSeen, lastSeen: h.lastSeen,
    };
  };

  const leadsToHidden = new Set(live.links.filter((l) => hidden.has(l.hostKey)).map((l) => `${l.switchKey}/${l.portIndex}`));
  const isIt = (x: Neighbour): boolean => macs.has(x.mac) || ips.has(plainIp(x.ip)) || isSecret(x.name);
  /** Whether a port belongs to something hidden, or has it on the end. All that is told then is what its light needs. */
  const isSilent = (v: SwitchView, p: SwitchPort): boolean =>
    hidden.has(v.hostKey) || leadsToHidden.has(`${v.hostKey}/${p.index}`) || (p.neighbour !== null && isIt(p.neighbour)) || (p.macs.length > 0 && p.macs.every((m) => macs.has(m)));
  const port = (v: SwitchView, p: SwitchPort): SwitchPort => {
    const silent = isSilent(v, p);
    const all = details && !silent;
    const far = all ? p.neighbour : null;
    return {
      index: p.index, name: silent && !isUsualName(p.name) ? '' : say(bare(p.name)), number: p.number, kind: p.kind, up: p.up, enabled: p.enabled, speed: p.speed, maxSpeed: p.maxSpeed, watts: p.watts, poe: p.poe,
      alias: all ? say(p.alias) : '', vlan: all ? say(p.vlan) : '', macs: all ? p.macs.filter((m) => !macs.has(m)) : [],
      neighbour: far && { source: far.source, name: far.name, port: say(far.port), mac: far.mac, ip: far.ip, about: '' }, errors: null,
    };
  };
  const view = (v: SwitchView): SwitchView => ({
    hostKey: key(v.hostKey), name: called(v.hostKey, v.name), maker: inFull(v.hostKey) ? v.maker : '', model: inFull(v.hostKey) ? v.model : '', serial: '', firmware: '',
    source: v.source, ports: v.ports.map((p) => port(v, p)), readAt: v.readAt,
  });
  const last = live.lastScan;
  return {
    siteId: site.id,
    hosts: shown.map(host),
    switches: live.switches.filter((v) => keys.has(v.hostKey)).map(view),
    links: live.links.filter((l) => [l.switchKey, l.hostKey].every((k) => keys.has(k) && !hidden.has(k)))
      .map((l) => ({ switchKey: key(l.switchKey), portIndex: l.portIndex, hostKey: key(l.hostKey), farPort: details ? say(l.farPort) : '', confidence: l.confidence, because: '' })),
    lastScan: last && {
      id: last.id, startedAt: last.startedAt, finishedAt: last.finishedAt,
      vantage: { machine: '', networks: [], targets: [] }, stages: last.stages.map((s) => ({ id: s.id, state: s.state, progress: s.progress, note: '' })), advice: [],
    },
    hidden: [], dismissed: [], watch: { on: false, every: 15, request: null },
  };
}
