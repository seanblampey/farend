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
  outlet: { w: 26, h: 20 }, inlet: { w: 26, h: 20 },
};

const COL_GAP = 0.9;
const ROW_GAP = 2.4;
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

function layFace(t: Template, groups: PortGroup[], left: number, right: number, spread: boolean): PortBox[] {
  const flowing = groups.filter((g) => g.x == null);
  const room = right - left;
  const natural = flowing.reduce((sum, g) => sum + naturalWidth(g), 0) + Math.max(0, flowing.length - 1) * GROUP_GAP;
  const squeeze = natural > room && natural > 0 ? room / natural : 1;
  // Patch panels spread their jacks across the whole width; other gear shares spare room between groups.
  const cols = flowing.reduce((sum, g) => sum + gridOf(g).cols, 0);
  const spare = Math.max(0, room - natural);
  const extraCol = spread && cols > 1 ? Math.min(spare / (cols - 1), 6.5) : 0;
  const extraGroup = !spread && flowing.length > 1 ? Math.min(spare / (flowing.length - 1), 34) : 0;

  const boxes: PortBox[] = [];
  let cursor = left;
  for (const g of groups) {
    const size = PORT_SIZE[g.kind];
    const grid = gridOf(g);
    const s = g.x == null ? squeeze : Math.min(1, (t.width - g.x) / Math.max(1, naturalWidth(g)));
    const w = size.w * s;
    const pitch = (size.w + COL_GAP) * s + (g.x == null ? extraCol : 0);
    const startX = g.x ?? cursor;
    const tall = g.rows * size.h + (g.rows - 1) * ROW_GAP;
    const v = Math.min(1, (t.height - 3) / tall);
    const h = size.h * v;
    const top = (t.height - tall * v) / 2;
    for (let i = 0; i < g.count; i++) {
      const { row, col } = grid.cell(i);
      boxes.push({
        id: portId(g.id, i + 1), label: printedLabel(g, i), kind: g.kind, group: g, index: i,
        x: startX + col * pitch + blocksBefore(g, col) * BLOCK_GAP * s,
        y: top + row * (h + ROW_GAP * v),
        w, h, row, col,
        flip: g.rows > 1 && row === 0,
        labelAt: g.rows > 1 && row > 0 ? 'below' : 'above',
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
  const plateW = front.length === 0 ? Math.min(150, right - left) : Math.max(0, Math.min(wanted, right - left - natural - GROUP_GAP));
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
    front: frontBoxes,
    rear: layFace(t, rear, left, right, false),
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
