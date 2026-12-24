// Words for the import window about a spreadsheet's columns and rows. Which column is which is up to shared/csv.ts.
import { canSpread, type About, type Column, type DeviceFact, type Said } from '../../../../../shared/csv.ts';

/** What a column was read as, in the words Farend uses for its own headings. */
export const COLUMN_WORDS: Record<Column, string> = {
  'from.device': 'From device', 'from.port': 'From port', 'from.place': 'From place', 'from.ip': 'From device’s IP', 'from.mac': 'From device’s MAC',
  'via.device': 'Patch panel', 'via.port': 'Jack on the panel', 'via.place': 'Place of the panel', 'via.ip': 'Panel’s IP', 'via.mac': 'Panel’s MAC',
  'to.device': 'To device', 'to.port': 'To port', 'to.place': 'To place', 'to.ip': 'To device’s IP', 'to.mac': 'To device’s MAC',
  label: 'Label', kind: 'Type', color: 'Colour', length: 'Length', unit: 'Unit for the length', speed: 'Speed', watts: 'Power', vlan: 'VLAN', status: 'Status', flag: 'Flagged because', notes: 'Notes',
  'device.name': 'Name', 'device.kind': 'Kind', 'device.maker': 'Maker', 'device.model': 'Model', 'device.place': 'Place', 'device.room': 'Room', 'device.rack': 'Rack', 'device.u': 'Rack unit', 'device.ip': 'IP',
  'device.mac': 'Hardware address (MAC)', 'device.hostname': 'Hostname', 'device.serial': 'Serial number', 'device.asset': 'Asset tag', 'device.firmware': 'Firmware', 'device.link': 'Web page', 'device.status': 'Status',
  'device.flag': 'Flagged because', 'device.notes': 'Notes',
};

/** Everything a column can be, in the order people look for it. */
export const CHOICES: Record<About, { name: string; columns: Column[] }[]> = {
  cables: [
    { name: 'One end', columns: ['from.device', 'from.port', 'from.place', 'from.ip', 'from.mac'] },
    { name: 'The far end', columns: ['to.device', 'to.port', 'to.place', 'to.ip', 'to.mac'] },
    { name: 'The cable itself', columns: ['label', 'kind', 'color', 'length', 'unit', 'speed', 'watts', 'vlan', 'status', 'flag', 'notes'] },
    { name: 'A patch panel in between', columns: ['via.device', 'via.port', 'via.place', 'via.ip', 'via.mac'] },
  ],
  devices: [
    { name: 'What it is', columns: ['device.name', 'device.kind', 'device.maker', 'device.model'] },
    { name: 'Where it is', columns: ['device.place', 'device.room', 'device.rack', 'device.u'] },
    { name: 'On the network', columns: ['device.ip', 'device.mac', 'device.hostname', 'device.link'] },
    { name: 'For the record', columns: ['device.serial', 'device.asset', 'device.firmware', 'device.status', 'device.flag', 'device.notes'] },
  ],
};

/**
 * What somebody has said about the columns, once they have said what one more of them holds. Nothing goes in about the others, so that those are worked out again around it.
 * Only places and notes can be in several columns, so anything else moves over.
 */
export const nowHold = (said: Said, i: number, as: Column | null): Said =>
  Array.from({ length: Math.max(said.length, i + 1) }, (_, at) => (at === i ? as : as && said[at] === as && !canSpread(as) ? undefined : said[at]));

const FACT_WORDS: Partial<Record<DeviceFact, string>> = { ip: 'IP address', mac: 'MAC', hostname: 'network name', link: 'web page', serial: 'serial number', asset: 'asset tag', flag: 'reason for the flag' };
/** A fact in the middle of a sentence. */
export const factWords = (fact: DeviceFact): string => FACT_WORDS[fact] ?? fact;

const LONGEST = 70;
/** What a row says, short enough to recognise it by. */
export function rowWords(cells: string[]): string {
  const words = cells.filter(Boolean).slice(0, 4).join(', ');
  return words.length > LONGEST ? `${words.slice(0, LONGEST - 2).trimEnd()}…` : words;
}

/** Keeps a number on the same line as its word, so that a line never starts or ends with '1' or '17.' */
export const unbroken = (words: string): string => words.replace(/(\d) (?=[a-z])|\b(port|row|unit) (?=\d)/gi, (x) => `${x.trimEnd()}\u00a0`);
