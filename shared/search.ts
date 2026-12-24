// Finds anything in a site by name, label, address or port.
// The words of a site are gathered once per version and remembered, so each key press only takes a few milliseconds.
import { portsOf, type PortInfo } from './faceplate.ts';
import { portLight } from './light.ts';
import { hostTitle, mainIp, modelWords, plainIp } from './live/names.ts';
import { bareJack, matchHosts } from './live.ts';
import { describeEnd, isPanel, lookup, templateOf, whereIs } from './lookup.ts';
import { tidyMac } from './make.ts';
import type { Cable, Device, Rack, SearchHit, Site, SiteLive } from './schema.ts';
import { farEnd, networkMap, wholeRun, type Run } from './trace.ts';
import { CABLE_KINDS, DEVICE_KINDS, PORT_KINDS, RACK_KINDS, capital, count, isUsualJacket, jacketName, takesPower } from './words.ts';

/* ------------------------------------------------------------------ addresses */

/** The one short spelling of an IP address, so '2001:DB8:0::1' and '2001:db8::1' are the same. '' when it isn't a whole one. */
function tidyIp(raw: string): string {
  const s = plainIp(raw);
  if (!s.includes(':')) return s;
  const short = new URL(`http://[${s}]`).hostname.slice(1, -1);
  const [, high, low] = /^::ffff:(\w+):(\w+)$/.exec(short) ?? []; // an IPv4 address in IPv6 clothes
  return low ? [high, low].flatMap((x) => [parseInt(x, 16) >> 8, parseInt(x, 16) & 255]).join('.') : short;
}

/** Part of a hardware address, in the ways they are printed: 53:1b, 53-1b, 5e00.531b, 5e00-531b, 00005e-0053, 00 00 5e and 00531b. */
const PART = /^(?:[0-9a-f]{1,2}(?:[:-][0-9a-f]{0,2})+|[0-9a-f]{4}(?:[.-][0-9a-f]{0,4}){1,2}|[0-9a-f]{4}(?: [0-9a-f]{1,4}){1,2}|[0-9a-f]{6}[ -][0-9a-f]{0,6}|[0-9a-f]{2}(?: [0-9a-f]{1,2}){2,5}|[0-9a-f]{4,12})$/;

/** The digits of a hardware address, or of part of one. '…:53:1' can be short for '…:53:01' or on its way to '…:53:1b', so that gives both. */
function hexOf(typed: string): Pick<Query, 'hex' | 'hexSure'> {
  const whole = tidyMac(typed).replaceAll(':', '');
  // '0:c:29' is short for '00:0c:29'. The last part may still be half typed.
  const part = PART.test(typed) ? typed.split(/[:-]/).map((x, i, parts) => (i < parts.length - 1 ? x.padStart(2, '0') : x)).join('').replace(/[. ]/g, '') : '';
  const least = typed.includes(':') ? 3 : typed.includes(' ') ? 6 : 4;
  // Labels can look like 'A101-0203' and 'CAFE 12', so in fours or with spaces it has to be a whole one.
  const isPlain = /^[0-9a-f]{1,2}[:-]|[:.]/.test(typed) || (/^\w+$/.test(typed) && /\d/.test(typed) && /[a-f]/.test(typed));
  return { hex: [...new Set([whole, part.length < least ? '' : part])].filter(Boolean), hexSure: whole !== '' || isPlain };
}

/** Where these digits are in a hardware address, lined up with its pairs. The last such place, because the end is what people read out. -1 when there is none. */
function placeIn(mac: string, hex: string): number {
  const digits = mac.replaceAll(':', '');
  let at = digits.lastIndexOf(hex);
  while (at > 0 && at % 2) at = digits.lastIndexOf(hex, at - 1);
  return at % 2 ? -1 : at;
}

