// How big everything on the map is, in map units: one unit is one screen pixel when the map is at its natural size.

export type Shape = 'wide' | 'tall';

export type Sizes = {
  shape: Shape;
  /** Room for one lead in a tray or a riser: the lead itself and the gap beside it. */
  pitch: number;
  /** A thing at the end of a lead. Tall enough for a finger on a phone. */
  row: number;
  /** How far apart several leads into the same thing are. */
  dock: number;
  heading: number;
  /** The least and most room for a row's light, icon and name. In between, a list is as wide as its longest name needs. */
  least: number;
  most: number;
  plate: number;
  /** The most a plate grows to hold its name. */
  plateMost: number;
  plateHigh: number;
  /** The line the first lead meets a plate on, measured from its top. */
  line: number;
  /** Between blocks in a stack, and between stacks. */
  gap: number;
  gutter: number;
  /** Between the plates along the top. */
  reach: number;
  /** The most plates to stand in a line along the top before the rest hang underneath. */
  trunk: number;
  /** Width to height the whole map aims for. */
  aspect: number;
};

export const SIZES: Record<Shape, Sizes> = {
  wide: { shape: 'wide', pitch: 8, row: 27, dock: 20, heading: 30, least: 146, most: 280, plate: 232, plateMost: 310, plateHigh: 54, line: 27, gap: 22, gutter: 34, reach: 64, trunk: 4, aspect: 1.75 },
  tall: { shape: 'tall', pitch: 5, row: 40, dock: 24, heading: 32, least: 146, most: 226, plate: 218, plateMost: 272, plateHigh: 56, line: 28, gap: 18, gutter: 30, reach: 34, trunk: 12, aspect: 0.4 },
};

/** Very busy gear gets its leads closer together, so a 500 port chassis still fits on one plate. */
export const pitchFor = (z: Sizes, leads: number): number => (leads <= 60 ? z.pitch : leads <= 120 ? Math.min(z.pitch, 6) : leads <= 260 ? 4 : 3);

/** From the left end of a row to the start of its name: a light and an icon. */
export const NAME_IN = 41;
/** Names are drawn up to this much bigger when the map is a little smaller, so there has to be room for that. */
export const NAME_GROWS = 1.2;
/** About how wide a name comes out, erring on the wide side. Worked out from the real letters, as there is no page to measure on here. */
export function nameWidth(text: string, size = 13.5): number {
  let w = 0;
  for (const c of text) w += /[ijlI.,'’| ]/.test(c) ? 0.27 : /[frt()/-]/.test(c) ? 0.42 : /[mwMW@%]/.test(c) ? 0.93 : /[A-Z0-9&+#]/.test(c) ? 0.7 : 0.59;
  return w * size;
}
/** How long a row has to be for a name. In whole steps, so that a small change to a name seldom moves anything. */
export const rowWidth = (z: Sizes, name: string): number => Math.max(z.least, Math.min(z.most, Math.ceil((NAME_IN + nameWidth(name) * NAME_GROWS) / 6) * 6));

/** On a plate, the space to the left of its name for an icon, and to the right of it for a light. */
export const PLATE_NAME = { left: 39, right: 34, size: 15, grows: 1.12 };
/** How wide a plate has to be for its name. */
export const titleWidth = (z: Sizes, name: string): number => Math.max(z.plate, Math.min(z.plateMost, Math.ceil((PLATE_NAME.left + nameWidth(name, PLATE_NAME.size) * PLATE_NAME.grows + PLATE_NAME.right) / 6) * 6));

/** How wide a port name is in the 12px type on a tape, near enough. Measured from the real letters, as there is no page to measure on here. */
export function tapeText(text: string): number {
  let w = 0;
  for (const c of text) w += /[0-9]/.test(c) ? 6.2 : /[mWM%@]/.test(c) ? 9 : /[A-HK-Z+&w#]/.test(c) ? 6.4 : /[Iijl.,' ]/.test(c) ? 2.8 : /[frtJ/()-]/.test(c) ? 3.9 : 5.7;
  return w;
}
/** The strip of tape a port name needs. */
export const tapeWidth = (text: string): number => (text ? Math.min(TAPE_MOST, Math.max(TAPE_LEAST, Math.ceil(tapeText(text) + 11))) : 0);
export const TAPE_LEAST = 22;
export const TAPE_MOST = 74;
/** Between the tape and what it is stuck beside. */
export const TAPE_GAP = 8;
