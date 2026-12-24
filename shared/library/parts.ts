// Short ways to write down what is on a face, so every model in the library reads like its datasheet.
import { makeGroup } from '../make.ts';
import type { PortGroup } from '../schema.ts';

type Extra = Partial<PortGroup>;

/** Network jacks, 1 Gb/s unless told otherwise. */
export const jacks = (id: string, count: number, extra: Extra = {}): PortGroup => makeGroup({ id, kind: 'rj45', count, ...extra });

/** One network jack with its own printed name. */
export const jack = (id: string, label: string, extra: Extra = {}): PortGroup => jacks(id, 1, { labels: [label], ...extra });

/** For the upper one of two stacked sockets that have different jobs. Two rows for one socket draws it like the top of a pair: clip up, name above. */
export const onTop = { rows: 2 } as const;

/** Slots for fibre modules or short copper leads: 10 Gb/s and used as uplinks unless told otherwise. */
export const slots = (id: string, count: number, extra: Extra = {}): PortGroup => makeGroup({ id, kind: 'sfp', count, role: 'uplink', ...extra });

/** Where a technician plugs in a laptop to set the thing up. */
export const consolePort = (extra: Extra = {}): PortGroup => makeGroup({ id: 'con', kind: 'console', count: 1, labels: ['Console'], role: 'management', ...extra });

export const usb = (count: number, extra: Extra = {}): PortGroup =>
  makeGroup({ id: 'usb', kind: 'usb', count, prefix: 'USB ', labels: count === 1 ? ['USB'] : [], ...extra });

/** A second way in to the same console, for a USB lead: mini USB, micro USB or USB-C. */
export const usbConsole = (x: number, y: number, name = 'USB console'): PortGroup => usb(1, { id: 'usbcon', labels: [name], role: 'management', x, y });

/** Where mains power goes in, on the back unless told otherwise. */
export const mains = (count = 1, extra: Extra = {}): PortGroup =>
  makeGroup({ id: 'in', kind: 'inlet', count, prefix: 'Power ', labels: count === 1 ? ['Power'] : [], face: 'rear', ...extra });

/** The socket for a plug pack: a round one, or USB-C or a screw terminal used only for power. On the back unless told otherwise. */
export const plugPack = (extra: Extra = {}): PortGroup => makeGroup({ id: 'dc', kind: 'dc', count: 1, labels: ['Power'], face: 'rear', ...extra });

/** Where a lead from a separate backup power unit goes, under the name printed beside it. */
export const backupPower = (name: string, x: number, y: number): PortGroup => plugPack({ labels: [name], x, y });

/** Two power supplies with a lead each, so one can fail. Often at opposite ends of the back. */
export const twoMains = (first: number, second: number, y: number | null = null): PortGroup[] => [
  mains(1, { labels: ['Power 1'], x: first, y }), mains(1, { id: 'in2', labels: ['Power 2'], x: second, y })];

/** Sockets on the back of storage boxes and servers. `x` is millimetres from the left edge as you look at the back. */
export const rearLan = (count: number, x: number, extra: Extra = {}): PortGroup => jacks('lan', count, { face: 'rear', prefix: 'LAN ', x, ...extra });
export const rearUsb = (count: number, x: number, extra: Extra = {}): PortGroup => usb(count, { face: 'rear', x, ...extra });
/** The nine-pin socket for a text screen, under the name printed beside it. */
export const rearSerial = (name: string, x: number, y: number): PortGroup => consolePort({ labels: [name], face: 'rear', x, y });
/** The one on the front, for copying from a stick. */
export const frontUsb = (x: number, y: number | null = null): PortGroup => usb(1, { id: 'front', labels: ['Front USB'], x, y });

/** Moves everything to the back, for the many small boxes that keep their sockets there. */
export const onBack = (...groups: PortGroup[]): PortGroup[] => groups.map((g) => ({ ...g, face: 'rear' }));

/**
 * What a maker's own software and labels call each model, pointing at the id in this library.
 * Each maker's file says where its codes came from. Spaces, dashes and capitals do not matter.
 */
export type Codes = Record<string, string[]>;
