// Turns an equipment type into exact port positions, in millimetres.
// The 3D rack, the flat rack drawing and the label sheets all use these numbers, so they always agree.
import type { PortGroup, PortKind, Template } from './schema.ts';

export type PortBox = {
  id: string;
  /** What is printed next to it. */
  label: string;
  kind: PortKind;
  group: PortGroup;
  /** 0-based position within its group. */
  index: number;
  /** Top-left corner and size. x runs right and y runs DOWN from the top-left of the face. */
  x: number; y: number; w: number; h: number;
  row: number; col: number;
  /** Upper-row jacks are mounted upside down, with the clip on top. */
  flip: boolean;
  labelAt: 'above' | 'below';
  /** Bare metal on that side of it, in millimetres, for its name and its light. */
  room: number;
};

export type Faceplate = {
  width: number;
  height: number;
  /** Width of each mounting ear. 0 for gear that does not bolt to a rack. */
  ear: number;
  front: PortBox[];
  rear: PortBox[];
  /** Free space for the maker and model names. w is 0 when there is no room. */
  plate: { x: number; y: number; w: number; h: number };
};

export const PORT_SIZE: Record<PortKind, { w: number; h: number }> = {
  rj45: { w: 13.2, h: 11.6 }, sfp: { w: 14, h: 9 }, qsfp: { w: 18.6, h: 9 }, fiber: { w: 13, h: 9.6 },
  coax: { w: 11, h: 11 }, rj11: { w: 11, h: 10 }, usb: { w: 13, h: 5.8 }, console: { w: 13.2, h: 11.6 },
  outlet: { w: 26, h: 20 }, inlet: { w: 26, h: 20 }, dc: { w: 9, h: 9 },
};

const COL_GAP = 0.9;
const ROW_GAP = 2.4;
/** Enough metal beside a socket to print its name on. */
const NAME_ROOM = 7.4;
const BLOCK_GAP = 4.6;
const GROUP_GAP = 11;

export const portId = (groupId: string, n: number): string => `${groupId}-${n}`;

export function printedLabel(g: PortGroup, index: number): string {
  return g.labels[index] || `${g.prefix}${g.start + index}`;
}

type Grid = { cols: number; cell: (i: number) => { row: number; col: number } };

function gridOf(g: PortGroup): Grid {
  const cols = Math.ceil(g.count / g.rows);
  return g.order === 'down'
    ? { cols, cell: (i) => ({ row: i % g.rows, col: Math.floor(i / g.rows) }) }
    : { cols, cell: (i) => ({ row: Math.floor(i / cols), col: i % cols }) };
}

const blocksBefore = (g: PortGroup, col: number): number => (g.block > 0 ? Math.floor(col / g.block) : 0);

function naturalWidth(g: PortGroup): number {
  const { cols } = gridOf(g);
  return cols * PORT_SIZE[g.kind].w + (cols - 1) * COL_GAP + blocksBefore(g, cols - 1) * BLOCK_GAP;
}

/** The space between rows. Three or more rows are spread out so each number has room, as far as the height allows. */
function rowGap(g: PortGroup, height: number): number {
  if (g.rows < 3) return ROW_GAP;
  const spare = height - (g.y == null ? 2 * NAME_ROOM : g.y + 3) - g.rows * PORT_SIZE[g.kind].h;
  return Math.min(NAME_ROOM, Math.max(ROW_GAP, spare / (g.rows - 1)));
}
/** How tall a group is with its rows as close together as they go. */
export const leastHeight = (g: PortGroup): number => g.rows * PORT_SIZE[g.kind].h + (g.rows - 1) * ROW_GAP;

type Placed = Omit<PortBox, 'labelAt' | 'room'>;

/** The least bare metal a name can still be read in, above a socket and below it. */
const LEAST = { above: 6.6, below: 5.4 };
const NETWORK = new Set<PortKind>(['rj45', 'sfp', 'qsfp', 'fiber']);

