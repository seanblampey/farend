// Works out what a dropped file really is before anyone tries to read it as a spreadsheet, and says what to do when it isn't one.

const MOST = 10 * 1024 * 1024;
const starts = (bytes: Uint8Array, text: string, at = 0): boolean => [...text].every((ch, i) => bytes[at + i] === ch.charCodeAt(0));

const EXCEL = 'That is an Excel workbook. In Excel choose Save as, pick CSV UTF-8, and use that file. Or copy the cells in Excel and paste them here.';
const EMPTY = 'That file is empty. If it is still open in Excel, save it there first and then choose it again.';
const PICTURE = 'There are no rows to read in a photo. To keep it with this site, close this window, pick a rack, device or cable and add it under Photos.';

/** Every kind of file people drop here by mistake, going by what is inside it as names can lie. Checked in order. */
const KINDS: { is: (bytes: Uint8Array, name: string, type: string) => boolean; advice: string }[] = [
  {
    is: (b, name, type) => type.startsWith('image/') || starts(b, 'ÿØÿ') || starts(b, '\u0089PNG') || starts(b, 'GIF8') || (starts(b, 'RIFF') && starts(b, 'WEBP', 8))
      || (starts(b, 'ftyp', 4) && /\.(hei[cf]|avif)$/.test(name)),
    advice: PICTURE,
  },
  { is: (b, _name, type) => /^(video|audio)\//.test(type) || starts(b, 'ftyp', 4), advice: 'That is a recording, so there are no rows to read in it. Choose a spreadsheet saved as a CSV file.' },
  { is: (b) => starts(b, '%PDF'), advice: 'That is a PDF, and Farend can’t read a table out of one. Open the spreadsheet it was made from and save that as a CSV file, or copy its rows and paste them here.' },
  { is: (b, name) => starts(b, 'PK') && name.endsWith('.numbers'), advice: 'That is a Numbers spreadsheet. In Numbers choose File, Export To, CSV, and use that file. Or copy the cells and paste them here.' },
  { is: (b, name) => starts(b, 'PK') && name.endsWith('.ods'), advice: 'That is a LibreOffice spreadsheet. Choose File, Save As, pick Text CSV, and use that file. Or copy the cells and paste them here.' },
  { is: (b, name) => starts(b, 'PK') && /\.(xls[xmb]?|xltx)$/.test(name), advice: EXCEL },
  { is: (b, name) => (starts(b, 'PK') || starts(b, 'ÐÏ\u0011à')) && /\.(docx?|pptx?|odt|vsdx?)$/.test(name), advice: 'That is a document, not a spreadsheet. If it has a table of cables in it, copy the table and paste it here.' },
  { is: (b) => starts(b, 'ÐÏ\u0011à'), advice: EXCEL },
  { is: (b) => starts(b, 'PK\u0003\u0004') || starts(b, '\u001F\u008B') || starts(b, '7z') || starts(b, 'Rar!'), advice: 'That is a compressed file. Unpack it first, then choose the CSV file inside.' },
  { is: (b) => /^\s*\{\s*"farend"/.test(new TextDecoder().decode(b.slice(0, 200))), advice: 'That is a whole site saved from Farend, not a spreadsheet. Go to your list of sites to bring it in.' },
];

/** UTF-16 is what Excel saves as 'Unicode text'. Without a mark at the front, every second byte being empty gives it away. */
function wide(b: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  if (b[0] === 0xFF && b[1] === 0xFE) return 'utf-16le';
  if (b[0] === 0xFE && b[1] === 0xFF) return 'utf-16be';
  const start = b.slice(0, 200);
  const empty = (odd: number): number => start.filter((x, i) => i % 2 === odd && x === 0).length;
  if (start.length < 4) return null;
  return empty(1) > start.length * 0.4 && empty(0) === 0 ? 'utf-16le' : empty(0) > start.length * 0.4 && empty(1) === 0 ? 'utf-16be' : null;
}

/** What to do instead with a file that can't be used, or null when it can be read. The first few thousand bytes are enough to tell. */
export function whyNotRead(file: { name: string; type: string; size: number }, bytes: Uint8Array): string | null {
  if (!file.size) return EMPTY;
  const wrong = KINDS.find((k) => k.is(bytes, file.name.toLowerCase(), file.type));
  if (wrong) return wrong.advice;
  if (file.size > MOST) return `That file is ${Math.round(file.size / 1024 / 1024)} MB, far more than a list of cables needs. Save only the sheet with the cables in it as a CSV file, and use that.`;
  if (!wide(bytes) && bytes.slice(0, 4000).includes(0)) return 'Farend can’t read that kind of file. Save the spreadsheet as a CSV file, or copy its cells and paste them here.';
  return null;
}

/** The words in a file, whichever way its spreadsheet saved them. Older Excel leaves out UTF-8, which would turn é into rubbish. */
export function decode(bytes: Uint8Array): string {
  const two = wide(bytes);
  if (two) return new TextDecoder(two).decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

/** Opens a file someone chose or dropped. Only the start of it is read until it looks like a spreadsheet, however big it is. */
export async function openSheet(file: File): Promise<{ text: string } | { advice: string }> {
  try {
    const advice = whyNotRead(file, new Uint8Array(await file.slice(0, 4096).arrayBuffer()));
    if (advice) return { advice };
    const text = decode(new Uint8Array(await file.arrayBuffer()));
    return text.replace('\uFEFF', '').trim() ? { text } : { advice: EMPTY };
  } catch { return { advice: 'This browser couldn’t open that file. Check it is still there and that nothing else has it locked, then choose it again.' }; }
}

/** What to copy instead when what was pasted can't be rows, or null when it might be. */
export function whyNotPasted(text: string): string | null {
  if (!text.trim()) return 'There was nothing to paste. Copy the cells in your spreadsheet first, headings too.';
  return /[\t,;\n]/.test(text.trim()) ? null : 'That is only one cell. Select the whole table in your spreadsheet, headings too, then copy it and paste it here.';
}
