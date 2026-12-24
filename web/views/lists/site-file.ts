// Reads a saved site back in, and when a file is no good says what is wrong with it and what to do.
import { SiteFile } from '../../../shared/routes.ts';

/** The most shared/routes.ts lets the server take. */
export const MOST_BYTES = 200 * 1024 * 1024;
export type Opened = { ok: true; file: SiteFile } | { ok: false; problem: string };
const no = (problem: string): Opened => ({ ok: false, problem });

const LOOK_FOR = 'Look for one whose name ends in .farend.json.';
const PARTS: Record<string, string> = { site: 'the site', rooms: 'rooms', racks: 'racks', templates: 'equipment types', devices: 'devices', cables: 'cables', photos: 'photos' };

/** Why a file can't be a saved site, going by its name and size alone. null when it might be one. */
export function wrongFromOutside(name: string, size: number): string | null {
  if (size > MOST_BYTES) return 'That file is bigger than 200 MB, which is the most Farend takes.';
  if (!size) return 'That file is empty. Try another copy of it.';
  if (/\.(csv|tsv|xlsx?|ods|numbers)$/i.test(name)) return 'That is a spreadsheet, not a saved site. Open the site it belongs to, go to Devices, and choose Bring in a spreadsheet.';
  if (/\.(jpe?g|png|webp|heic|gif|pdf|docx?|zip)$/i.test(name)) return `That is not a saved site. ${LOOK_FOR}`;
  return null;
}

export function openSiteFile(text: string): Opened {
  let said: unknown;
  try { said = JSON.parse(text.replace(/^\ufeff/, '')); } catch {
    return no(/^\s*\{\s*"farend"/.test(text) ? 'The end of this file is missing, so it may not have finished downloading. Save it again, or try another copy.' : `That is not a saved site. ${LOOK_FOR}`);
  }
  if (typeof said !== 'object' || said === null || !('farend' in said)) return no(`That is not a saved site. ${LOOK_FOR}`);
  const site = 'site' in said && typeof said.site === 'object' && said.site !== null ? said.site : {};
  if ((typeof said.farend === 'number' && said.farend > 1) || ('schema' in site && typeof site.schema === 'number' && site.schema > 1)) return no('This file was saved by a newer Farend than this one. Update Farend here, then try again.');
  const read = SiteFile.safeParse(said);
  if (read.success) return { ok: true, file: read.data };
  // The first thing wrong, said the way someone could find it: 'devices, number 13, ip'.
  const path = read.error.issues[0]?.path.map(String) ?? [];
  const [part, ...rest] = path[0] === 'site' && path[1] in PARTS ? path.slice(1) : path;
  const at = /^\d+$/.test(rest[0] ?? '') ? `number ${Number(rest[0]) + 1}` : '';
  const where = [PARTS[part] ?? '', at, part === 'photos' || (at && rest.length === 1) ? '' : rest.at(-1) ?? ''].filter(Boolean).join(', ');
  return no(`Part of this file is damaged${where ? ` (${where})` : ''}, so nothing was brought in. Try another copy of it.`);
}
