// The pieces a map is built from. Blocks sit inside blocks, each measured from its own top left corner; flat.ts lays them all out on one sheet.

export type Point = [x: number, y: number];

/** Where a lead comes into a block: through its left edge, this far down. */
export type Dock = { lead: string; y: number };

export type Look = 'plate' | 'row' | 'marker';
/** A part of the map, a room with a frame round it, or a list. */
export type Level = 1 | 2 | 3;

export type Part =
  | { type: 'thing'; id: string; look: Look; x: number; y: number; w: number; h: number }
  /** Part of the way a lead takes. The pieces of one lead meet end to end. */
  | { type: 'run'; lead: string; points: Point[] }
  /** The tape on a lead, showing the port at its other end. `y` is the line it is stuck on. `with` are more leads under the same piece. */
  | { type: 'tape'; lead: string; with?: string[]; x: number; y: number; w: number }
  | { type: 'heading'; id: string; text: string; detail: string; x: number; y: number; w: number; level: Level; of: string[] }
  /** The space a switch and everything under it takes up, or one room. */
  | { type: 'area'; id: string; kind: 'hub' | 'group' | 'room'; x: number; y: number; w: number; h: number; of: string[] }
  | { type: 'rule'; x: number; y: number; w: number }
  | { type: 'block'; x: number; y: number; block: Block };

export type Block = {
  key: string;
  w: number;
  h: number;
  docks: Dock[];
  parts: Part[];
  /** What it hangs from. Blocks from different gear never share a stack. */
  from?: string;
  /** Leads that carry on out of its bottom edge, and where. */
  through?: Map<string, number>;
};

export const at = (block: Block, x: number, y: number): Part => ({ type: 'block', block, x, y });

/** Which stack each block went into, by the key of what they hang under. Handing it back keeps everything where it was when a cable is added. */
export type Arrangement = Record<string, string[][]>;
