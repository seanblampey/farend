// The rows of a cable sheet: merged cells filled in, ports taken out of names, and both sides of a patch panel told apart.
import { readIp, readMac } from './addresses.ts';
import type { CableColumn, EndOf } from './columns.ts';
import { readCableKind } from './cells.ts';
import { isGiver, isSupplyHeading } from './headings.ts';
import { isEmptyPort, isNothing, isUnsure } from './marks.ts';
import { isNetworkCard, isSeveral } from './ports.ts';
import { key, PANEL_SIDE, unguard } from './rules.ts';
import type { Opened } from './sheet.ts';
import { tidy } from './table.ts';

export type Row = {
  n: number;
  /** What a cell says, or ''. An end nobody is sure of is a place in words: 'Unknown'. */
  cell: (column: CableColumn) => string;
  heading: (column: CableColumn) => string;
  /** Nothing is plugged in at one end, so there is no cable here. The other end still shows how many ports something has. */
  empty: boolean;
  /** Just as Farend wrote it, so every word in it is meant. */
  ours: boolean;
  /** Whether it is about a power lead, going by its type or else by the headings over its two ends. null when nothing says so. */
  power: boolean | null;
};

const NUMBERED = /^(building|floor|level|room|area|desk|outlet|point|rack|cabinet|(wall|data) \w+)$/i;
/** A bare number along with its heading, because 'Room 3' says more than '3'. */
export const withHeading = (heading: string, s: string): string => (/^\d+$/.test(s) && NUMBERED.test(heading.trim()) ? `${heading.trim()} ${s}` : s);
/** 'Same as the row above', for the things that often are. */
const DITTO = /^(?:["”″〃]|''|ditto|as above|same as above)$/i;
const REPEATS = /(^|\.)(device|place|kind|color|length|speed|vlan|status)$/;
const MOST_NOTES = 4000;

/** What a cell says, or '' for the marks people use when there is nothing to say. At an end those mean something, so there they stay. */
function clean(column: CableColumn, cell: string, heading: string): string {
  const raw = unguard(cell.slice(0, 2 * MOST_NOTES).replace(/\r\n?/g, '\n')).slice(0, MOST_NOTES);
  const s = tidy(raw);
  const isEnd = /\.(device|place)$/.test(column);
  if (!isEnd && (isNothing(s) || (column !== 'notes' && isUnsure(s)))) return '';
  if (column === 'notes') return s && raw;
  if (column.endsWith('.ip') && /^(dhcp|dynamic|static|auto|automatic)$/i.test(s)) return '';
  // Cut to what the record can hold, so that the same sheet finds them again next time.
  if (column.endsWith('.device')) return s.slice(0, 120).trim();
  if (column.endsWith('.port')) return s.replace(/^(\d+)\.0+$/, '$1').slice(0, 60).trim(); // spreadsheets like to turn 7 into 7.0
  return column.endsWith('.place') ? withHeading(heading, s) : s;
}

const IN_ONE = /^(.+?)[\s,:/-]+ports?\s+(\S.*)$/i;
/** One word with a number in it, and maybe what sort of port or which side: '5', 'Gi1/0/5', 'SFP 2', '7 back'. Or a port that only has a name. */
const PORT_WORDS = /^(?:(?:q?sfp\+?|lan|wan|nic|eth|ethernet|uplink|data|outlet|number|no\.?)[ -]?)?(?=\S*\d)[^\s,]+(?:,? \(?(?:back|front|rear)\)?| \([^)]*\))?$|^(?:wan|lan|uplink|mgmt|management|console|in|out)$/i;
/** 'SW1 port 5' in one cell. But a 'Car port camera' is a camera, and 'Car port 2' is where people park. */
function takePort(cell: string): [string, string] | null {
  const [, device, port] = IN_ONE.exec(cell) ?? [];
  return port && !/\bcar$/i.test(device) && (PORT_WORDS.test(port) || (/^\d/.test(port) && isSeveral(port, false))) ? [device, port] : null;
}
const nameUnsure = (s: string): string => (/^\?+$/.test(s) ? 'Unknown' : s);

type Read = { n: number; ours: boolean; values: Map<CableColumn, string>; nothingAt: Set<EndOf> };

/** `isKnown` is whether something on record already has a name, because then a sheet that says it means that. */
export function cableRows(sheet: Opened, isKnown: (name: string) => boolean): Row[] {
  const columns = [...sheet.columns] as [CableColumn, number[]][];
  const heading = (column: CableColumn): string => sheet.heads[sheet.columns.get(column)?.[0] ?? -1] ?? '';
  const last = new Map<CableColumn, string>();
  const above: Partial<Record<EndOf, string>> = {};

  const read = ({ n, cells }: { n: number; cells: string[] }): Read => {
    if (sheet.isOurs(cells)) {
      const words = (i: number): string => unguard((cells[i] ?? '').replace(/\r\n?/g, '\n')).trim();
      return { n, ours: true, values: new Map(columns.map(([column, at]) => [column, column === 'notes' ? unguard((cells[at[0]] ?? '').replace(/\r\n?/g, '\n')) : words(at[0])])), nothingAt: new Set() };
    }
    const values = new Map(columns.map(([column, at]): [CableColumn, string] => {
      const parts = at.map((i) => clean(column, cells[i] ?? '', sheet.heads[i] ?? '')).filter(Boolean);
      const said = parts.some((s) => !isNothing(s)) ? parts.filter((s) => !isNothing(s)) : parts.slice(0, 1);
      const words = said.join(column === 'notes' ? '\n' : ', ');
      return [column, DITTO.test(words) && REPEATS.test(column) ? last.get(column) ?? '' : words];
    }));
    for (const [column, words] of values) if (words) last.set(column, words);
    const cell = (column: CableColumn): string => values.get(column) ?? '';
    const nothingAt = new Set<EndOf>();
    for (const end of ['from', 'via', 'to'] as const) {
      const [device, port, place]: CableColumn[] = [`${end}.device`, `${end}.port`, `${end}.place`];
      const both = !cell(port) && !isKnown(cell(device)) && takePort(cell(device));
      if (both) { values.set(device, both[0]); values.set(port, both[1]); }
      const isBlank = !cell(device) || (isNothing(cell(device)) && !!cell(place) && !isEmptyPort(cell(place)));
      if (isBlank) {
        // An address is better than no name at all. And merged cells come out blank on every row but the first.
        const name = end === 'to' && cell(place) ? '' : (end === 'to' && (readIp(cell('to.ip')) || readMac(cell('to.mac')))) || (cell(port) && above[end]);
        values.set(device, name || '');
      } else if (isNothing(cell(device)) || (!cell(port) && isEmptyPort(cell(device)))) nothingAt.add(end);
      else if (isUnsure(cell(device)) && !isKnown(cell(device))) {
        values.set(place, cell(place) && !isEmptyPort(cell(place)) ? cell(place) : [nameUnsure(cell(device)), cell(port) && `port ${cell(port)}`].filter(Boolean).join(', '));
        values.set(device, '');
        values.set(port, '');
      } else above[end] = cell(device);
      if (!cell(device) && isEmptyPort(cell(place))) nothingAt.add(end);
      if (nothingAt.has(end)) for (const column of [device, port, place]) values.set(column, '');
      values.set(place, nameUnsure(cell(place)));
    }
    return { n, ours: false, values, nothingAt };
  };

  const isPowerList = (['from', 'to'] as const).some((end) => isGiver(heading(`${end}.device`)) || isSupplyHeading(heading(`${end}.port`)));
  const kinds = new Map<string, boolean | null>();
  const isPower = ({ values }: Read): boolean | null => {
    const kind = values.get('kind') ?? '';
    // A power strip that is on the network has a cable of another sort among its leads.
    if (!kind) return isPowerList ? !(['from', 'to'] as const).some((end) => isNetworkCard(values.get(`${end}.port`) ?? '')) : null;
    if (!kinds.has(kind)) { const said = readCableKind(kind); kinds.set(kind, said && said === 'power'); }
    return kinds.get(kind) ?? null;
  };
  return sheet.under.flatMap((line) => { const r = read(line); return sidesOf(r, heading, isPower(r)); });
}

/** A patch schedule says in one row what is on both sides of a panel. That is two cables: the lead in front and the wiring behind. */
function sidesOf({ n, ours, values, nothingAt }: Read, heading: Row['heading'], power: Row['power']): Row[] {
  const cell = (column: CableColumn): string => values.get(column) ?? '';
  const row = { n, ours, power, heading, cell, empty: nothingAt.has('from') || nothingAt.has('to') };
  if (!cell('via.device')) return [row];
  const [lead, run] = [!!cell('from.device'), !!(cell('to.device') || cell('to.place'))];
  /** The row with the panel standing in for one of its ends. */
  const half = (end: 'from' | 'to', side: string, keeps: (column: CableColumn) => boolean): Row => {
    const at = (column: CableColumn): CableColumn => column.replace(`${end}.`, 'via.') as CableColumn;
    const other = end === 'from' ? 'to' : 'from';
    return {
      n, ours, power, empty: nothingAt.has(other), heading: (column) => heading(at(column)),
      cell: (column) => {
        const s = column.includes('.') || keeps(column) ? cell(at(column)) : '';
        return s && at(column) === 'via.port' && !PANEL_SIDE.test(s) ? `${s} ${side}` : s;
      },
    };
  };
  // Both have the label. What is written down is mostly about the far end, and the rest is about the lead.
  return [
    ...(lead ? [half('to', 'front', (c) => !run || c !== 'notes')] : []),
    ...(run || !lead ? [half('from', 'back', (c) => !lead || c === 'label' || c === 'kind' || c === 'notes')] : []),
  ];
}
