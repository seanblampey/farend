// The boxes nbn puts in Australian homes and offices: only the two fibre ones it fits now, because it gives no sizes for the rest.
// Sockets are from the pictures in nbn's own fact sheet, and sizes from its building standards.
import { makeGroup, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { jack, jacks } from './parts.ts';

/** nbn says only that the jacks are ready for more than a gigabit, not which goes how fast. */
const UNKNOWN = { speed: null };
const optical = (x: number): PortGroup => makeGroup({ id: 'fiber', kind: 'fiber', count: 1, labels: ['Optical'], role: 'wan', ...UNKNOWN, x });

/** On the wall the sockets point at the floor. The box is drawn lying on its back, so they face you. */
const box = (id: string, model: string, [width, height, depth]: [number, number, number], groups: PortGroup[]): Template => makeTemplate({
  id: `nbn-fibre-box-${id}`, maker: 'nbn', model, kind: 'modem', form: 'desktop', finish: 'white', width, height, depth, groups,
  source: 'https://www.nbnco.com.au/content/dam/nbn/documents/residential/upgrades/nbn-connection-box-fact-sheet.pdf',
});

export const NBN: Template[] = [
  box('1-port', 'Fibre connection box with 1 port', [97, 27.5, 97], [jack('data', 'Port', { ...UNKNOWN, x: 54.4 }), optical(75.5)]),
  box('4-port', 'Fibre connection box with 4 ports', [180, 33, 124], [jacks('data', 4, { ...UNKNOWN, prefix: 'Port ', block: 1, x: 52.4 }), optical(139.9)]),
];
