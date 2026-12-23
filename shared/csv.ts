// Spreadsheets in and out.
import { portsOf, type PortInfo } from './faceplate.ts';
import { usualCable, usualColour, whyNotJoin } from './joins.ts';
import { GENERIC } from './library/generic.ts';
import { standIn } from './library/index.ts';
import { describeEnd, endKey, isPanel, lookup, otherEnd, templateOf, whereIs, type PortRef, type Side } from './lookup.ts';
import { makeCable, makeDevice, tidyMac } from './make.ts';
import { Ip, type Cable, type CableEnd, type CableKind, type Device, type DeviceKind, type Op, type Place, type PortKind, type Site, type Status, type Template } from './schema.ts';
import { CABLE_KINDS, DEVICE_KINDS, JACKETS, STATUS_WORDS, count, isPowerPort, jacketName, listOf } from './words.ts';

/* ------------------------------------------------------------------ writing */

/** Cells a spreadsheet could run as a formula. An apostrophe in front makes them plain text, and comes off again on the way in. */
const RISKY = /^'*[=+\-@\t\r\n＝＋－＠]/;
const guard = (s: string): string => (RISKY.test(s) ? `'${s}` : s);
const unguard = (s: string): string => (s.startsWith("'") && RISKY.test(s) ? s.slice(1) : s);

