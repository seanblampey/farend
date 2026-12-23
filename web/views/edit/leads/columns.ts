// Words for the import window about a spreadsheet's columns and rows. Which column is which is up to shared/csv.ts.
import type { Column } from '../../../../shared/csv.ts';

/** What a column was read as, in the words Farend uses for its own headings. */
export const COLUMN_WORDS: Record<Column, string> = {
  'from.device': 'From device', 'from.port': 'From port', 'from.place': 'From place', 'from.ip': 'From device’s IP', 'from.mac': 'From device’s MAC',
  'via.device': 'Patch panel', 'via.port': 'Jack on the panel', 'via.place': 'Place of the panel', 'via.ip': 'Panel’s IP', 'via.mac': 'Panel’s MAC',
  'to.device': 'To device', 'to.port': 'To port', 'to.place': 'To place', 'to.ip': 'To device’s IP', 'to.mac': 'To device’s MAC',
  label: 'Label', kind: 'Type', color: 'Colour', length: 'Length', unit: 'Unit for the length', speed: 'Speed', watts: 'Power', vlan: 'VLAN', status: 'Status', flag: 'Flagged because', notes: 'Notes',
};

const LONGEST = 70;
/** What a row says, short enough to recognise it by. */
export function rowWords(cells: string[]): string {
  const words = cells.filter(Boolean).slice(0, 4).join(', ');
  return words.length > LONGEST ? `${words.slice(0, LONGEST - 2).trimEnd()}…` : words;
}

/** Keeps a number on the same line as its word, so that a line never starts or ends with '1' or '17.' */
export const unbroken = (words: string): string => words.replace(/(\d) (?=[A-Za-z])|\b(port|row) (?=\d)/g, (x) => `${x.trimEnd()}\u00a0`);
