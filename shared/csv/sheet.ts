// Taking a spreadsheet apart: what separates the cells, which row holds the headings, and what each column is.
import { tidyMac } from '../make.ts';
import { Ip } from '../schema.ts';
import { unguard } from './write.ts';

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
export type EndOf = 'from' | 'via' | 'to';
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
export const readIp = (s: string): string => Ip.safeParse(s.replace(/\/\d+$/, '')).data ?? '';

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

export type Row = { n: number; cell: (column: Column) => string; heading: (column: Column) => string };
export type Sheet = { rows: Row[]; open: number };

export const EMPTY_WORDS = /^(spare|empty|unused|free|vacant|not used|available)$/i;
export const PANEL_SIDE = /^(.*?)[\s,(]*\b(back|rear|front)\b\)?$/i;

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
export function readSheet(text: string): Sheet | string {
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
