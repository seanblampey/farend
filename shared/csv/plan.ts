// Turns a spreadsheet into the changes it would make, without making them.
import type { Op, Site } from '../schema.ts';
import { count, listOf } from '../words.ts';
import { cableRows } from './cable-rows.ts';
import { hasBothEnds, hasNames, type About } from './columns.ts';
import type { Choices, Difference } from './devices/change.ts';
import type { NewRack } from './devices/places.ts';
import { planDevices } from './devices/plan.ts';
import type { Problem } from './limits.ts';
import { planCables } from './plan-cables.ts';
import { key, remembering } from './rules.ts';
import { openSheet, type Opened, type SheetOptions } from './sheet.ts';
import type { Grid } from './table.ts';

export type CsvPlan = {
  /** What there is one of on each row. */
  about: About;
  ops: Op[];
  /** What will happen, in words: '12 cables and 3 new devices'. */
  summary: string;
  /** Rows that can't be used, with the spreadsheet row number and the reason. */
  problems: Problem[];
  /** Why nothing can be read yet: no cells at all, no telling which column is which, or no rows under the headings. */
  stuck: 'empty' | 'columns' | 'rows' | null;
  /** The first row there was no room for in one change. Bring the sheet in again after this for the rest. */
  stopsAt: number | null;
  /** What the sheet and the record don't agree on, and which of the two goes in. */
  differs: Difference[];
  /** Which of the two that is, unless somebody says otherwise. */
  keep: 'sheet' | 'record';
  /** Racks the sheet names that aren't on record. They are only made when somebody says how tall they are. */
  racks: NewRack[];
  /** What is worth knowing about the sheet as a whole. */
  remarks: string[];
};
export type PlanOptions = SheetOptions & Choices;

/** Reads a spreadsheet and works out the changes, without making them. */
export const planCsv = (site: Site, input: string | Grid, options: PlanOptions = {}): CsvPlan => remembering(() => plan(site, input, options));

function plan(site: Site, input: string | Grid, options: PlanOptions): CsvPlan {
  const sheet = openSheet(input, options);
  const { about } = sheet;
  const top = sheet.top || 1;
  const stuck = whyStuck(sheet);
  const nothing: Pick<CsvPlan, 'differs' | 'keep' | 'racks' | 'remarks'> = { differs: [], keep: options.keep ?? (sheet.ours ? 'sheet' : 'record'), racks: [], remarks: [] };
  if (stuck) return { about, ops: [], summary: 'Nothing to add', problems: [{ row: top, message: STUCK[stuck](about) }], stuck, stopsAt: null, ...nothing };
  const known = new Set(site.devices.map((d) => key(d.name)));
  const { already, ...done } = { ...nothing, ...(about === 'devices' ? planDevices(site, sheet, options, nothing.keep) : planCables(site, cableRows(sheet, (name) => known.has(key(name))))) };
  const { problems } = done;
  if (sheet.grid.open) problems.push({ row: sheet.grid.open, message: 'A quote mark on this row is never closed, so nothing after it could be read.' });
  if (sheet.grid.cut) problems.push({ row: sheet.grid.cut, message: 'This is as far as Farend reads. Put the rows from here on in a sheet of their own.' });
  return { about, summary: about === 'devices' ? sumUpDevices(done.ops, already) : sumUp(done.ops, already), stuck: null, ...done };
}

function whyStuck({ about, grid, columns, under }: Opened): CsvPlan['stuck'] {
  if (!grid.rows.some((r) => r.cells.some((c) => c.trim()))) return 'empty';
  if (!(about === 'devices' ? hasNames(columns) : hasBothEnds(columns))) return 'columns';
  return under.length || grid.open ? null : 'rows';
}
const STUCK: Record<NonNullable<CsvPlan['stuck']>, (about: About) => string> = {
  empty: () => 'There is nothing in this sheet.',
  columns: (about) => (about === 'devices' ? 'Farend can’t tell which column holds the name of each device.' : 'Farend can’t tell which columns hold the two ends of each cable.'),
  rows: () => 'There are no rows under the headings.',
};

/** The end of 'Nothing new. All 12 devices are already in the record'. */
const allThere = (n: number, thing: string): string => (n ? `Nothing new. ${n === 1 ? `That ${thing} is` : `All ${count(n, thing)} are`} already in the record` : 'Nothing to add');

function sumUpDevices(ops: Op[], already: number): string {
  const of = (name: Op['op']): number => ops.filter((o) => o.op === name).length;
  const changed = new Set(ops.flatMap((o) => (o.op === 'device.update' ? o.id : []))).size;
  const devices = of('device.add');
  const parts = [devices && count(devices, 'new device'), changed && `${devices ? 'changes' : 'Changes'} to ${count(changed, 'device')}`, of('room.add') && count(of('room.add'), 'new room'), of('rack.add') && count(of('rack.add'), 'new rack')].filter((x): x is string => !!x);
  return parts.length ? listOf(parts, parts.length) : allThere(already, 'device');
}

function sumUp(ops: Op[], already: number): string {
  const of = (name: Op['op']): number => ops.filter((o) => o.op === name).length;
  const [cables, devices, changed, touched] = [of('cable.add'), of('device.add'), of('cable.update'), of('device.update') + of('port.update')];
  const parts = [cables && count(cables, 'cable'), devices && count(devices, 'new device'), changed && `${cables || devices ? 'changes' : 'Changes'} to ${count(changed, 'cable')}`].filter((x): x is string => !!x);
  if (parts.length) return listOf(parts);
  if (touched) return `Details for ${count(touched, 'device or port', 'devices and ports')}`;
  return allThere(already, 'cable');
}
