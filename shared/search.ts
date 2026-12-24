// Finds anything in a site by name, label, address or port.
// The words of a site are gathered once per version and remembered, so each key press only takes a few milliseconds.
import { portsOf, type PortInfo } from './faceplate.ts';
import { portLight } from './light.ts';
import { hostTitle, mainIp, modelWords, plainIp } from './live/names.ts';
import { once } from './live/remember.ts';
import { bareJack, matchHosts } from './live.ts';
import { describeEnd, isPanel, lookup, templateOf, whereIs } from './lookup.ts';
import { tidyMac } from './make.ts';
import type { Cable, Device, Host, Rack, SearchHit, Site, SiteLive, Template } from './schema.ts';
import { farEnd, networkMap, wholeRun, type Run } from './trace.ts';
import { CABLE_KINDS, DEVICE_KINDS, PORT_KINDS, RACK_KINDS, capital, count, isUsualJacket, jacketName, takesPower, unfold } from './words.ts';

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
const plain = (s: string): string => unfold(s).toLowerCase().replace(/[\p{M}'’‘`]/gu, '')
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
/** A socket, how far along it is on its device, and the words printed next to it. */
type Socket = { port: PortInfo; place: number; printed: string[] };
/** The sockets on one type of equipment, by every word they go by. */
type Sockets = Map<string, Set<Socket>>;
type Gear = { device: Device; name: string; about: string; sockets: Sockets; order: number };
type Index = { docs: Doc[]; gear: Gear[]; words: Set<string> | null };

const saying = (worth: Worth, text: string, why: string | null = null): Field => ({ worth, text: ` ${text} `, why, long: '' });
const field = (worth: Worth, raw: string, why: string | null = null): Field => ({ ...saying(worth, plain(raw), why), long: worth === 'note' ? raw : '' });
const spelt = (ip: string): Doc['ips'][number] => ({ ip, short: tidyIp(ip) || ip.toLowerCase(), long: plainIp(ip) });

function doc(type: Doc['type'], id: string, title: string, detail: Detail, fields: Field[], more: { portId?: string; ips?: Doc['ips']; macs?: string[] } = {}): Doc {
  const used = fields.filter((f) => f.text.trim());
  return { type, id, portId: more.portId ?? '', title, detail, fields: used, ips: more.ips ?? [], macs: (more.macs ?? []).filter(Boolean), everything: used.map((f) => f.text).join(''), order: 0 };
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
  ], { ips: d.ip ? [spelt(d.ip)] : [], macs: [d.mac] });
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
  const kind = c.kind === 'other' || c.kind === 'unknown' ? '' : sort ? `${sort} ${main.toLowerCase()}` : main.startsWith('Cat') ? main : main.toLowerCase();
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

/** What the network calls something, as it is and as it is looked for. The record changes far more often than the network does, so this is kept. */
const goesBy = once((h: Host) => ({ ips: h.ips.map(spelt), names: [...new Set([h.name, ...h.names.map((n) => n.name)])].map((said) => ({ said, text: plain(said) })) }));
/** Enough for the names of everything there is room for, several times over. Past this only the first name of each thing counts. */
const MOST_LETTERS = 2_000_000;

function hostDocs(site: Site, live: SiteLive): Doc[] {
  const recorded = matchHosts(site, live).device;
  const hidden = new Set(live.hidden);
  let room = MOST_LETTERS;
  return live.hosts.map((h) => {
    const d = lookup(site).device.get(recorded.get(h.key) ?? '');
    const kind = DEVICE_KINDS[h.kind].one;
    for (const n of h.names) room -= n.name.length;
    const { ips, names } = goesBy(room < 0 ? { ...h, names: [] } : h);
    const known = { ips, macs: [h.mac] };
    const model = modelWords(h.maker, h.model);
    // Already in the record: lead there, even when the network knows it by another name or address.
    if (d) return doc('device', d.id, d.name, () => whereIs(site, d), [
      ...names.map(({ said, text }) => saying('code', text, `Called ${said} on the network`)), field('about', model || h.maker, model ? `Seen on the network as ${model}` : `Made by ${h.maker}`),
    ], known);
    const title = hostTitle(h);
    const address = mainIp(h) || h.mac;
    const detail = [
      h.online ? 'On the network but not in the record' : 'Not in the record and gone quiet', title.includes(address) ? '' : h.online ? address : `last seen at ${address}`,
      title.includes(h.maker) ? '' : `made by ${h.maker}`, hidden.has(h.key) ? 'hidden by someone' : '',
    ].filter(Boolean).join(', ');
    return doc('host', h.key, title, () => detail, [
      saying('name', names[0].text), ...names.slice(1).map(({ said, text }) => saying('code', text, `Also called ${said}`)), field('about', `${kind} ${h.maker} ${h.model} ${h.system}`),
    ], known);
  });
}

const TYPE_ORDER: SearchHit['type'][] = ['rack', 'device', 'port', 'cable', 'host', 'site'];
/** Till 2 comes before Till 10. Sorted once here so that ties cost nothing later. */
function inOrder(docs: Doc[]): Doc[] {
  const key = new Map(docs.map((d) => [d, plain(d.title).replace(/\d+/g, (n) => n.padStart(8, '0'))]));
  docs.sort((a, b) => { const [x, y] = [key.get(a) as string, key.get(b) as string]; return x < y ? -1 : x > y ? 1 : 0; });
  docs.forEach((d, i) => { d.order = TYPE_ORDER.indexOf(d.type) * 1e6 + i; });
  return docs;
}

/** What people call a socket that isn't for the network, printed on it or not. */
const sortWord = (p: PortInfo): string => (p.kind === 'outlet' ? 'outlet' : takesPower(p.kind) ? 'power' : '');

function socketsOf(t: Template): Sockets {
  const all: Sockets = new Map();
  let place = 0;
  for (const port of portsOf(t).values()) {
    const socket = { port, place: place++, printed: plain(port.label).split(' ') };
    for (const w of [...socket.printed, sortWord(port)]) if (w) { const same = all.get(w); if (same) same.add(socket); else all.set(w, new Set([socket])); }
  }
  return all;
}

const sites = new WeakMap<Site, Index>();
const lives = new WeakMap<SiteLive, { site: Site; index: Index }>();

function indexOf(site: Site): Index {
  const hit = sites.get(site);
  if (hit) return hit;
  const devices = inOrder(site.devices.map((d) => deviceDoc(site, d)));
  const types = new Map<string, Sockets>();
  const gear = devices.flatMap(({ id, order }): Gear[] => {
    const device = lookup(site).device.get(id) as Device;
    const t = templateOf(site, device);
    const sockets = types.get(t.id) ?? socketsOf(t);
    types.set(t.id, sockets);
    return sockets.size ? [{ device, name: ` ${plain(device.name)}  ${plain(device.hostname)} `, about: ` ${plain(`${DEVICE_KINDS[device.kind].one} ${device.place.type === 'room' ? whereIs(site, device) : ''}`)} `, sockets, order }] : [];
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
  // What is in the record keeps its place in the list, whichever of its names it was found by.
  const place = new Map(indexOf(site).docs.flatMap((d) => (d.type === 'device' ? [[d.id, d.order]] : [])));
  for (const d of index.docs) if (d.type === 'device') d.order = place.get(d.id) ?? d.order;
  lives.set(live, { site, index });
  return index;
}

/* ------------------------------------------------------------------ asking */

type Found = { points: number; order: number; type: SearchHit['type']; id: string; portId: string; title: () => string; detail: Detail };
type Answer = { site: Site; live: SiteLive | null; f: Found };

/**
 * The best answers of however many turn up, each thing once. A short question can fit every socket there is, and keeping
 * all of those to choose from took hundreds of megabytes.
 */
function shortlist(most: number) {
  const list = new Map<string, Answer>();
  let last: Found | null = null; // with enough answers at least as good as this one, nothing after it gets in
  const tidy = (): Answer[] => {
    const best = [...list.values()].sort((a, b) => b.f.points - a.f.points || a.f.order - b.f.order).slice(0, most);
    list.clear();
    for (const x of best) list.set(keyOf(x), x);
    last = best.length === most ? best[most - 1]?.f ?? null : null;
    return best;
  };
  const keyOf = ({ site, f }: Answer): string => `${site.id} ${f.type} ${f.id} ${f.portId}`;
  const isBetter = (f: Pick<Found, 'points' | 'order'>, than: Found): boolean => f.points > than.points || (f.points === than.points && f.order < than.order);
  return {
    isWorth: (points: number, order: number): boolean => !last || isBetter({ points, order }, last),
    add(x: Answer): void {
      if (last && !isBetter(x.f, last)) return;
      const key = keyOf(x);
      const same = list.get(key);
      if (same && !isBetter(x.f, same.f)) return;
      list.set(key, x);
      if (list.size > most * 2 + 50) tidy();
    },
    done: tidy,
  };
}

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

/** The sockets that go by all of these words, in printed order: first the ones with nothing else printed on them, then the rest. */
function goingBy(sockets: Sockets, words: string[]): { exact: Socket[]; others: Socket[] } {
  const [first, ...more] = words.map((w) => sockets.get(w) ?? new Set<Socket>());
  const all = [...first].filter((s) => more.every((x) => x.has(s)));
  const isExact = ({ printed }: Socket): boolean => printed.length === words.filter((w) => printed.includes(w)).length;
  return { exact: all.filter(isExact), others: all.filter((s) => !isExact(s)) };
}

/** 'core 17', 'port 17 core switch', 'firewall wan 1': words that name a device, and what is left names its port. */
function portsAsked(site: Site, gear: Gear[], q: Query, isWorth: (points: number, order: number) => boolean, add: (f: Found) => void): void {
  const said = q.all.length > q.words.length;
  const asked = new Map<Sockets, Map<string, ReturnType<typeof goingBy>>>(); // once for each type of equipment, however many there are
  for (const g of gear) {
    const rest = q.words.filter((w) => w.port || fit(g.name, w) < 2);
    const label = rest.filter((w) => g.sockets.has(w.text)).map((w) => w.text);
    if (!label.length || rest.some((w) => !g.sockets.has(w.text) && (w.port || fit(g.about, w) < 2))) continue;
    const named = q.words.length - rest.length;
    const vague = rest.length - label.length;
    // A number by itself could be anything, so its ports come last.
    const points = named ? (vague ? 650 : 850) : vague ? 640 : said ? 620 : 300;
    const mine = asked.get(g.sockets) ?? new Map<string, ReturnType<typeof goingBy>>();
    asked.set(g.sockets, mine);
    const found = mine.get(label.join(' ')) ?? goingBy(g.sockets, label);
    mine.set(label.join(' '), found);
    const offer = (sockets: Socket[], points: number): void => {
      for (const { port, place } of sockets) {
        const order = 2e6 + g.order % 1e6 + place / 1e4;
        if (!isWorth(points, order)) return; // and nor is any after it
        // Everything has a power socket, so 'power' by itself would bring up the whole site.
        if (takesPower(port.kind) && !named && !vague) continue;
        add({ points, order, type: 'port', id: g.device.id, portId: port.id, title: () => portTitle(site, g.device, port.id), detail: (live) => portDetail(site, live, g.device, port.id) });
      }
    };
    offer(found.exact, points);
    offer(found.others, points - 70);
  }
}

/** True when two words are the same but for a slip or two: a letter missing, added, wrong or swapped with its neighbour. */
function nearly(a: string, b: string, slips: number): boolean {
  if (Math.abs(a.length - b.length) > slips) return false;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  let least = 0;
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
      if (next[j] < low) low = next[j];
    }
    if (low > slips && least > slips) return false; // it only gets further away from here
    [before, row, least] = [row, next, low];
  }
  return row[b.length] <= slips;
}

/** Enough words to spell by. A record of a whole campus has a few thousand different ones. */
const MOST_WORDS = 50_000;
/** As many as anybody could have meant by one of them. */
const MOST_NEAR = 20;
/** The words of a site that could be meant by a misspelt one. */
function wordsOf(docs: Doc[]): Set<string> {
  const words = new Set<string>();
  for (const d of docs) for (const w of d.everything.split(' ')) {
    if (w.length > 2 && !isNumber(w)) words.add(w);
    if (words.size === MOST_WORDS) return words;
  }
  return words;
}

/** The same question with misspelt words swapped for the nearest ones these sites really use. null when there are none. */
function respell(q: Query, indexes: Index[]): Query | null {
  let changed = false;
  const fix = (w: Word): Word => {
    if (w.text.length < 4 || isNumber(w.text)) return w;
    const near = new Set<string>();
    for (const ix of indexes) {
      ix.words ??= wordsOf(ix.docs);
      for (const known of ix.words) {
        if (known.includes(w.text)) return w;
        if (near.size < MOST_NEAR && nearly(w.text, known, w.text.length > 7 ? 2 : 1)) near.add(known);
      }
    }
    if (near.size) changed = true;
    return near.size ? { ...w, any: [...near] } : w;
  };
  const all = q.all.map(fix);
  return changed ? { ...q, ip: '', hex: [], all, words: all.filter((w) => w.text !== 'port'), phrases: phrasesOf(all) } : null;
}

/** Gets the words of a site together, which is most of the work of the first search after a change. */
export function readyToSearch(site: Site, live: SiteLive | null): void {
  indexOf(site);
  if (live) liveIndex(site, live);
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
  const ask = (query: Query): Answer[] => {
    const best = shortlist(max);
    for (const { site, live, indexes } of all) {
      const add = (f: Found): void => best.add({ site, live, f });
      for (const ix of indexes) {
        for (const d of ix.docs) { const f = judge(d, query); if (f) add(f); }
        portsAsked(site, ix.gear, query, best.isWorth, add);
      }
    }
    return best.done();
  };
  let found = ask(asked);
  if (!found.length && !asked.ip && !(asked.hex.length && asked.hexSure)) {
    const spelt = respell(asked, all.flatMap((x) => x.indexes));
    if (spelt) found = ask(spelt);
    if (!found.length && asked.words.length > 1) found = ask({ ...(spelt ?? asked), settle: true });
  }
  return found.map(({ site, live, f }) => ({ siteId: site.id, siteName: site.name, type: f.type, id: f.id, portId: f.portId, title: f.title(), detail: f.detail(live) }));
}

/** Everything in one site that answers `q`, best first. */
export function searchSite(site: Site, live: SiteLive | null, q: string, max = 20): SearchHit[] {
  return searchSites([{ site, live }], q, max);
}