/** Prints each name above its socket, or below when that is where the bare metal is. */
function named(boxes: Placed[], height: number): PortBox[] {
  type Spot = { box: Placed; over: Spot[]; under: Spot[]; above: number; below: number; up: boolean };
  const spots = boxes.map((box): Spot => ({ box, over: [], under: [], above: box.y, below: height - box.y - box.h, up: true }));
  for (const s of spots) for (const o of spots) {
    const [a, b] = [s.box, o.box];
    if (o === s || a.y === b.y || a.x >= b.x + b.w - 0.1 || b.x >= a.x + a.w - 0.1) continue;
    if (b.y < a.y) { s.over.push(o); s.above = Math.min(s.above, a.y - b.y - b.h); } else { s.under.push(o); s.below = Math.min(s.below, b.y - a.y - a.h); }
  }
  for (const s of spots) s.up = s.box.group.rows === 2 ? s.box.row === 0 : s.above >= NAME_ROOM - 0.01 || s.above >= s.below - 0.01;

  const strip = (s: Spot): number => (s.up ? s.above : s.below);
  const between = (upper: Spot, lower: Spot): number => lower.box.y - upper.box.y - upper.box.h;
  /** The sockets whose names want the same strip of metal, from its other side. */
  const across = (s: Spot, up = s.up): Spot[] => (up ? s.over.filter((o) => !o.up && s.above + o.below > between(o, s) + 0.01) : s.under.filter((o) => o.up && s.below + o.above > between(s, o) + 0.01));
  const least = (up: boolean): number => (up ? LEAST.above : LEAST.below);
  const hasRoom = (s: Spot, up: boolean): boolean => (up ? s.above : s.below) >= (across(s, up).length ? LEAST.above + LEAST.below : least(up));
  // When a strip only has room for one of them, the other goes on the far side of its own socket if it can.
  for (const s of spots) for (const o of s.up ? [] : across(s)) {
    if (s.up || hasRoom(s, false)) break;
    if (hasRoom(s, true)) s.up = true;
    else if (hasRoom(o, false)) o.up = false;
  }
  /** Otherwise one of them has it: a name that fits there, then a network socket's, then the one above its socket, where people look first. */
  const claim = (s: Spot): number => (strip(s) >= least(s.up) ? 4 : 0) + (NETWORK.has(s.box.kind) ? 2 : 0) + (s.up ? 1 : 0);
  return spots.map((s) => {
    const [all, others] = [Math.max(0, strip(s)), across(s)];
    const first = Math.min(all, NAME_ROOM);
    const share = all >= LEAST.above + LEAST.below ? (all + least(s.up) - least(!s.up)) / 2 : others.every((o) => claim(s) > claim(o)) ? first : all - first;
    return { ...s.box, labelAt: s.up ? 'above' : 'below', room: others.length ? share : all };
  });
}

function layFace(t: Template, groups: PortGroup[], left: number, right: number, spread: boolean): Placed[] {
  const flowing = groups.filter((g) => g.x == null);
  const room = right - left;
  const natural = flowing.reduce((sum, g) => sum + naturalWidth(g), 0) + Math.max(0, flowing.length - 1) * GROUP_GAP;
  const squeeze = natural > room && natural > 0 ? room / natural : 1;
  // Patch panels spread their jacks across the whole width; other gear shares spare room between groups.
  const cols = flowing.reduce((sum, g) => sum + gridOf(g).cols, 0);
  const spare = Math.max(0, room - natural);
  const extraCol = spread && cols > 1 ? Math.min(spare / (cols - 1), 6.5) : 0;
  const extraGroup = !spread && flowing.length > 1 ? Math.min(spare / (flowing.length - 1), 34) : 0;

  const boxes: Placed[] = [];
  let cursor = left;
  for (const g of groups) {
    const size = PORT_SIZE[g.kind];
    const grid = gridOf(g);
    const s = g.x == null ? squeeze : Math.min(1, (t.width - g.x) / Math.max(1, naturalWidth(g)));
    const w = size.w * s;
    const pitch = (size.w + COL_GAP) * s + (g.x == null ? extraCol : 0);
    const startX = g.x ?? cursor;
    const gap = rowGap(g, t.height);
    const tall = g.rows * size.h + (g.rows - 1) * gap;
    const v = Math.min(1, (t.height - (g.y == null ? 3 : Math.min(g.y, t.height - 1))) / tall);
    const h = size.h * v;
    const top = g.y == null ? (t.height - tall * v) / 2 : Math.min(g.y, t.height - tall * v);
    for (let i = 0; i < g.count; i++) {
      const { row, col } = grid.cell(i);
      boxes.push({
        id: portId(g.id, i + 1), label: printedLabel(g, i), kind: g.kind, group: g, index: i,
        x: startX + col * pitch + blocksBefore(g, col) * BLOCK_GAP * s,
        y: top + row * (h + gap * v),
        w, h, row, col,
        flip: g.rows > 1 && row === 0,
      });
    }
    if (g.x == null) {
      const last = grid.cols - 1;
      cursor += last * pitch + blocksBefore(g, last) * BLOCK_GAP * s + w + (GROUP_GAP * s + extraGroup);
    }
  }
  return boxes;
}