function write(rows: string[][]): string {
  const cell = (raw: string): string => {
    const s = guard(raw);
    return /[",;\t\r\n]|^\s|\s$/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return `\uFEFF${rows.map((r) => `${r.map(cell).join(',')}\r\n`).join('')}`;
}

const speedCell = (mbps: number | null): string => (mbps == null ? '' : mbps < 1000 ? `${mbps} Mb` : `${mbps / 1000} Gb`);
/** The same name, port or place however it is typed: 'SW-01' is 'sw1' and 'SFP+ 1' is 'sfp1'. Numbers stay apart, so 1/1 is not 11. */
const key = (s: string): string => s.normalize('NFKD').toLowerCase().replace(/[\p{M}'’‘`]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  .replace(/(?<=\D) | (?=\D)/g, '').replace(/(?<!\d)0+(?=\d)/g, '');

/** What to call a port in a sheet: its printed label, or its id when two ports share a label. */
function portCell(t: Template, portId: string): string {
  const label = portsOf(t).get(portId)?.label ?? portId;
  return [...portsOf(t).values()].filter((p) => key(p.label) === key(label)).length > 1 ? portId : label;
}

/** The end whose VLAN a sheet talks about: the switch or router if there is one. */
function vlanEnd<T extends { kind: DeviceKind | null }>(a: T, b: T): T {
  const minds = (e: T): boolean => e.kind === 'switch' || e.kind === 'firewall' || e.kind === 'router';
  return minds(a) || !minds(b) ? a : b;
}

/** One row for each cable, in a form planCsv() reads back without losing anything. */
export function cablesToCsv(site: Site): string {
  const l = lookup(site);
  const end = (e: CableEnd) => {
    if (e.type !== 'port') return { device: e.type === 'internet' ? 'Internet' : '', port: '', place: e.text, vlan: '', kind: null };
    const d = l.device.get(e.deviceId);
    if (!d) return { device: 'Unknown device', port: e.portId, place: '', vlan: '', kind: null };
    return { device: d.name, port: `${portCell(templateOf(site, d), e.portId)}${e.side === 'back' ? ' back' : ''}`, place: whereIs(site, d), vlan: d.ports[e.portId]?.vlan ?? '', kind: d.kind };
  };
  const heads = ['From device', 'From port', 'To device', 'To port', 'Label', 'Type', 'Colour', 'Length (m)', 'Speed', 'Power (W)', 'VLAN', 'Status', 'Flagged because', 'Notes', 'From place', 'To place'];
  return write([heads, ...site.cables.map((c) => {
    const [a, b] = [end(c.a), end(c.b)];
    return [a.device, a.port, b.device, b.port, c.label, CABLE_KINDS[c.kind], jacketName(c.color), `${c.meters ?? ''}`, speedCell(c.speed), `${c.watts ?? ''}`, vlanEnd(a, b).vlan, STATUS_WORDS[c.status], c.flag, c.notes, a.place, b.place];
  })]);
}

/** One row for each device. */
export function devicesToCsv(site: Site): string {
  const heads = ['Name', 'Kind', 'Maker', 'Model', 'Place', 'Status', 'Flagged because', 'IP', 'Hardware address (MAC)', 'Hostname', 'Serial number', 'Asset tag', 'Firmware', 'Web page', 'Notes'];
  return write([heads, ...site.devices.map((d) => {
    const t = templateOf(site, d);
    return [d.name, DEVICE_KINDS[d.kind].one, t.maker, t.model, whereIs(site, d), STATUS_WORDS[d.status], d.flag, d.ip, d.mac, d.hostname, d.serial, d.asset, d.firmware, d.link, d.notes];
  })]);
}

/* ------------------------------------------------------------------ taking a file apart */

/** Rows and cells. Quoted cells may hold separators, line breaks and doubled quotes. `open` is the row with a quote that never closes, or 0. */
function split(text: string, separator: string): { rows: string[][]; open: number } {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = (): void => { row.push(cell); rows.push(row); row = []; cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (ch === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (ch === separator) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else cell += ch;
  }
  if (cell || row.length) endRow();
  return { rows, open: quoted ? rows.length : 0 };
}

/** Both ends of a cable, and the patch panel between them in a sheet that says what is on each side of one. */
type EndOf = 'from' | 'via' | 'to';
type Thing = 'device' | 'port' | 'place' | 'ip' | 'mac';
export type Column = `${EndOf}.${Thing}` | 'label' | 'kind' | 'color' | 'length' | 'unit' | 'speed' | 'watts' | 'vlan' | 'status' | 'flag' | 'notes';
/** Where each thing is. Only a place is ever spread over several columns, such as 'Room' and 'Outlet'. */
type Columns = Map<Column, number[]>;
type Heading = { i: number; words: string; thing: Thing; side: 'from' | 'to' | null };

/** Headings about the cable itself. Checked in order, so 'Port speed' is a speed and 'Port VLAN' is a VLAN. */
const ABOUT_CABLE: [RegExp, Column][] = [
  [/\bvlans?\b/, 'vlan'], [/^flag/, 'flag'], [/^(status|state)$/, 'status'], [/\b(speed|bandwidth)\b/, 'speed'], [/^(power|watts|poe|poe watts)$/, 'watts'], [/^(length )?units?$/, 'unit'],
  [/\b(length|metres|meters)\b/, 'length'], [/\bcolou?r\b|^jacket$/, 'color'], [/\b(notes?|comments?|remarks?|description|details)\b/, 'notes'],
  [/^(cable |lead |link |media )?(type|kind|category)$|^media$/, 'kind'], [/^((cable|lead|link) ?)?(label|id|tag|ref|reference|number|no)?$/, 'label'],
];
const ABOUT_END: [RegExp, Thing][] = [
  [/\bip\b|^address$/, 'ip'], [/\bmac\b|\b(hardware|physical) address\b/, 'mac'], [/\b(wall|data) \w|\b(place|location|building|floor|level|room|area|desk|outlet|point|where)\b/, 'place'], [/\b(port|interface|jack|socket)\b/, 'port'],
  [/\b(from|source|src|near|local|start|a|1|to|destination|dest|dst|far|remote|target|end|endpoint|other|b|2|device|equipment|switch|panel|host|hostname|name|system|user|client|machine)\b/, 'device'],
];
const FROM = /\b(from|source|src|near|local|start|a|1)\b/;
const TO = /\b(to|destination|dest|dst|far|remote|target|end|endpoint|other|b|2)\b/;
/** Every word of a heading about an end has to be one of these. 'Core switch' is somebody's switch, not a heading. */
const HEADING_WORDS = new Set((
  'from source src near local start a 1 to destination dest dst far remote target end endpoint other b 2 device equipment switch patch panel host hostname name system user client machine '
  + 'port interface jack socket ip mac address hardware physical place location building floor level room area desk where outlet wall data point plate connected connects goes plugged into is on the of side number no id cable'
).split(' '));
/** Said along with a bare number, because 'Room 3' says more than '3'. */
const NUMBERED = /^(building|floor|level|room|area|desk|outlet|point|(wall|data) \w+)$/i;
const GEAR = /\b(switch|panel)\b/;

/** Which headings name the two ends, and the panel between them if there is one, from left to right. */
function findEnds(heads: Heading[]): [Heading, EndOf][] {
  const devices = heads.filter((h) => h.thing === 'device');
  const isName = (h: Heading): boolean => h.words.includes('name');
  // Where a heading doesn't say which end it is about, the first device is the near end and the next is the far end.
  const from = devices.find((h) => h.side === 'from') ?? devices.find((h) => !h.side);
  const spare = devices.filter((h) => h !== from && !h.side);
  // 'Host name' can be the far end in a list of ports, but not in a list of devices, or next to 'Host'.
  const to = devices.find((h) => h.side === 'to') ?? spare.find((h) => !isName(h)) ?? (heads.some((h) => h.thing === 'port') ? spare.find((h) => h.words !== `${from?.words} name`) : undefined);
  const named = [from, to, spare.find((h) => h !== to && !isName(h))].filter((h) => h !== undefined);
  const panel = named.find((h) => /\bpanel\b/.test(h.words));
  const others = named.filter((h) => h !== panel);
  const near = others.find((h) => /\bswitch\b/.test(h.words)) ?? others[0];
  const far = others.find((h) => h !== near);
  const isSchedule = panel && near && (far || (/\bswitch\b/.test(near.words) && heads.some((h) => h.thing === 'place' && !h.side)));
  const ends: [Heading | undefined, EndOf][] = isSchedule ? [[near, 'from'], [panel, 'via'], [far, 'to']] : [[from, 'from'], [to, 'to']];
  return ends.filter((e): e is [Heading, EndOf] => !!e[0]).sort(([a], [b]) => a.i - b.i);
}

/** Works out what each column holds from its heading. */
function readHeadings(cells: string[]): Columns {
  const found: Columns = new Map();
  const put = (column: Column, i: number): void => {
    const at = found.get(column);
    if (!at) found.set(column, [i]); else if (column.endsWith('.place')) at.push(i);
  };
  const heads: Heading[] = [];
  cells.forEach((raw, i) => {
    const words = raw.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/(switch|patch)(port|panel)/g, '$1 $2').replace(/[^a-z0-9]+/g, ' ').trim();
    const cable = words && ABOUT_CABLE.find(([re]) => re.test(words));
    const end = words.split(' ').every((w) => HEADING_WORDS.has(w)) && ABOUT_END.find(([re]) => re.test(words));
    if (cable) put(cable[1], i);
    else if (end) heads.push({ i, words, thing: end[1], side: /\bto\b/.test(words) ? 'to' : FROM.test(words) ? 'from' : TO.test(words) ? 'to' : null });
  });
  // NetBox calls the port on each side of a cable its 'name'.
  const beside = (h: Heading, thing: Thing): boolean => heads.some((x) => x !== h && x.side === h.side && x.thing === thing);
  for (const h of heads) if (h.side && h.thing === 'device' && / name$/.test(h.words) && beside(h, 'device') && !beside(h, 'port')) h.thing = 'port';

  const ends = findEnds(heads);
  const things = ends.filter(([d]) => !GEAR.test(d.words));
  /** Which end a port, a place or an address is about. */
  const endFor = (h: Heading): EndOf => {
    // 'Switch port' belongs with 'Switch', and 'To port' with 'To device'.
    const kin = ends.find(([d]) => (h.side ? d.side === h.side : h.words.includes(GEAR.exec(d.words)?.[0] ?? '-')));
    if (kin || h.side) return kin?.[1] ?? h.side ?? 'to';
    // A plain 'Port' belongs with the device column before it.
    const before = ends.findLast(([d]) => d.i < h.i) ?? ends[0];
    if (h.thing === 'port') return [before, ...ends].find((e) => e && !found.has(`${e[1]}.port`))?.[1] ?? 'to';
    if (!ends.some(([, end]) => end === 'to')) return 'to';
    // A room or an address is about whatever is plugged in, not the switch or the panel, unless both have one or it comes before their port.
    const next = heads.find((x) => x.i > h.i && (x.thing === 'port' || x.thing === 'device'));
    const isInside = next?.thing === 'port' && !found.has(`${before[1]}.port`);
    return (things.length === 1 && !isInside && !heads.some((x) => x !== h && x.words === h.words) ? things[0] : before)[1];
  };
  for (const [h, end] of ends) put(`${end}.device`, h.i);
  for (const h of heads) if (h.thing !== 'device') put(`${endFor(h)}.${h.thing}`, h.i);
  return found;
}
const isConnections = (c: Columns): boolean => c.has('from.device') && (c.has('to.device') || (c.has('to.place') && c.has('from.port')));

const tidy = (s: string): string => s.replace(/[\s\p{Cc}]+/gu, ' ').trim();
const readIp = (s: string): string => Ip.safeParse(s.replace(/\/\d+$/, '')).data ?? '';

/** What a cell says, or '' for the marks people use when there is nothing to say. */
function clean(column: Column, cell: string, heading: string): string {
  const raw = unguard(cell.replace(/\r\n?/g, '\n')).slice(0, 4000);
  if (column === 'notes') return raw.trim() ? raw : '';
  const s = tidy(raw);
  if (/^([-–—?.]|n\/?a|none|nil|unknown|tb[ac])$/i.test(s) || (column.endsWith('.ip') && /^(dhcp|dynamic|static|auto|automatic)$/i.test(s))) return '';
  // Cut to what the record can hold, so that the same sheet finds them again next time.
  if (column.endsWith('.device')) return s.slice(0, 120).trim();
  if (column.endsWith('.port')) return s.replace(/^(\d+)\.0+$/, '$1').slice(0, 60).trim(); // spreadsheets like to turn 7 into 7.0
  return column.endsWith('.place') && /^\d+$/.test(s) && NUMBERED.test(heading.trim()) ? `${heading.trim()} ${s}` : s;
}

type Row = { n: number; cell: (column: Column) => string; heading: (column: Column) => string };
type Sheet = { rows: Row[]; open: number };

const EMPTY_WORDS = /^(spare|empty|unused|free|vacant|not used|available)$/i;
const PANEL_SIDE = /^(.*?)[\s,(]*\b(back|rear|front)\b\)?$/i;

/** A patch schedule says in one row what is on both sides of a panel. That is two cables: the lead in front and the wiring behind. */
function sidesOf(r: Row): Row[] {
  if (!r.cell('via.device')) return [r];
  const says = (...columns: Column[]): boolean => columns.some((c) => r.cell(c) && !EMPTY_WORDS.test(r.cell(c)));
  const [lead, run] = [says('from.device'), says('to.device', 'to.place')];
  /** The row with the panel standing in for one of its ends. */
  const half = (end: 'from' | 'to', side: string, keeps: (column: Column) => boolean): Row => {
    const at = (column: Column): Column => column.replace(`${end}.`, 'via.') as Column;
    const cell = (column: Column): string => {
      const s = column.includes('.') || keeps(column) ? r.cell(at(column)) : '';
      return s && at(column) === 'via.port' && !PANEL_SIDE.test(s) ? `${s} ${side}` : s;
    };
    return { n: r.n, cell, heading: (column) => r.heading(at(column)) };
  };
  // Both have the label. What is written down is mostly about the far end, and the rest is about the lead.
  return [
    ...(lead ? [half('to', 'front', (c) => !run || c !== 'notes')] : []),
    ...(run || !lead ? [half('from', 'back', (c) => !lead || c === 'label' || c === 'kind' || c === 'notes')] : []),
  ];
}

/** Works out what separates the cells and which row holds the headings. */
function openSheet(input: string): ReturnType<typeof split> & { top: number; columns: Columns } {
  let text = input.replace(/^\uFEFF/, '');
  const hint = /^sep=(.)\r?\n/i.exec(text);
  if (hint) text = text.slice(hint[0].length);
  let best = { separator: ',', top: 0, width: 1, columns: new Map() as Columns };
  for (const separator of hint ? [hint[1]] : [',', ';', '\t']) {
    // A title or two above the headings is common, so take the row that reads most like headings, or the widest if none do.
    split(text.slice(0, 8000), separator).rows.slice(0, 15).forEach((cells, top) => {
      const columns = readHeadings(cells);
      if (columns.size > best.columns.size || (!best.columns.size && cells.length > best.width)) best = { separator, top, width: cells.length, columns };
    });
  }
  return { ...split(text, best.separator), top: best.top, columns: best.columns };
}

/** What planCsv() takes each column of a sheet for, and the cells of any row, so that a page can show them before anything is saved. */
export function sheetLayout(text: string): { headings: { heading: string; as: Column | null }[]; row: (n: number) => string[] } {
  const { rows, top, columns } = openSheet(text);
  const as = new Map([...columns].flatMap(([column, at]) => at.map((i): [number, Column] => [i, column])));
  return {
    headings: (rows[top] ?? []).map((heading, i) => ({ heading: tidy(heading), as: as.get(i) ?? null })).filter((h) => h.heading),
    row: (n) => (rows[n - 1] ?? []).map(tidy),
  };
}

/** Hands back the rows under the headings, or says why it can't. */
function readSheet(text: string): Sheet | string {
  if (!text.trim()) return 'This file is empty.';
  if (text.startsWith('PK\u0003\u0004')) return 'This is an Excel workbook. In Excel choose Save as, pick CSV UTF-8, and use that file instead.';
  const { rows, open, top, columns } = openSheet(text);
  if (!isConnections(columns)) return 'Farend can’t tell which columns hold the two ends of each cable. Give them headings such as From device, From port, To device and To port.';
  const heading = (column: Column): string => rows[top][columns.get(column)?.[0] ?? -1] ?? '';
  const above: Partial<Record<EndOf, string>> = {};
  const readRow = (cells: string[], n: number): Row[] => {
    const values = new Map([...columns].map(([column, at]): [Column, string] => [column, at.map((i) => clean(column, cells[i] ?? '', rows[top][i])).filter(Boolean).join(', ')]));
    const cell = (column: Column): string => values.get(column) ?? '';
    for (const end of ['from', 'via', 'to'] as const) {
      const both = /^(.+?)[\s,:/-]+port\s+(\S.*)$/i.exec(cell(`${end}.device`)); // 'SW1 port 5' in one cell
      if (both && !cell(`${end}.port`)) { values.set(`${end}.device`, both[1]); values.set(`${end}.port`, both[2]); }
      if (!cell(`${end}.device`) && (end !== 'to' || !cell('to.place'))) {
        // An address is better than no name at all. And merged cells come out blank on every row but the first.
        const address = end === 'to' && (readIp(cell('to.ip')) || tidyMac(cell('to.mac')));
        values.set(`${end}.device`, address || (cell(`${end}.port`) && above[end]) || '');
      }
      above[end] = cell(`${end}.device`) || above[end];
    }
    return sidesOf({ n, cell, heading });
  };
  const under = rows.slice(top + 1).flatMap((cells, i) => (top + i + 2 === open || cells.every((c) => !c.trim()) ? [] : readRow(cells, top + i + 2)));
  return { rows: under, open };
}

/* ------------------------------------------------------------------ making sense of the cells */

const KIND_WORDS: Partial<Record<DeviceKind, string>> = {
  switch: 'switch sw', 'patch-panel': 'pp patch panel', 'access-point': 'ap wap wifi', firewall: 'firewall fw fortigate', router: 'router rtr gateway gw', modem: 'modem nbn ntd ont cpe',
  server: 'server srv vm esx esxi hypervisor', storage: 'storage nas san', recorder: 'recorder nvr dvr', ups: 'ups battery', pdu: 'pdu', camera: 'camera cam cctv ptz', phone: 'phone voip handset',
  printer: 'printer mfp copier', computer: 'computer pc desktop workstation imac', laptop: 'laptop notebook macbook', mobile: 'tablet ipad iphone', tv: 'tv telly television screen display signage projector chromecast',
  speaker: 'speaker speakers sonos music amplifier', till: 'till pos eftpos register', controller: 'controller plc bms', sensor: 'sensor thermometer probe', door: 'door reader intercom doorbell',
};
const KIND_OF = new Map(Object.entries(KIND_WORDS).flatMap(([kind, words]) => words.split(' ').map((w) => [w, kind as DeviceKind])));

/** What a device probably is, going by its name. The last telling word wins: a 'Door camera' is a camera. But not 'server' in 'Server room'. */
function guessKind(name: string): DeviceKind {
  const words = name.toLowerCase().replace(/access point/g, 'ap').replace(/wi-?fi/g, 'wifi').replace(/power (strip|board|rail)/g, 'pdu').replace(/(internet|fibre|fiber) box/g, 'modem')
    .replace(/([a-z])(\d)/g, '$1 $2').split(/[^a-z0-9]+/);
  return words.reduce<DeviceKind>((kind, w, i) => (/^(room|cupboard|closet|rack|cabinet)$/.test(words[i + 1]) ? kind : KIND_OF.get(w) ?? kind), 'other');
}

const COLOUR_WORDS = new Map(Object.entries({ gray: 'grey', silver: 'grey', violet: 'purple', teal: 'aqua', cyan: 'aqua', turquoise: 'aqua', magenta: 'pink', gold: 'yellow' }));
function readColour(s: string): string | null {
  if (/^#?[0-9a-f]{6}$/i.test(s)) return `#${s.replace('#', '').toLowerCase()}`;
  const words = s.toLowerCase().split(/[^a-z]+/).map((w) => COLOUR_WORDS.get(w) ?? w);
  return JACKETS.find((j) => words.includes(j.name.toLowerCase()))?.hex ?? null;
}

const CABLE_WORDS: [RegExp, CableKind][] = [
  [/dac|twinax|direct/, 'dac'], [/multi|mmf|\bmm\b|\bom ?[1-5]/, 'fiber-multi'], [/fib(re|er)|smf|single|\bos ?[12]/, 'fiber-single'], [/coax|\brg ?-?\d|bnc/, 'coax'],
  [/console|serial|rollover/, 'console'], [/power|\biec\b|\bc1[3-9]\b/, 'power'], [/phone|rj-?1[12]/, 'phone'],
];
function readCableKind(s: string): CableKind | null {
  const whole = (Object.keys(CABLE_KINDS) as CableKind[]).find((k) => k === s.toLowerCase() || key(CABLE_KINDS[k]) === key(s));
  const cat = /\bc(?:at(?:egory)?)?[\s.-]*([5-8]a?)e?\b/i.exec(s)?.[1].toLowerCase();
  if (whole) return whole;
  if (cat) return cat === '6a' ? 'cat6a' : ({ 5: 'cat5e', 6: 'cat6', 7: 'cat7', 8: 'cat8' } as Record<string, CableKind>)[cat[0]];
  return CABLE_WORDS.find(([re]) => re.test(s.toLowerCase()))?.[1] ?? null;
}

/** '0,5' in a sheet from Europe is a half. '1,000' is a thousand. */
const readNumber = (s: string): number => Number.parseFloat(/^\d+,\d{1,2}(\D|$)/.test(s) ? s.replace(',', '.') : s.replaceAll(',', ''));
function readLength(s: string, heading: string): number | null {
  const n = readNumber(s);
  const unit = /^[\d.,\s]*([a-z'"]*)/i.exec(s)?.[1].toLowerCase() || (/ft|feet|foot/i.test(heading) ? 'ft' : 'm');
  const scale = /^(m|met)/.test(unit) && unit !== 'mm' ? 1 : /^(f|')/.test(unit) ? 0.3048 : /^(in|")/.test(unit) ? 0.0254 : unit === 'cm' ? 0.01 : unit === 'mm' ? 0.001 : NaN;
  const meters = scale === 1 ? n : Math.round(n * scale * 100) / 100;
  return meters >= 0 && meters <= 100_000 ? meters : null;
}
function readSpeed(s: string, heading: string): number | null {
  const n = readNumber(s);
  const unit = /^[\d.,\s]*([gmt])/i.exec(s)?.[1].toLowerCase() ?? /[^a-z]([gm])b/i.exec(heading)?.[1].toLowerCase() ?? (n < 100 ? 'g' : 'm');
  const mbps = Math.round(n * (unit === 't' ? 1e6 : unit === 'g' ? 1000 : 1));
  return mbps >= 1 && mbps <= 800_000 ? mbps : null;
}
const readStatus = (s: string): Status => (/^(confirmed|yes|ok|verified)$/i.test(s) ? 'confirmed' : /^flag/i.test(s) ? 'flagged' : 'to-confirm');

/** Everything a row says about the cable itself. What can't be understood is kept in the notes in words. */
function readCable(r: Row): Partial<Cable> {
  const out: Partial<Cable> = {};
  const lost: string[] = [];
  const take = <T>(column: Column, word: string, read: (s: string) => T | null, put: (v: T) => void): void => {
    const s = r.cell(column);
    const v = s ? read(s) : null;
    if (v !== null) put(v); else if (s && !/^auto/i.test(s)) lost.push(`${word}: ${s}.`);
  };
  take('kind', 'Type', readCableKind, (v) => { out.kind = v; });
  if (r.cell('kind') && !out.kind) out.kind = 'other';
  take('color', 'Colour', readColour, (v) => { out.color = v; });
  take('length', 'Length', (s) => readLength(`${s} ${r.cell('unit')}`, r.heading('length')), (v) => { out.meters = v; });
  take('speed', 'Speed', (s) => readSpeed(s, r.heading('speed')), (v) => { out.speed = v; });
  take('watts', 'Power', (s) => { const n = readNumber(s); return n >= 0 && n <= 2000 ? n : null; }, (v) => { out.watts = v; });
  if (r.cell('flag')) { out.flag = r.cell('flag').slice(0, 160).trim(); out.status = 'flagged'; }
  if (r.cell('status')) out.status = readStatus(r.cell('status'));
  const label = r.cell('label');
  if (label) out.label = label.slice(0, 60).trim();
  if (label.length > 60) lost.push(`Full label: ${label}.`);
  const notes = [r.cell('notes'), lost.join(' ')].filter(Boolean).join('\n');
  if (notes) out.notes = notes.slice(0, 4000);
  return out;
}

/* ------------------------------------------------------------------ planning */

export type CsvPlan = {
  ops: Op[];
  /** What will happen, in words: '12 cables and 3 new devices'. */
  summary: string;
  /** Rows that can't be used, with the spreadsheet row number and the reason. */
  problems: { row: number; message: string }[];
};

/** The most one change to a site can carry (see Ops in schema.ts). */
const MOST = 5000;
const PLACE_WORDS = /\b(wall|floor|desk) ?(jack|plate|socket|outlet|point|box)\b|^(jack|socket|outlet)\b/i;
/** Things at the end of a building's fixed wiring, so they arrive at the back of a patch panel. */
const OUT_THERE = new Set<DeviceKind>(['access-point', 'camera', 'phone', 'printer', 'computer', 'laptop', 'tv', 'speaker', 'till', 'controller', 'sensor', 'door', 'iot', 'other']);

type Gear = { device: Device; t: Template; fresh: boolean };
const isData = (p: PortInfo): boolean => !isPowerPort(p.kind) && p.kind !== 'usb' && p.kind !== 'console';
const lastNumber = (s: string): number => Number(/(\d+)\D*$/.exec(s)?.[1] ?? NaN);

/** The port someone means by '17', 'Port 17', 'Gi1/0/17', 'sfp1' or their own label for it. */
function findPort(g: Pick<Gear, 'device' | 't'>, text: string): PortInfo | undefined {
  const all = [...portsOf(g.t).values()];
  const exact = portsOf(g.t).get(text.toLowerCase()) ?? all.find((p) => key(p.label) === key(text)) ?? all.find((p) => key(g.device.ports[p.id]?.label ?? '') === key(text));
  if (exact) return exact;
  const word = text.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  const n = lastNumber(text);
  const fast = /^(q?sfp|te|ten|xe|twe|hu|fo)/.test(word);
  const usual = /^(port|no|number|eth|ethernet|int|interface|lan|jack|socket|ge|gi|gigabitethernet|fa|fe|fastethernet|[a-z])?$/.test(word);
  const power = /^(outlet|plug|power|psu)$/.test(word) || (usual && !all.some(isData));
  const fits = (p: PortInfo): boolean => (isPowerPort(p.kind) ? power : /sfp/.test(p.kind) ? fast : usual && p.group.role !== 'wan');
  const [best] = all.filter((p) => lastNumber(p.label) === n && fits(p)).sort((a, b) => b.group.count - a.group.count);
  if (best) return best;
  // Makers carry on counting into the fibre slots, so port 25 of a 24-port switch is the first of those.
  const [copper, slots] = [all.filter((p) => p.kind === 'rj45' && p.group.role === 'lan'), all.filter((p) => /sfp/.test(p.kind))];
  if (usual && g.device.kind === 'switch' && n > copper.length) return slots[n - copper.length - 1];
  const only = all.filter(isData);
  return only.length === 1 ? only[0] : undefined;
}

/** A stand-in may call its ports something else, so the ports it doesn't have take the names the sheet uses. */
function ownNames(names: string[], g: Pick<Gear, 'device' | 't'>, nought: 0 | 1): Device['ports'] {
  const all = [...portsOf(g.t).values()];
  const found = new Map(names.map((name) => [name, nought ? all.find((p) => key(p.label) === key(name)) : findPort(g, name)]));
  const spare = all.filter((p) => isData(p) && ![...found.values()].includes(p));
  const ports: Device['ports'] = {};
  for (const [name, port] of found) {
    if (port) continue;
    const alike = spare.findIndex((p) => lastNumber(p.label) === lastNumber(name) + nought);
    const [p] = spare.splice(Math.max(0, alike), 1);
    if (p) ports[p.id] = { label: name, vlan: '', note: '', off: false };
  }
  return ports;
}

/** Every device the sheet can mean: the ones on record, and new ones for names nobody has used yet. */
function gather(site: Site, sheet: Sheet): (name: string, place: string) => Gear | string {
  /** New ones have no gear until everything the sheet says about them has been read, so they get all the ports they need. */
  type Known = { name: string; place: string; gear: Gear | null; ports: Set<string>; /** What the heading says it is. */ hint: 'switch' | 'patch-panel' | 'other' };
  const known = new Map<string, Known[]>();
  const add = (k: Known): Known => { known.set(key(k.name), [...(known.get(key(k.name)) ?? []), k]); return k; };
  for (const d of site.devices) add({ name: d.name, place: whereIs(site, d), gear: { device: d, t: templateOf(site, d), fresh: false }, ports: new Set(), hint: 'other' });
  const find = (name: string, place: string): Known[] => {
    const all = known.get(key(name)) ?? [];
    const here = all.filter((k) => !place || !k.place || k.hint !== 'other' || key(k.place) === key(place));
    // A name on record is that device wherever the sheet says it is. Two new ones in different places are two devices, but never two switches or panels.
    const hits = here.length || !all[0]?.gear ? here : all;
    const exact = hits.filter((k) => k.name === name);
    return exact.length ? exact : hits;
  };
  for (const r of sheet.rows) for (const end of ['from', 'to'] as const) {
    const [name, place, port] = [r.cell(`${end}.device`), r.cell(`${end}.place`), r.cell(`${end}.port`)];
    const hit = name ? find(name, place)[0] : undefined;
    if (!name || hit?.gear) continue;
    const heading = r.heading(`${end}.device`);
    const k = hit ?? add({ name, place, gear: null, ports: new Set(), hint: /switch/i.test(heading) ? 'switch' : /panel/i.test(heading) ? 'patch-panel' : 'other' });
    k.place ||= place;
    if (port) k.ports.add(port.replace(PANEL_SIDE, '$1'));
  }
  const build = (k: Known): Gear => {
    const names = [...k.ports];
    const nought = names.some((p) => lastNumber(p) === 0) ? 1 : 0; // some makers count from nought, so 'eth0' is the first port
    const highest = Math.max(0, ...names.filter((p) => !/sfp|wan/i.test(p)).map((p) => (lastNumber(p) || 0) + nought));
    const guess = guessKind(k.name);
    // Whatever it is called, something under 'Patch panel' is a patch panel.
    const kind = k.hint === 'patch-panel' || guess === 'other' ? (k.hint !== 'other' ? k.hint : highest > 2 ? 'switch' : 'other') : guess;
    const room = site.rooms.find((r) => key(k.place) === key(r.name) || k.place.toLowerCase().startsWith(`${r.name.toLowerCase()},`));
    const place: Place = { type: 'room', roomId: room?.id ?? null, spot: (room ? k.place.slice(room.name.length).replace(/^,\s*/, '') : k.place).slice(0, 160).trim() };
    const device = makeDevice({ name: k.name, kind, templateId: '', place });
    // The usual stand-in, unless another of the same kind has more of the ports this sheet names.
    const has = (t: Template): number => names.filter((p) => findPort({ device, t }, p)).length;
    const [t] = [standIn(kind, highest), ...GENERIC.filter((x) => x.kind === kind)].map((x) => site.templates[x.id] ?? x).sort((a, b) => has(b) - has(a));
    return { device: { ...device, templateId: t.id, ports: ownNames(names, { device, t }, nought) }, t, fresh: true };
  };
  return (name, place) => {
    const hits = find(name, place);
    if (hits.length > 1 && !hits[0].gear?.fresh && hits[0].gear) return `There are ${hits.length} devices called ${name}, so there is no telling which one this means. Give each its own name first.`;
    return hits[0].gear ??= build(hits[0]);
  };
}

/** One end of a row: every jack it could mean, best first. There are several when the port, or the side of a panel, was left out. */
type End = { jacks: CableEnd[]; gear: Gear | null; said: boolean };
const jackOf = (e: CableEnd): string => (e.type === 'port' ? endKey(e.deviceId, e.portId, e.side) : '');
const sameEnd = (a: CableEnd, b: CableEnd): boolean => (a.type === 'port' || b.type === 'port' ? jackOf(a) === jackOf(b) : a.type === b.type && key(a.text) === key(b.text));
/** A sheet often gives only the room a cable goes to, which means whatever is on record in that room. */
function isInRoom(site: Site, e: CableEnd, said: CableEnd): boolean {
  if (e.type !== 'port' || said.type !== 'place') return false;
  const l = lookup(site);
  const d = l.device.get(e.deviceId);
  if (!d) return false;
  const around = d.place.type === 'rack' ? l.room.get(l.rack.get(d.place.rackId)?.roomId ?? '')?.name ?? '' : '';
  const rooms = [whereIs(site, d).split(',')[0], around].map(key).filter(Boolean);
  return said.text.split(',').some((part) => rooms.includes(key(part)));
}
const portAt = (x: End, e: CableEnd): PortInfo | undefined => (e.type === 'port' && x.gear ? portsOf(x.gear.t).get(e.portId) : undefined);
function nameOf(x: End): string {
  const p = portAt(x, x.jacks[0]);
  return x.gear && p ? `${x.gear.device.name} port ${x.gear.device.ports[p.id]?.label || p.label}` : 'That';
}

function readEnd(r: Row, end: EndOf, power: boolean, gearFor: ReturnType<typeof gather>): End | string {
  const [name, port, place] = [r.cell(`${end}.device`), r.cell(`${end}.port`), r.cell(`${end}.place`)];
  const words = (type: 'place' | 'internet', said: string): End => ({ jacks: [{ type, text: said.slice(0, 120).trim() }], gear: null, said: true });
  if (!name) return place ? words('place', place) : 'This row does not say which device it starts from.';
  if (!port && /^(the )?internet$/i.test(name)) return words('internet', place || 'Internet');
  const g = gearFor(name, place);
  if (typeof g === 'string') return g;
  if (g.fresh && !port && PLACE_WORDS.test(name)) return words('place', name);
  const panel = isPanel(g.device);
  const [, bare, side] = (panel && PANEL_SIDE.exec(port)) || ['', port, ''];
  const all = [...portsOf(g.t).values()];
  let ports: PortInfo[];
  if (bare) {
    const found = findPort(g, bare);
    if (!found) return `${g.device.name} does not have a port called ${bare}.`;
    ports = [found];
  } else {
    if (!power && (panel || (g.device.kind === 'switch' && all.filter(isData).length > 1))) return `Say which port on ${g.device.name} this plugs into.`;
    // Network ports first, then the internet side, then power in case the other end turns out to be an outlet.
    const rank = (p: PortInfo): number => (isPowerPort(p.kind) ? 2 : p.group.role === 'wan' ? 1 : 0);
    ports = all.filter((p) => isPowerPort(p.kind) || (!power && isData(p))).sort((a, b) => rank(a) - rank(b));
    if (!ports.length) return `${g.device.name} is drawn without anywhere to plug in ${power ? 'power' : 'a network cable'}.`;
  }
  const sides: Side[] = !panel || /front/i.test(side) ? ['front'] : side ? ['back'] : ['front', 'back'];
  return { jacks: ports.flatMap((p) => sides.map((x): CableEnd => ({ type: 'port', deviceId: g.device.id, portId: p.id, side: x }))), gear: g, said: !!bare };
}

/** Reads a spreadsheet of connections and works out the changes, without making them. */
export function planCsv(site: Site, text: string): CsvPlan {
  const sheet = readSheet(text);
  const problems: CsvPlan['problems'] = [];
  if (typeof sheet === 'string' || (!sheet.rows.length && !sheet.open)) {
    return { ops: [], summary: 'Nothing to add', problems: [{ row: 1, message: typeof sheet === 'string' ? sheet : 'There are no rows under the headings.' }] };
  }
  const gearFor = gather(site, sheet);
  /** What is in each jack: a cable on record (row 0) or one from an earlier row. */
  const taken = new Map<string, { cable: Cable; row: number }>();
  const plug = (cable: Cable, row: number): void => { for (const e of [cable.a, cable.b]) if (e.type === 'port') taken.set(jackOf(e), { cable, row }); };
  for (const c of site.cables) plug(c, 0);
  const kinds = new Map(site.devices.map((d) => [d.id, d.kind]));
  /** Whether something out in the building is already wired to this jack. */
  const leadsOut = (e: CableEnd): boolean => {
    const cable = taken.get(jackOf(e))?.cable;
    const far = cable && otherEnd(cable, e as PortRef);
    return !!far && (far.type !== 'port' || OUT_THERE.has(kinds.get(far.deviceId) ?? 'other'));
  };

  const ops: Op[] = [];
  const fresh = new Set<Gear>();
  const addresses = new Map<Gear, { ip?: string; mac?: string }>();
  let already = 0;

  const whoHas = (x: End): string => {
    const users = x.jacks.flatMap((e) => taken.get(jackOf(e)) ?? []);
    const rows = [...new Set(users.map((u) => u.row))].filter(Boolean).sort((a, b) => a - b);
    if (rows.length) return `${nameOf(x)} is already used by ${rows.length > 1 ? 'rows' : 'row'} ${listOf(rows.map(String))}.`;
    return `${nameOf(x)} already has a cable in it, going to ${describeEnd(site, otherEnd(users[0].cable, x.jacks[0] as PortRef))}.`;
  };

  /** The parts of a row that belong to the devices: the VLAN on the port, and the addresses. */
  const readExtras = (r: Row, a: End, b: End, cable: Cable): void => {
    const { end } = vlanEnd({ kind: a.gear?.device.kind ?? null, end: a }, { kind: b.gear?.device.kind ?? null, end: b });
    const jack = [cable.a, cable.b].find((e) => e.type === 'port' && end.jacks.some((y) => sameEnd(e, y)));
    const vlan = r.cell('vlan').slice(0, 60).trim();
    if (vlan && jack?.type === 'port' && end.gear?.device.ports[jack.portId]?.vlan !== vlan) ops.push({ op: 'port.update', deviceId: jack.deviceId, portId: jack.portId, patch: { vlan } });
    for (const [side, g] of [['from', a.gear], ['to', b.gear]] as const) for (const what of ['ip', 'mac'] as const) {
      const typed = r.cell(`${side}.${what}`);
      if (!typed || !g) continue;
      const word = what === 'ip' ? 'an IP address' : 'a hardware address (MAC)';
      const value = what === 'ip' ? readIp(typed) : tidyMac(typed);
      const now = addresses.get(g)?.[what] || g.device[what];
      if (!value) problems.push({ row: r.n, message: `${typed} is not ${word}, so it was left out. The cable is still added.` });
      else if (now && now !== value) problems.push({ row: r.n, message: `${g.device.name} already has ${word}, ${now}, so ${value} was left out. The cable is still added.` });
      else if (!now) addresses.set(g, { ...addresses.get(g), [what]: value });
    }
  };

  /** Adds what one row says to the plan, or says why it can't. */
  const useRow = (r: Row): string | null => {
    const far = r.cell('to.device');
    if (!r.cell('to.port') && (EMPTY_WORDS.test(far) || (!far && !r.cell('to.place')))) {
      return far || !(['label', 'kind', 'color', 'length', 'speed'] as const).some((c) => r.cell(c)) ? null : 'This row does not say what is on the far end.';
    }
    const details = readCable(r);
    const [a, b] = (['from', 'to'] as const).map((end) => readEnd(r, end, details.kind === 'power', gearFor));
    if (typeof a === 'string') return a;
    if (typeof b === 'string') return b;
    const same = 'Both ends of this row are the same port.';
    if (!a.gear && !b.gear) return 'One end has to be a port on a device.';
    if (a.gear === b.gear && sameEnd(a.jacks[0], b.jacks[0])) return same;

    const means = (x: End, e: CableEnd): boolean => x.jacks.some((j) => sameEnd(j, e) || isInRoom(site, e, j));
    const isThis = ({ a: e, b: f }: Cable): boolean => (means(a, e) && means(b, f)) || (means(a, f) && means(b, e));
    const old = [...a.jacks, ...b.jacks].map((e) => taken.get(jackOf(e))).find((u) => u && isThis(u.cable));
    if (old?.row) return null; // the same cable listed again, often from its other end
    if (old) {
      const patch = Object.fromEntries(Object.entries(details).filter(([k, v]) => old.cable[k as keyof Cable] !== v));
      if (Object.keys(patch).length) ops.push({ op: 'cable.update', id: old.cable.id, patch }); else already++;
      readExtras(r, a, b, old.cable);
      return null;
    }

    // Only jacks that the same cable could fit into at both ends.
    const clash = (x: End, e: CableEnd, y: End, f: CableEnd): string | null => { const [p, q] = [portAt(x, e), portAt(y, f)]; return p && q ? whyNotJoin(p.kind, q.kind) : null; };
    const fits = (x: End, y: End): End => ({ ...x, jacks: x.jacks.filter((e) => y.jacks.some((f) => !clash(x, e, y, f))) });
    const [near, away] = [fits(a, b), fits(b, a)];
    if (!near.jacks.length) return `${nameOf(a)} can’t be joined to ${nameOf(b)}. ${clash(a, a.jacks[0], b, b.jacks[0])}`;
    // Fixed wiring lands on the back of a panel and patch leads go in the front.
    for (const [x, y] of [[near, away], [away, near]]) if (isPanel(x.gear?.device) && (!y.gear || isPanel(y.gear.device) || OUT_THERE.has(y.gear.device.kind))) {
      x.jacks.reverse();
      // Two far ends on one port is a slip in the sheet. Only wiring from another panel carries on out of the front.
      if (x.jacks.length === 2 && leadsOut(x.jacks[0])) x.jacks.pop();
    }
    const isFree = (e: CableEnd): boolean => !taken.has(jackOf(e));
    const from = near.jacks.find(isFree);
    if (!from) return whoHas(near);
    const to = away.jacks.find((e) => isFree(e) && !sameEnd(e, from) && !clash(near, from, away, e));
    if (!to) return away.jacks.every(isFree) ? same : whoHas(away);

    const unsaid = [near, away].filter((x) => !x.said && x.jacks.length > 1 && !x.gear?.fresh).map((x) => `The spreadsheet did not say which port on ${x.gear?.device.name}.`);
    const [one, two] = [portAt(near, from)?.kind, portAt(away, to)?.kind];
    const kind = details.kind ?? usualCable((one ?? two) as PortKind, (two ?? one) as PortKind);
    const color = details.color ?? usualColour(kind);
    const cable = makeCable({ a: from, b: to, origin: 'import', ...details, kind, ...(color && { color }), notes: [details.notes, ...unsaid].filter(Boolean).join('\n').slice(0, 4000) });
    plug(cable, r.n);
    ops.push({ op: 'cable.add', cable });
    for (const g of [a.gear, b.gear]) if (g?.fresh) { fresh.add(g); kinds.set(g.device.id, g.device.kind); }
    readExtras(r, a, b, cable);
    return null;
  };

  for (const r of sheet.rows) {
    // Leaves room for this row's own changes and one of each equipment type.
    if (ops.length + fresh.size + addresses.size + 50 > MOST) { problems.push({ row: r.n, message: 'This is as much as one import can carry. Add these first, then import the same file again for the rest.' }); break; }
    const wrong = useRow(r);
    const said = problems.at(-1);
    if (wrong && (said?.row !== r.n || said.message !== wrong)) problems.push({ row: r.n, message: wrong });
  }
  if (sheet.open) problems.push({ row: sheet.open, message: 'A quote mark on this row is never closed, so nothing after it could be read.' });

  const templates = new Map([...fresh].filter((g) => !site.templates[g.t.id]).map((g) => [g.t.id, g.t]));
  const all: Op[] = [
    ...[...templates.values()].map((template): Op => ({ op: 'template.put', template })),
    ...[...fresh].map((g): Op => ({ op: 'device.add', device: { ...g.device, ...addresses.get(g) } })),
    ...[...addresses].filter(([g]) => !g.fresh).map(([g, patch]): Op => ({ op: 'device.update', id: g.device.id, patch })),
    ...ops,
  ];
  return { ops: all, summary: sumUp(all, already), problems };
}

function sumUp(ops: Op[], already: number): string {
  const of = (name: Op['op']): number => ops.filter((o) => o.op === name).length;
  const [cables, devices, changed, touched] = [of('cable.add'), of('device.add'), of('cable.update'), of('device.update') + of('port.update')];
  const parts = [cables && count(cables, 'cable'), devices && count(devices, 'new device'), changed && `${cables || devices ? 'changes' : 'Changes'} to ${count(changed, 'cable')}`].filter((x): x is string => !!x);
  if (parts.length) return listOf(parts);
  if (touched) return `Details for ${count(touched, 'device or port', 'devices and ports')}`;
  return already ? `Nothing new. ${already === 1 ? 'That cable is' : `All ${count(already, 'cable')} are`} already in the record` : 'Nothing to add';
}
