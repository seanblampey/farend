// Telling a row that Farend wrote from one that somebody typed. Every word in one of ours is meant, even 'None' and 'Unknown'.
import { CABLE_KINDS, DEVICE_KINDS, STATUS_WORDS } from '../words.ts';
import type { About } from './columns.ts';

export const CABLE_HEADS = ['From device', 'From port', 'To device', 'To port', 'Label', 'Type', 'Colour', 'Length (m)', 'Speed', 'Power (W)', 'VLAN', 'Status', 'Flagged because', 'Notes', 'From place', 'To place'] as const;
export const DEVICE_HEADS = ['Name', 'Kind', 'Maker', 'Model', 'Place', 'Status', 'Flagged because', 'IP', 'Hardware address (MAC)', 'Hostname', 'Serial number', 'Asset tag', 'Firmware', 'Web page', 'Notes'] as const;

// A cable nobody has said the type of has nothing in that cell.
const [KINDS, STATUSES, LEADS] = [Object.values(DEVICE_KINDS).map((k) => k.one), Object.values(STATUS_WORDS), [...Object.values(CABLE_KINDS), '']].map((all) => new Set<string>(all));

/** Which of Farend's own two sheets this is, going by its headings. Columns can have been moved, added or taken out. */
export function oursOf(heads: string[]): About | null {
  const has = (...all: string[]): boolean => all.every((h) => heads.includes(h));
  if (has('From device', 'To device', 'Power (W)', 'Flagged because')) return 'cables';
  return has('Name', 'Kind', 'Hardware address (MAC)', 'Flagged because') ? 'devices' : null;
}

/** Whether a row is just as Farend writes them. An empty sheet that people fill in has the same headings, so those aren't enough. */
export function wroteThis(heads: string[], about: About): (cells: string[]) => boolean {
  if (oursOf(heads) !== about) return () => false;
  const at = new Map(heads.map((h, i) => [h, i]));
  return (cells) => {
    const cell = (head: string): string => cells[at.get(head) ?? -1]?.trim() ?? '';
    if (!STATUSES.has(cell('Status'))) return false;
    if (about === 'devices') return !!cell('Name') && KINDS.has(cell('Kind'));
    // Ours always say which port a device is plugged in at. An end without a device is a place in words.
    const isWhole = (end: 'From' | 'To'): boolean => {
      const [device, port, place] = [cell(`${end} device`), cell(`${end} port`), cell(`${end} place`)];
      return port ? !!device : !!place && (!device || device === 'Internet');
    };
    return LEADS.has(cell('Type')) && isWhole('From') && isWhole('To');
  };
}