const cache = new WeakMap<Template, Faceplate>();

export function faceplate(t: Template): Faceplate {
  const hit = cache.get(t);
  if (hit) return hit;
  const ear = t.form === 'rack' ? Math.min(16, t.width * 0.034) : 0;
  const pad = t.form === 'rack' ? 8 : Math.min(8, t.width * 0.05);
  const left = ear + pad;
  const right = t.width - ear - pad;
  const spread = t.kind === 'patch-panel';
  const front = t.groups.filter((g) => g.face === 'front');
  const rear = t.groups.filter((g) => g.face === 'rear');

  const natural = front.filter((g) => g.x == null).reduce((s, g) => s + naturalWidth(g) + GROUP_GAP, 0) - GROUP_GAP;
  const wanted = spread ? 0 : t.form === 'rack' ? 66 : 0;
  /** Ports placed by hand can start anywhere, and the names have to stop short of them. */
  const firstPlaced = Math.min(right, ...front.flatMap((g) => g.x ?? []));
  const plateW = front.length === 0 ? Math.min(150, right - left) : Math.max(0, Math.min(wanted, right - left - natural - GROUP_GAP, firstPlaced - left - GROUP_GAP * 0.6));
  const start = left + (plateW > 0 ? plateW + (front.length ? GROUP_GAP * 0.6 : 0) : 0);

  let frontBoxes = layFace(t, front, start, right, spread);
  if (t.form !== 'rack' && frontBoxes.length && front.every((g) => g.x == null)) {
    // Small desktop gear: centre the jacks on the face.
    const lo = Math.min(...frontBoxes.map((b) => b.x));
    const hi = Math.max(...frontBoxes.map((b) => b.x + b.w));
    const shift = (t.width - (hi - lo)) / 2 - lo;
    frontBoxes = frontBoxes.map((b) => ({ ...b, x: b.x + shift }));
  }
  const plate: Faceplate = {
    width: t.width, height: t.height, ear,
    front: named(frontBoxes, t.height),
    rear: named(layFace(t, rear, left, right, false), t.height),
    plate: { x: left, y: t.height * 0.18, w: plateW, h: t.height * 0.64 },
  };
  cache.set(t, plate);
  return plate;
}

export type PortInfo = { id: string; label: string; kind: PortKind; group: PortGroup; index: number };

const portCache = new WeakMap<Template, Map<string, PortInfo>>();

/** Every port on an equipment type, by id, in printed order. */
export function portsOf(t: Template): Map<string, PortInfo> {
  const hit = portCache.get(t);
  if (hit) return hit;
  const map = new Map<string, PortInfo>();
  for (const g of t.groups) {
    for (let i = 0; i < g.count; i++) {
      const id = portId(g.id, i + 1);
      map.set(id, { id, label: printedLabel(g, i), kind: g.kind, group: g, index: i });
    }
  }
  portCache.set(t, map);
  return map;
}
