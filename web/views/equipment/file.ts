// Swapping equipment with other people: one type, one small file.
import { LIBRARY } from '../../../shared/library/index.ts';
import { newId } from '../../../shared/make.ts';
import { Template } from '../../../shared/schema.ts';
import { fullName } from './glance.ts';

const NOT_OURS = 'That isn’t an equipment file from Farend. Choose one that was saved from an equipment page. Its name ends in .json.';
const LARGEST = 400_000;

/** 'Ubiquiti USW-24-PoE' becomes 'ubiquiti-usw-24-poe.json'. */
export const fileName = (t: Template): string => `${fullName(t).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'equipment'}.json`;
export const writeFile = (t: Template): string => `${JSON.stringify({ farend: 1, equipment: t }, null, 2)}\n`;

/** Only ever a page on the web. Anything else in that field could do harm when someone clicks it. */
export const safeSource = (source: string): string => (/^https?:\/\//i.test(source) ? source : '');

/** Reads a file someone was sent. Throws an Error whose message can be shown as it is. */
export function readFile(text: string): Template {
  if (text.length > LARGEST) throw new Error('That file is far too big to be one piece of equipment.');
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error(NOT_OURS); }
  if (typeof raw !== 'object' || raw === null) throw new Error(NOT_OURS);
  const file = raw as { farend?: unknown; equipment?: unknown; site?: unknown };
  if (typeof file.farend === 'number' && file.farend > 1) throw new Error('That file was made by a newer Farend. Update this one, then bring the file in again.');
  if (file.farend === 1 && file.site) throw new Error('That file holds a whole site. Bring it in from the list of sites instead.');
  if (file.farend !== 1 || typeof file.equipment !== 'object' || file.equipment === null) throw new Error(NOT_OURS);
  const { source } = file.equipment as { source?: unknown };
  const read = Template.safeParse({ ...file.equipment, source: typeof source === 'string' ? safeSource(source) : '' });
  if (!read.success || new Set(read.data.groups.map((g) => g.id)).size !== read.data.groups.length) throw new Error('Something in that file is damaged, so Farend can’t draw it. Ask for it to be saved and sent again.');
  return { ...read.data, custom: true };
}

const content = (t: Template): string => JSON.stringify([t.maker, t.model, t.kind, t.form, t.units, t.width, t.height, t.depth, t.finish, t.groups]);

/** Something with the same details may be here already. Otherwise it is new, under a new id if its own is taken. */
export function settle(t: Template, mine: Template[]): { already: Template } | { add: Template } {
  const all = [...mine, ...LIBRARY];
  const already = all.find((x) => content(x) === content(t));
  if (already) return { already };
  return { add: all.some((x) => x.id === t.id) ? { ...t, id: newId('t') } : t };
}

/** Hands a file to the browser to keep. */
export function saveFile(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
