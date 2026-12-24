// LibreOffice and OpenOffice workbooks: .ods. Everything is in one file, and what repeats is written once with a count.
import { MOST_COLUMNS } from '../table.ts';
import { Rows, type Book } from './cells.ts';
import { dateWords, plainNumber } from './numbers.ts';
import { damaged } from './trouble.ts';
import { readXml, textOf } from './xml.ts';
import type { Zip } from './zip.ts';

/** Comments and drawings sit inside a cell without being what it says. Copies of tables in other files come after the sheets. */
const BESIDE = new Set(['annotation', 'frame', 'custom-shape', 'g', 'control', 'connector', 'rect', 'line', 'caption', 'shapes', 'forms', 'ruby-text', 'dde-links', 'tracked-changes']);
const times = (s: string): number => { const n = Number(s); return Number.isInteger(n) && n > 0 ? n : 1; };

/** What a number looks like in its cell, without the ways of writing it that change from one country to the next. */
function numberSeen(shown: string, value: string): string {
  const n = Number(value);
  if (!value || Number.isNaN(n)) return shown;
  if (!shown || /^[-\d.,'\s]*e[+-]?\d+$/i.test(shown) || /^#+$/.test(shown)) return plainNumber(n);
  if (!/^-?\d[\d.,' \u00a0\u202f]*$/.test(shown)) return shown;
  const digits = shown.replace(/\D/g, '');
  const after = /[.,](\d+)$/.exec(shown)?.[1].length ?? 0;
  for (const places of [Math.min(after, 20), 0]) { const plain = Math.abs(n).toFixed(places); if (plain.replace('.', '') === digits) return `${n < 0 ? '-' : ''}${plain}`; }
  return shown; // '00012'
}

export async function openOds(zip: Zip): Promise<Book> {
  const bytes = await zip.read('content.xml');
  if (!bytes) throw damaged();
  const sheets: { name: string; style: string; rows: Rows }[] = [];
  const hiddenStyles = new Set<string>();
  let [style, family, tables, beside, paragraphs, n, column, repeat, rowRepeat, spans] = ['', '', 0, 0, 0, 1, 0, 1, 1, 1];
  let [inCell, kind, value, date, truth, words, isError, isFirst] = [false, '', '', '', '', '', false, true];

  const said = (): string => {
    if (isError || /^(#(N\/A|REF!|NAME\?|VALUE!|DIV\/0!|NUM!|NULL!)|Err:\d+)$/.test(words)) return '';
    if (kind === 'float') return numberSeen(words, value);
    if (kind === 'boolean') return truth === 'true' ? 'TRUE' : 'FALSE';
    if (kind !== 'date') return words;
    const d = new Date(date.includes('T') ? `${date.slice(0, 19)}Z` : `${date}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? words : dateWords(d, 'date-time');
  };

  readXml(textOf(bytes), {
    open: (tag) => {
      if (beside || BESIDE.has(tag.name)) { beside++; return; }
      switch (tag.name) {
        case 'style': [style, family] = [tag.get('name'), tag.get('family')]; break;
        case 'table-properties': if (family === 'table' && tag.get('display') === 'false') hiddenStyles.add(style); break;
        case 'table':
          // A table inside a cell belongs to that cell.
          if (inCell) { beside++; break; }
          tables++;
          sheets.push({ name: tag.get('name'), style: tag.get('style-name'), rows: new Rows() });
          n = 1;
          break;
        case 'table-row': if (tables) [column, rowRepeat] = [0, times(tag.get('number-rows-repeated'))]; break;
        case 'table-cell': case 'covered-table-cell':
          if (!tables) break;
          inCell = true;
          [repeat, spans] = [times(tag.get('number-columns-repeated')), times(tag.get('number-rows-spanned'))];
          [kind, value, date, truth, words, isFirst] = [tag.get('value-type'), tag.get('value'), tag.get('date-value'), tag.get('boolean-value'), tag.get('string-value'), true];
          // LibreOffice writes the kind twice, and only the second one knows about formulas that went wrong.
          isError = kind === 'error' || tag.get('calcext:value-type') === 'error';
          break;
        case 'p': case 'h': if (inCell) { if (!isFirst) words += '\n'; else words = ''; isFirst = false; paragraphs++; } break;
        case 's': if (paragraphs) words += ' '.repeat(Math.min(1000, times(tag.get('c')))); break;
        case 'tab': if (paragraphs) words += '\t'; break;
        case 'line-break': if (paragraphs) words += '\n'; break;
      }
    },
    text: (s) => { if (paragraphs && !beside) words += s; },
    close: (name) => {
      if (beside) { beside--; return; }
      const rows = sheets.at(-1)?.rows;
      if (name === 'p' || name === 'h') { if (inCell) paragraphs--; } else if (name === 'table') tables--;
      else if ((name === 'table-cell' || name === 'covered-table-cell') && tables && rows) {
        const cell = said();
        if (cell) for (let i = 0; i < repeat && column + i < MOST_COLUMNS; i++) rows.put(column + i, cell);
        if (spans > 1) rows.merge(n, n + spans - 1, column);
        column += repeat;
        inCell = false;
      } else if (name === 'table-row' && tables && rows) { rows.end(n, rowRepeat); n += rowRepeat; }
    },
  });
  if (!sheets.length) throw damaged();
  return { sheets: sheets.map(({ name, style: s, rows }) => { const grid = rows.grid(); return { name, hidden: hiddenStyles.has(s), read: async () => grid }; }) };
}
