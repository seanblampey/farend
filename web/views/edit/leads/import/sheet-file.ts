// What a chosen file really is, going by what is inside it because names can lie, and what to do when it can't be read.
import type { Trouble } from '../../../../../shared/csv.ts';

/** Why nothing can be read. 'gone' is when the browser couldn't get at the file, and 'broken' when Farend itself gave up. */
export type Why = Trouble | 'empty' | 'picture' | 'recording' | 'pdf' | 'page' | 'link' | 'site' | 'other' | 'gone' | 'broken';

const PASTE = 'Or copy the cells and paste them here.';
export const ADVICE: Record<Why, string> = {
  empty: 'That file is empty. If it is still open in Excel, save it there first and then choose it again.',
  picture: 'There are no rows to read in a photo. To keep it with this site, close this window, pick a rack, device or cable and add it under Photos.',
  recording: 'That is a recording, so there are no rows to read in it. Choose a spreadsheet instead.',
  pdf: 'That is a PDF, and Farend can’t read a table out of one. Choose the spreadsheet it was made from, or copy its rows and paste them here.',
  page: `There is a web page inside that file, whatever its name says. Open it in Excel, choose Save as, pick Excel Workbook, and use that file. ${PASTE}`,
  link: `That is only a link to a Google Sheet, with none of its rows in it. Open it, choose File, Download, Microsoft Excel, and use that file. ${PASTE}`,
  site: 'That is a whole site saved from Farend, not a spreadsheet. Go to your list of sites to bring it in.',
  numbers: `That is a Numbers spreadsheet. In Numbers choose File, Export To, Excel, and use that file. ${PASTE}`,
  old: `That is the kind of file Excel made before 2007. Open it in Excel, choose Save as, pick Excel Workbook, and use that file. ${PASTE}`,
  password: `That workbook has a password on it. Open it in Excel, take the password off under File, Info, Protect Workbook, then save it and choose it again. ${PASTE}`,
  'old-or-password': `That is either a very old Excel file or one with a password on it. Open it in Excel, take off the password if there is one, choose Save as, pick Excel Workbook, and use that file. ${PASTE}`,
  binary: `That is a binary workbook. In Excel choose Save as, pick Excel Workbook, and use that file. ${PASTE}`,
  document: 'That is a document, not a spreadsheet. If it has a table in it, copy the table and paste it here.',
  zip: 'That is a compressed file. Unpack it first, then choose the spreadsheet inside.',
  'too-big': 'There is far more in that file than a list of cables or devices needs. Save only the sheet with the list in it as a file of its own, and use that.',
  damaged: `That file is damaged, or only part of it is there. Save it again in the program it came from, and choose the new one. ${PASTE}`,
  other: 'Farend can’t read that kind of file. Choose an Excel, LibreOffice or CSV file, or copy the cells and paste them here.',
  gone: 'This browser couldn’t open that file. Check it is still there and that nothing else has it locked, then choose it again.',
  broken: 'Farend couldn’t make sense of that. Copy the cells in your spreadsheet and paste them here instead.',
};

const MB = 1024 * 1024;
/** Text takes up far more room than the same rows in a workbook, but a workbook can have pictures in it too. */
const [MOST_TEXT, MOST_BOOK] = [10 * MB, 50 * MB];

const starts = (bytes: Uint8Array, text: string, at = 0): boolean => [...text].every((ch, i) => bytes[at + i] === ch.charCodeAt(0));
const words = (bytes: Uint8Array): string => new TextDecoder().decode(bytes.slice(0, 1500)).trimStart();
type File = { name: string; type: string; size: number };

/** Every kind of file people drop here by mistake. Checked in order. */
const KINDS: [Why, (bytes: Uint8Array, name: string, type: string) => boolean][] = [
  ['picture', (b, name, type) => type.startsWith('image/') || starts(b, 'ÿØÿ') || starts(b, '\u0089PNG') || starts(b, 'GIF8') || (starts(b, 'RIFF') && starts(b, 'WEBP', 8)) || (starts(b, 'ftyp', 4) && /\.(hei[cf]|avif)$/.test(name))],
  ['recording', (b, _name, type) => /^(video|audio)\//.test(type) || starts(b, 'ftyp', 4)],
  ['pdf', (b) => starts(b, '%PDF')],
  ['zip', (b) => starts(b, '\u001F\u008B') || starts(b, '7z¼¯') || starts(b, 'Rar!')],
  ['site', (b) => /^\{\s*"farend"/.test(words(b))],
  ['link', (b, name) => name.endsWith('.gsheet') || /^\{[^}]*(docs\.google\.com|"doc_id")/.test(words(b))],
  ['old', (b) => /^<\?xml[^]*(progid="Excel\.Sheet"|<([a-z]+:)?Workbook[\s>])/.test(words(b))],
  ['page', (b) => /^<(!doctype|!--|\?xml|html|head|meta|style|table|div)\b/i.test(words(b)) || /^<!(doctype|--)/i.test(words(b))],
];

/** A workbook from Excel, LibreOffice or Numbers, going by its first few letters. Some documents and compressed files start the same way. */
const isPacked = (b: Uint8Array): boolean => starts(b, 'PK\u0003\u0004') || starts(b, 'PK\u0005\u0006') || starts(b, 'ÐÏ\u0011à');

/** UTF-16 is what Excel saves as 'Unicode text'. Without a mark at the front, every second byte being empty gives it away. */
function wide(b: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  if (b[0] === 0xFF && b[1] === 0xFE) return 'utf-16le';
  if (b[0] === 0xFE && b[1] === 0xFF) return 'utf-16be';
  const start = b.slice(0, 200);
  const empty = (odd: number): number => start.filter((x, i) => i % 2 === odd && x === 0).length;
  if (start.length < 4) return null;
  return empty(1) > start.length * 0.4 && empty(0) === 0 ? 'utf-16le' : empty(0) > start.length * 0.4 && empty(1) === 0 ? 'utf-16be' : null;
}

/** Why a file can't be used, or null when it is worth opening. The first few thousand bytes are enough to tell. */
export function whyNotOpen(file: File, start: Uint8Array): Why | null {
  if (!file.size) return 'empty';
  const wrong = KINDS.find(([, is]) => is(start, file.name.toLowerCase(), file.type));
  if (wrong) return wrong[0];
  if (file.size > (isPacked(start) ? MOST_BOOK : MOST_TEXT)) return 'too-big';
  return !isPacked(start) && !wide(start) && start.includes(0) ? 'other' : null;
}

/** The words in a file saved as text, whichever way its spreadsheet did that. Older Excel leaves out UTF-8, which would turn é into rubbish. */
export function decode(bytes: Uint8Array): string {
  const two = wide(bytes);
  if (two) return new TextDecoder(two).decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

/** What to copy instead when what was pasted can't be rows, or null when it might be. */
export function whyNotPasted(text: string): string | null {
  if (!text.trim()) return 'There was nothing to paste. Copy the cells in your spreadsheet first, headings too.';
  return /[\t,;\n]/.test(text.trim()) ? null : 'That is only one cell. Select the whole table in your spreadsheet, headings too, then copy it and paste it here.';
}