/** Whatever might be a whole address with other words around it: IPv4 with or without a port, a hardware address with anything or nothing between its pairs, and IPv6. */
const ADDRESS = /(?<![\w.:-])(?:\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?|[0-9a-f]{2}(?:[ .:-]?[0-9a-f]{2}){5}|[0-9a-f]{1,2}(?:[:-][0-9a-f]{1,2}){5}|(?:[0-9a-f]{0,4}:){2,8}(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f]{0,4}))(?![\w:-]|\.\w)/gi;

/** The first whole address in what somebody typed, or ''. */
function addressIn(typed: string): string {
  for (const [found] of typed.matchAll(ADDRESS)) {
    const address = found.replace(/^([\d.]+):\d+$/, '$1');
    if (/^\d[\d ]* \d+$/.test(address)) continue; // '2024 2025 2026' is only some numbers
    if (tidyMac(address) || plainIp(address)) return address;
  }
  return '';
}

/* ------------------------------------------------------------------ words */

/** The same thing however it is typed: 'Manager’s PC' is 'managers pc', 'A-017' is 'a 17' and 'SFP+ 1' is 'sfp 1'. */
const plain = (s: string): string => s.normalize('NFKD').toLowerCase().replace(/[\p{M}'’‘`]/gu, '')
  .replace(/\p{L}(?=\p{N})|\p{N}(?=\p{L})/gu, '$& ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  .replace(/\b0+(?=\d)/g, '').replace(/\bfiber/g, 'fibre').replace(/\bwi fi\b/g, 'wifi');
const isNumber = (s: string | undefined): boolean => !!s && /^\d+$/.test(s);

/** Short names people use, and what Farend calls the same thing. */
const SHORT = new Map(Object.entries({
  ap: ['access point'], wap: ['access point'], wireless: ['wifi'], sw: ['switch'], fw: ['firewall'], gw: ['router', 'firewall'], gateway: ['router', 'firewall'],
  pp: ['patch panel'], nvr: ['recorder'], dvr: ['recorder'], cctv: ['camera'], ups: ['battery backup'], pdu: ['power strip'], nas: ['storage'],
  pc: ['computer'], desktop: ['computer'], pos: ['till'], eftpos: ['till'], register: ['till'], telly: ['tv'], television: ['tv'],
  modem: ['internet box'], nbn: ['internet box'], ont: ['internet box'], ntd: ['internet box'], lead: ['cable'], cabinet: ['rack'],
}));
const PORT_WORDS = new Set(['port', 'jack', 'socket']);
const FILLER = new Set(['the', 'on', 'in', 'at', 'to', 'for', 'of', 'and', 'from', 'by', 'is', 'what', 'whats', 'which', 'where']);

type Word = { text: string; any: string[]; /** Typed straight after 'port', so it must be the port. */ port: boolean };
type Query = {
  /** What was typed in one piece, and the same with short names written out. */
  phrases: string[];
  words: Word[];
  /** The same words, and 'port' itself when it was typed. */
  all: Word[];
  ip: string;
  /** The digits of a hardware address or part of one, or nothing. */
  hex: string[];
  /** False when the digits could just as easily be a word or a number. */
  hexSure: boolean;
  /** Take what answers part of the question. Only once nothing answers all of it. */
  settle: boolean;
};

const word = (text: string, port = false): Word => ({ text, any: [text, ...(SHORT.get(text) ?? [])], port });

function phrasesOf(words: Word[]): string[] {
  let out = [''];
  for (const w of words) out = out.flatMap((p) => w.any.map((a) => `${p} ${a}`.trim())).slice(0, 8);
  return out;
}

function parse(text: string): Query | null {
  const typed = text.trim().toLowerCase().slice(0, 200).replace(/^https?:\/\/([^/\s:]+).*$/, '$1');
  const tokens = plain(typed).split(' ').filter(Boolean).slice(0, 12);
  if (!tokens.length) return null;
  const saysPort = (i: number): boolean => PORT_WORDS.has(tokens[i]) || (i > 0 && tokens[i] === 'p' && isNumber(tokens[i + 1]));
  let all: Word[] = [];
  tokens.forEach((t, i) => {
    if (saysPort(i)) all.push(word('port'));
    // 'port 17' and 'port wan 1'
    else if (!FILLER.has(t)) all.push(word(t, saysPort(i - 1) || (saysPort(i - 2) && isNumber(t) && !isNumber(tokens[i - 1]))));
  });
  let words = all.filter((w) => w.text !== 'port');
  if (!words.length) words = all = tokens.map((t) => word(t));
  return {
    phrases: [...new Set([tokens.join(' '), ...phrasesOf(all)])], words, all,
    ip: tidyIp(typed) || (/^[0-9a-f]*[.:][0-9a-f.:]*$/.test(typed) ? typed.replace(/(?<=^|:)0+(?=[0-9a-f])/g, '') : ''),
    ...hexOf(typed), settle: false,
  };
}

/** 3 for a whole word, 2 for the start of one, 1 for a loose match, 0 for none. Numbers must match whole: 1 is not 17. */
function fit(text: string, w: Word, alone = false): 0 | 1 | 2 | 3 {
  let best: 0 | 1 | 2 = 0;
  for (const a of w.any) {
    if (!text.includes(a)) continue;
    if (text.includes(` ${a} `)) return 3;
    const starts = (a.length > 1 || alone) && text.includes(` ${a}`);
    if (isNumber(a)) { if (starts && !best) best = 1; } else if (starts) best = 2; else if (!best && a.length > 2) best = 1;
  }
  return best;
}

/* ------------------------------------------------------------------ what there is to find */

/** Points for a loose match, the start of a word and a whole word, by where the words came from. */
const POINTS = { name: [0, 200, 600, 700], code: [0, 180, 580, 680], about: [0, 120, 400, 450], note: [0, 100, 220, 250] } as const;
type Worth = keyof typeof POINTS;
type Field = {
  worth: Worth;
  text: string;
  /** Said when this is why something was found. null when the answer shows it anyway. */
  why: string | null;
  /** For notes: the full text, to show the piece that matched. */
  long: string;
};
type Detail = (live: SiteLive | null) => string;
type Doc = {
  type: SearchHit['type']; id: string; portId: string; title: string;
  /** Worked out only for the few that are shown, with what the network knows by then. */
  detail: Detail;
  fields: Field[];
  /** Each as it was written down, in its short spelling, and with every nought for people who type the whole thing. */
  ips: { ip: string; short: string; long: string }[];
  macs: string[];
  everything: string;
  order: number;
};
type Gear = { device: Device; name: string; about: string; ports: Map<string, PortInfo[]>; order: number };
type Index = { docs: Doc[]; gear: Gear[]; words: Set<string> | null };

const field = (worth: Worth, raw: string, why: string | null = null): Field => ({ worth, text: ` ${plain(raw)} `, why, long: worth === 'note' ? raw : '' });

function doc(type: Doc['type'], id: string, title: string, detail: Detail, fields: Field[], more: { portId?: string; ips?: string[]; macs?: string[] } = {}): Doc {
  const used = fields.filter((f) => f.text.trim());
  return { type, id, portId: more.portId ?? '', title, detail, fields: used, ips: (more.ips ?? []).map((ip) => ({ ip, short: tidyIp(ip) || ip.toLowerCase(), long: plainIp(ip) })), macs: (more.macs ?? []).filter(Boolean), everything: used.map((f) => f.text).join(''), order: 0 };
}

/** So that 'flagged' finds everything that is, along with the reason somebody gave. */
const flagFields = ({ status, flag }: Device | Cable): Field[] => [
  field('about', status === 'flagged' ? 'flagged' : '', flag ? `Flagged: ${flag}` : 'Flagged'), field('note', flag, 'Flagged: '),
];
const sentences = (parts: (string | false | undefined)[]): string => parts.filter(Boolean).join('. ');
const roomName = (site: Site, id: string | null | undefined): string => (id ? lookup(site).room.get(id)?.name ?? '' : '');

function deviceDoc(site: Site, d: Device): Doc {
  const t = templateOf(site, d);
  const kind = DEVICE_KINDS[d.kind].one;
  const model = `${t.maker} ${t.model}`.trim();
  const room = d.place.type === 'rack' ? roomName(site, lookup(site).rack.get(d.place.rackId)?.roomId) : '';
  return doc('device', d.id, d.name, () => whereIs(site, d), [
    field('name', d.name), field('code', d.hostname, `Hostname ${d.hostname}`), field('code', d.serial, `Serial number ${d.serial}`), field('code', d.asset, `Asset tag ${d.asset}`),
    field('about', whereIs(site, d)), field('about', kind, kind), field('about', model, model),
    field('note', room, 'In '), ...flagFields(d), field('note', d.notes, 'Note: '),
  ], { ips: d.ip ? [d.ip] : [], macs: [d.mac] });
}

function rackDoc(site: Site, r: Rack): Doc {
  const room = roomName(site, r.roomId);
  const kind = RACK_KINDS[r.kind].name;
  return doc('rack', r.id, r.name, () => capital([room, room ? kind.toLowerCase() : kind, count(r.units, 'unit')].filter(Boolean).join(', ')), [
    field('name', r.name), field('about', `${room} ${kind} rack`), field('note', r.notes, 'Note: '),
  ]);
}

/** A run of cables from end to end, whichever way it was written down: 'Core switch port 17 to Taproom access point'. */
function describeRun(site: Site, run: Run): string {
  const l = lookup(site);
  const at = (deviceId: string, portId: string): { text: string; depth: number } => {
    const d = l.device.get(deviceId);
    return { text: describeEnd(site, { type: 'port', deviceId, portId, side: 'front' }), depth: isPanel(d) ? Infinity : networkMap(site).depth.get(deviceId) ?? 1e6 };
  };
  const said = (e: { type: 'place' | 'internet'; text: string }) => ({ text: e.type === 'internet' ? `the internet: ${e.text}` : e.text, depth: Infinity });
  const start = run.steps[0];
  const words = start?.type === 'cable' ? [l.cable.get(start.cableId)?.a, l.cable.get(start.cableId)?.b].find((e) => e && e.type !== 'port') : undefined;
  const near = start?.type === 'port' ? at(start.deviceId, start.portId) : words && words.type !== 'port' ? said(words) : { text: 'An unknown port', depth: Infinity };
  if (run.end.type === 'loop') return `${near.text}, round in a circle`;
  const far = run.end.type === 'port' || run.end.type === 'open' ? at(run.end.deviceId, run.end.portId) : said(run.end);
  // The end nearest the internet goes first, so the same run always reads the same way.
  return capital(far.depth < near.depth ? `${far.text} to ${near.text}` : `${near.text} to ${far.text}`);
}

function cableLooks(c: Cable): string {
  const [main, sort] = CABLE_KINDS[c.kind].split(', ');
  const kind = c.kind === 'other' ? '' : sort ? `${sort} ${main.toLowerCase()}` : main.startsWith('Cat') ? main : main.toLowerCase();
  return capital([isUsualJacket(c.color) && jacketName(c.color), kind, 'cable'].filter(Boolean).join(' '));
}

/** One answer for each label on a run. A lead and the wall cable behind it often share a label, and are one thing to the person asking. */
function cableDocs(site: Site): Doc[] {
  const l = lookup(site);
  const seen = new Set<string>();
  return site.cables.flatMap((c) => {
    if (seen.has(c.id)) return [];
    const run = wholeRun(site, { cableId: c.id });
    const cables = run.cables.includes(c.id) ? run.cables.flatMap((id) => l.cable.get(id) ?? []) : [c];
    for (const x of cables) seen.add(x.id);
    const ends = [...new Set(cables.flatMap((x) => [describeEnd(site, x.a), describeEnd(site, x.b)]))].join(', ');
    const labels = [...new Set(cables.map((x) => x.label))].filter(Boolean);
    return (labels.length ? labels : ['']).map((label) => {
      const mine = cables.filter((x) => x.label === label);
      const looks = [...new Set(mine.map(cableLooks))];
      const along = (): string => describeRun(site, run);
      return doc('cable', mine[0].id, label || along(), label ? along : () => `${looks[0]} with no label`, [
        field('name', label), field('about', ends), ...looks.map((x) => field('about', x, label ? x : null)),
        // The one somebody gave a reason for speaks for the others.
        ...[...mine].sort((a, b) => b.flag.length - a.flag.length).flatMap((x) => [...flagFields(x), field('note', x.notes, 'Note: ')]),
      ]);
    });
  });
}

/** 'Core switch port 17', 'Battery backup outlet 3' or 'Core switch power inlet', by what is printed on it: a label somebody gave it is said below. */
function portTitle(site: Site, d: Device, portId: string): string {
  const ports = portsOf(templateOf(site, d));
  const { kind, label } = ports.get(portId) ?? { kind: 'rj45', label: portId };
  if (!takesPower(kind)) return `${d.name} ${kind === 'outlet' ? 'outlet' : 'port'} ${label}`;
  return `${d.name} ${[...ports.values()].filter((p) => takesPower(p.kind)).length > 1 ? label : PORT_KINDS[kind].toLowerCase()}`;
}

function portDetail(site: Site, live: SiteLive | null, d: Device, portId: string): string {
  const note = d.ports[portId];
  const far = farEnd(site, { deviceId: d.id, portId });
  const run = isPanel(d) ? wholeRun(site, { deviceId: d.id, portId }) : far.run;
  const end = far.run.end.type;
  const bare = (): string => {
    const seen = live && !isPanel(d) ? bareJack(site, live, { deviceId: d.id, portId }) : null;
    return seen?.state === 'seen' ? sentences([seen.title, seen.detail.replace(/\.$/, '')]) : portLight(site, live, d.id, portId).words;
  };
  const goes = !run.cables.length ? bare() : isPanel(d) ? describeRun(site, run)
    : end === 'open' ? `${far.title}. ${far.detail}` : `${end === 'port' || end === 'place' ? 'To ' : ''}${[far.title, far.detail].filter(Boolean).join(', ')}`;
  return sentences([note?.label && `Labelled ${note.label}`, note?.off && run.cables.length > 0 && 'Turned off', goes]);
}

/** Ports somebody has written something on. Plain ones are found by their device and number in portsAsked(). */
const notedPorts = (site: Site, d: Device): Doc[] => Object.entries(d.ports).map(([portId, n]) => {
  const title = portTitle(site, d, portId);
  return doc('port', d.id, title, (live) => portDetail(site, live, d, portId), [
    field('name', n.label), field('about', title), field('about', n.vlan && `VLAN ${n.vlan}`, `VLAN ${n.vlan}`), field('note', n.note, 'Note: '),
  ], { portId });
});

function hostDocs(site: Site, live: SiteLive): Doc[] {
  const recorded = matchHosts(site, live).device;
  const hidden = new Set(live.hidden);
  return live.hosts.map((h) => {
    const d = lookup(site).device.get(recorded.get(h.key) ?? '');
    const kind = DEVICE_KINDS[h.kind].one;
    const names = [...new Set([h.name, ...h.names.map((n) => n.name)])];
    const known = { ips: h.ips, macs: [h.mac] };
    const model = modelWords(h.maker, h.model);
    // Already in the record: lead there, even when the network knows it by another name or address.
    if (d) return doc('device', d.id, d.name, () => whereIs(site, d), [
      ...names.map((n) => field('code', n, `Called ${n} on the network`)), field('about', model || h.maker, model ? `Seen on the network as ${model}` : `Made by ${h.maker}`),
    ], known);
    const title = hostTitle(h);
    const address = mainIp(h) || h.mac;
    const detail = [
      h.online ? 'On the network but not in the record' : 'Not in the record and gone quiet', title.includes(address) ? '' : h.online ? address : `last seen at ${address}`,
      title.includes(h.maker) ? '' : `made by ${h.maker}`, hidden.has(h.key) ? 'hidden by someone' : '',
    ].filter(Boolean).join(', ');
    return doc('host', h.key, title, () => detail, [
      field('name', h.name), ...names.slice(1).map((n) => field('code', n, `Also called ${n}`)), field('about', `${kind} ${h.maker} ${h.model} ${h.system}`),
    ], known);
  });
}

const TYPE_ORDER: SearchHit['type'][] = ['rack', 'device', 'port', 'cable', 'host', 'site'];
/** Till 2 comes before Till 10. Sorted once here so that ties cost nothing later. */
function inOrder(docs: Doc[]): Doc[] {
  const key = new Map(docs.map((d) => [d, plain(d.title).replace(/\d+/g, (n) => n.padStart(8, '0'))]));
  docs.sort((a, b) => ((key.get(a) as string) < (key.get(b) as string) ? -1 : 1));
  docs.forEach((d, i) => { d.order = TYPE_ORDER.indexOf(d.type) * 1e6 + i; });
  return docs;
}

/** What people call a socket that isn't for the network, printed on it or not. */
const sortWord = (p: PortInfo): string => (p.kind === 'outlet' ? 'outlet' : takesPower(p.kind) ? 'power' : '');

const sites = new WeakMap<Site, Index>();
const lives = new WeakMap<SiteLive, { site: Site; index: Index }>();

function indexOf(site: Site): Index {
  const hit = sites.get(site);
  if (hit) return hit;
  const devices = inOrder(site.devices.map((d) => deviceDoc(site, d)));
  const labels = new Map<string, Map<string, PortInfo[]>>();
  const gear = devices.flatMap(({ id, order }): Gear[] => {
    const device = lookup(site).device.get(id) as Device;
    const t = templateOf(site, device);
    let ports = labels.get(t.id);
    if (!ports) {
      labels.set(t.id, ports = new Map());
      for (const p of portsOf(t).values()) for (const w of new Set([...plain(p.label).split(' '), sortWord(p)])) if (w) ports.set(w, [...(ports.get(w) ?? []), p]);
    }
    return ports.size ? [{ device, name: ` ${plain(device.name)}  ${plain(device.hostname)} `, about: ` ${plain(`${DEVICE_KINDS[device.kind].one} ${device.place.type === 'room' ? whereIs(site, device) : ''}`)} `, ports, order }] : [];
  });
  const about = doc('site', site.id, site.name, () => site.address || `${count(site.devices.length, 'device')} in the record`, [
    field('name', site.name), field('code', site.code, `Site code ${site.code}`), field('about', site.address), field('note', site.notes, 'Note: '),
  ]);
  const index: Index = { docs: [...devices, ...inOrder([...site.racks.map((r) => rackDoc(site, r)), ...cableDocs(site), ...site.devices.flatMap((d) => notedPorts(site, d)), about])], gear, words: null };
  sites.set(site, index);
  return index;
}
function liveIndex(site: Site, live: SiteLive): Index {
  const hit = lives.get(live);
  if (hit?.site === site) return hit.index;
  const index: Index = { docs: inOrder(hostDocs(site, live)), gear: [], words: null };
  lives.set(live, { site, index });
  return index;
}

/* ------------------------------------------------------------------ asking */

type Found = { points: number; order: number; type: SearchHit['type']; id: string; portId: string; title: () => string; detail: Detail };

/** The part of a note around the word that matched. */
function snippet(text: string, words: Word[]): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const lower = flat.toLowerCase();
  const at = Math.max(0, Math.min(...words.map((w) => lower.indexOf(w.text)).filter((i) => i >= 0), flat.length));
  if (flat.length <= 110) return flat;
  const from = at < 40 || at === flat.length ? 0 : lower.indexOf(' ', at - 40) + 1;
  const piece = flat.slice(from, from + 110);
  return `${from ? '…' : ''}${from + 110 < flat.length ? `${piece.slice(0, piece.lastIndexOf(' '))}…` : piece}`;
}

/** How well something answers the question. Whole addresses and names first, then words, then bits of words. */
function judge(d: Doc, q: Query): Found | null {
  const found = (points: number, why: string[] = [], address = ''): Found => ({
    points, order: d.order, type: d.type, id: d.id, portId: d.portId, title: () => d.title,
    detail: (live) => {
      const main = d.detail(live);
      return sentences([main, ...why, !!address && !`${d.title} ${main}`.includes(address) && `${address.includes(':') && d.macs.includes(address) ? 'MAC' : 'IP'} ${address}`]);
    },
  });
  let [points, address] = [0, ''];
  const better = (n: number, a: string): void => { if (n > points) [points, address] = [n, a]; };
  if (q.ip) for (const { ip, short, long } of d.ips) {
    const start = [short, long].find((x) => x.startsWith(q.ip));
    better(short === q.ip ? 1000 : start ? 880 - (start.length - q.ip.length) * 5 : short.endsWith(q.ip) ? 760 : short.includes(q.ip) ? 300 : 0, ip);
  }
  for (const hex of q.hex) for (const mac of d.macs) {
    const at = placeIn(mac, hex);
    if (at >= 0) better(hex.length === 12 ? 1000 : !q.hexSure ? 140 : at + hex.length === 12 ? 860 : 760, mac);
  }
  if (points) return found(points, [], address);
  let best: { points: number; why: string | null } | null = null;
  for (const f of d.fields) {
    if (f.worth !== 'name' && f.worth !== 'code') continue;
    for (const p of q.phrases) {
      const points = (f.text === ` ${p} ` ? 1000 : f.text.startsWith(` ${p}`) ? 900 : f.text.includes(` ${p} `) ? 800 : 0) - (f.worth === 'code' ? 20 : 0);
      if (points > (best?.points ?? 0)) best = { points, why: f.why };
    }
  }
  if (best) return found(best.points, best.why ? [best.why] : []);
  // Otherwise every word has to turn up somewhere, or at least one real word when settling for part of the question.
  const there = q.all.filter((w) => w.any.some((a) => d.everything.includes(a)));
  if (there.length < q.all.length && !(q.settle && there.some((w) => !isNumber(w.text) && w.text !== 'port'))) return null;
  let sum = 0;
  const why = new Map<Field, Word[]>();
  for (const w of there) {
    let top = 0;
    let from: Field | null = null;
    for (const f of d.fields) {
      const points = POINTS[f.worth][fit(f.text, w, q.all.length === 1)];
      if (points > top) { top = points; from = f; }
    }
    if (!from) { if (q.settle) continue; return null; }
    sum += top;
    if (from.why !== null) why.set(from, [...(why.get(from) ?? []), w]);
  }
  return sum === 0 ? null : found(sum / q.all.length, [...new Set([...why].map(([f, words]) => (f.long ? `${f.why}${snippet(f.long, words)}` : f.why ?? '')))].slice(0, 2));
}

/** 'core 17', 'port 17 core switch', 'firewall wan 1': words that name a device, and what is left names its port. */
function portsAsked(site: Site, gear: Gear[], q: Query): Found[] {
  const out: Found[] = [];
  const said = q.all.length > q.words.length;
  for (const g of gear) {
    const rest = q.words.filter((w) => w.port || fit(g.name, w) < 2);
    const label = rest.filter((w) => g.ports.has(w.text));
    if (!label.length || rest.some((w) => !label.includes(w) && (w.port || fit(g.about, w) < 2))) continue;
    const named = q.words.length - rest.length;
    const vague = rest.length - label.length;
    // A number by itself could be anything, so its ports come last.
    const points = named ? (vague ? 650 : 850) : vague ? 640 : said ? 620 : 300;
    for (const p of g.ports.get(label[0].text) ?? []) {
      if (!label.every((w) => g.ports.get(w.text)?.includes(p))) continue;
      // Everything has a power socket, so 'power' by itself would bring up the whole site.
      if (takesPower(p.kind) && !named && !vague) continue;
      const printed = plain(p.label).split(' ');
      const exact = printed.length === label.filter((w) => printed.includes(w.text)).length;
      out.push({ points: exact ? points : points - 70, order: 2e6 + g.order % 1e6 + p.index / 1000, type: 'port', id: g.device.id, portId: p.id, title: () => portTitle(site, g.device, p.id), detail: (live) => portDetail(site, live, g.device, p.id) });
    }
  }
  return out;
}

/** True when two words are the same but for a slip or two: a letter missing, added, wrong or swapped with its neighbour. */
function nearly(a: string, b: string, slips: number): boolean {
  if (Math.abs(a.length - b.length) > slips) return false;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    [before, row] = [row, next];
  }
  return row[b.length] <= slips;
}

/** The same question with misspelt words swapped for the nearest ones these sites really use. null when there are none. */
function respell(q: Query, indexes: Index[]): Query | null {
  let changed = false;
  const fix = (w: Word): Word => {
    if (w.text.length < 4 || isNumber(w.text)) return w;
    const near = new Set<string>();
    for (const ix of indexes) {
      ix.words ??= new Set(ix.docs.flatMap((d) => d.everything.split(' ')));
      for (const known of ix.words) {
        if (known.includes(w.text)) return w;
        if (known.length > 2 && nearly(w.text, known, w.text.length > 7 ? 2 : 1)) near.add(known);
      }
    }
    if (near.size) changed = true;
    return near.size ? { ...w, any: [...near] } : w;
  };
  const all = q.all.map(fix);
  return changed ? { ...q, ip: '', hex: [], all, words: all.filter((w) => w.text !== 'port'), phrases: phrasesOf(all) } : null;
}

/** Searches several sites at once, best matches first wherever they are. */
export function searchSites(places: { site: Site; live: SiteLive | null }[], q: string, max = 20): SearchHit[] {
  // An address says exactly which one is meant, whatever else was typed.
  const address = addressIn(q);
  const there = address && address !== q.trim() ? searchSites(places, address, max) : [];
  if (there.length) return there;
  const asked = parse(q);
  if (!asked) return [];
  const all = places.map(({ site, live }) => ({ site, live, indexes: live ? [indexOf(site), liveIndex(site, live)] : [indexOf(site)] }));
  const ask = (query: Query): { site: Site; live: SiteLive | null; f: Found }[] => all.flatMap(({ site, live, indexes }) => {
    const best = new Map<string, Found>();
    for (const f of indexes.flatMap((ix) => [...ix.docs.flatMap((d) => judge(d, query) ?? []), ...portsAsked(site, ix.gear, query)])) {
      const key = `${f.type} ${f.id} ${f.portId}`;
      const other = best.get(key);
      if (!other || other.points < f.points) best.set(key, f);
    }
    return [...best.values()].map((f) => ({ site, live, f }));
  });
  let found = ask(asked);
  if (!found.length && !asked.ip && !(asked.hex.length && asked.hexSure)) {
    const spelt = respell(asked, all.flatMap((x) => x.indexes));
    if (spelt) found = ask(spelt);
    if (!found.length && asked.words.length > 1) found = ask({ ...(spelt ?? asked), settle: true });
  }
  return found.sort((a, b) => b.f.points - a.f.points || a.f.order - b.f.order).slice(0, max)
    .map(({ site, live, f }) => ({ siteId: site.id, siteName: site.name, type: f.type, id: f.id, portId: f.portId, title: f.title(), detail: f.detail(live) }));
}

/** Everything in one site that answers `q`, best first. */
export function searchSite(site: Site, live: SiteLive | null, q: string, max = 20): SearchHit[] {
  return searchSites([{ site, live }], q, max);
}
