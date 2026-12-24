// The boxes nbn puts in Australian homes and offices: only the two fibre ones it fits now, because it gives no sizes for the rest.
// Sockets are from the pictures in nbn's own fact sheet, sizes from its building standards, and speeds from its product specifications of December 2026.
import { makeGroup, makeTemplate } from '../make.ts';
import type { PortGroup, Template } from '../schema.ts';
import { jack, jacks, plugPack } from './parts.ts';

const optical = (speed: number, x: number, y: number): PortGroup => makeGroup({ id: 'fiber', kind: 'fiber', count: 1, labels: ['Optical'], role: 'wan', speed, x, y });
const power = (x: number, y: number): PortGroup => plugPack({ face: 'front', x, y });

/** On the wall the sockets point at the floor. The box is drawn lying on its back, so they face you. */
const box = (id: string, model: string, [width, height, depth]: [number, number, number], groups: PortGroup[]): Template => makeTemplate({
  id: `nbn-fibre-box-${id}`, maker: 'nbn', model, kind: 'modem', form: 'desktop', finish: 'white', width, height, depth, groups,
  source: 'https://www.nbnco.com.au/content/dam/nbn/documents/residential/upgrades/nbn-connection-box-fact-sheet.pdf',
});

export const NBN: Template[] = [
  box('1-port', 'Fibre connection box with 1 port', [97, 27.5, 97], [jack('data', 'Port', { speed: 2500, x: 54.7, y: 6.5 }), optical(2500, 75.8, 6.9), power(20.6, 7.2)]),
  // One of the four jacks goes at 10 Gb/s and the rest at 2.5, but nbn doesn't say which, so they have no speed here.
  box('4-port', 'Fibre connection box with 4 ports', [180, 33, 124], [jacks('data', 4, { speed: null, prefix: 'Port ', block: 1, x: 52.6, y: 10.9 }), optical(10_000, 140, 11.2), power(17.8, 12.3)]),
];
