// Decides what goes where on the front and back of a piece of equipment: jacks come from its template, and the spare room
// is shared between its name on label tape, the maker's name, drive bays, screens and vents. Plain sums, no drawing.
// The 3D rack and the flat drawing both work from this, so gear looks the same in either.
// Everything is in millimetres from the middle of the bottom edge, x to the right and y up.
import type { Faceplate, PortBox } from '../../shared/faceplate.ts';
import type { Device, PortKind, Template } from '../../shared/schema.ts';
import { DEVICE_KINDS } from '../../shared/words.ts';

export type Rect = { x0: number; y0: number; x1: number; y1: number };

/** Width of a line of text in font sizes. */
export type Measure = (text: string, style: 'tape' | 'maker' | 'model') => number;

export type Tape = { rect: Rect; lines: string[]; size: number };
export type Face = {
  /** Dark housings around each run of jacks. */
  blocks: Rect[];
  tape: Tape | null;
  words: { text: string; style: 'maker' | 'model'; size: number; x: number; y: number }[];
  vents: { rect: Rect; pattern: 'mesh' | 'slots' | 'dots' }[];
  /** Drive bays: one rectangle per drive. */
  bays: Rect[];
  screen: Rect | null;
  /** A small lamp that says the equipment itself is up. */
  lamp: { x: number; y: number } | null;
};

export const wide = (r: Rect): number => r.x1 - r.x0;
export const tall = (r: Rect): number => r.y1 - r.y0;
const inset = (r: Rect, x: number, y = x): Rect => ({ x0: r.x0 + x, y0: r.y0 + y, x1: r.x1 - x, y1: r.y1 - y });

/** A jack's place on the face. `mirror` is for the back, which is laid out as seen from behind and stays that way here. */
export const jackRect = (j: PortBox, t: Pick<Template, 'width' | 'height'>): Rect =>
  ({ x0: j.x - t.width / 2, y0: t.height - j.y - j.h, x1: j.x + j.w - t.width / 2, y1: t.height - j.y });

/** Room kept above or below a jack for its number and light. */
const BAND = 5.6;
const withBand = (j: PortBox, t: Template, band: number): Rect => {
  const r = jackRect(j, t);
  const roomy = Math.max(0, Math.min(band, j.room - 0.6));
  return j.labelAt === 'above' ? { ...r, y1: r.y1 + roomy } : { ...r, y0: r.y0 - roomy };
};

const LIT = new Set<PortKind>(['rj45', 'sfp', 'qsfp', 'fiber', 'coax']);
/** Does a socket like this have a light of its own? On a patch panel none of them do. */
export const hasLight = (k: PortKind): boolean => LIT.has(k);
export type JackPrint = {
  /** x and y are its middle. */
  number: { size: number; x: number; y: number; rect: Rect } | null;
  light: { x: number; y: number } | null;
};

/** A jack's number and its light, on the bare metal that is its own. `width` measures the number in font sizes. */
export function jackPrint(j: PortBox, t: Template, width: (text: string) => number, panel = t.kind === 'patch-panel'): JackPrint {
  const r = jackRect(j, t);
  const lit = !panel && hasLight(j.kind);
  const away = Math.min(3, j.room / 2);
  const at = (d: number): number => (j.labelAt === 'above' ? r.y1 + d : r.y0 - d);
  const space = wide(r) + 0.7 - (lit ? 3.9 : 0);
  const natural = width(j.label);
  const size = Math.min(panel ? 3.7 : 3, j.room * 0.62, space / natural);
  const [x, y] = [r.x1 + 0.35 - space / 2, at(away)];
  return {
    number: size >= 1.1 ? { size, x, y, rect: { x0: x - (natural * size) / 2, y0: y - size * 0.42, x1: x + (natural * size) / 2, y1: y + size * 0.42 } } : null,
    light: lit ? { x: r.x0 + 1.9, y: at(Math.max(1.1, away)) } : null,
  };
}

/** Bare metal for somebody's own words about a jack: past its number, where no lead hangs over them, or else on its other side. null when tape would cover something. */
export function wordsRoom(j: PortBox, ports: PortBox[], t: Template, width: (text: string) => number, others: Rect[] = []): Rect | null {
  const r = jackRect(j, t);
  const jacks = ports.filter((o) => o.id !== j.id).map((o) => jackRect(o, t));
  const apart = Math.min(...jacks.filter((o) => o.y0 < r.y1 && o.y1 > r.y0).map((o) => Math.max(o.x0 - r.x1, r.x0 - o.x1)), 9);
  const reach = Math.max(0, Math.min(1.4, apart / 2 - 0.2));
  const [x0, x1] = [r.x0 - reach, r.x1 + reach];
  const own = jackPrint(j, t, width).number?.rect;
  const inWay = [...jacks, ...others, ...ports.flatMap((o) => jackPrint(o, t, width).number?.rect ?? [])].filter((o) => o !== own && o.x0 < x1 && o.x1 > x0);
  const strip = (up: boolean, from: number): Rect | null => {
    let to = up ? Math.min(t.height - 0.8, from + 7.4) : Math.max(0.8, from - 7.4);
    for (const o of inWay) {
      if (up ? o.y1 <= from || o.y0 >= to : o.y0 >= from || o.y1 <= to) continue;
      to = up ? Math.max(from, o.y0 - 0.5) : Math.min(from, o.y1 + 0.5);
    }
    return Math.abs(to - from) >= 3.7 ? { x0, x1, y0: Math.min(from, to), y1: Math.max(from, to) } : null;
  };
  const above = j.labelAt === 'above';
  const past = above ? (own?.y1 ?? r.y1) + 0.8 : (own?.y0 ?? r.y0) - 0.8;
  return strip(above, past) ?? strip(!above, above ? r.y0 - 1.6 : r.y1 + 1.6);
}

/** Nothing worth having fits in less than this, and there is a sliver between every two jacks. */
const SLIVER = 3;
/** The largest empty rectangles left between things, biggest first. */
export function gaps(area: Rect, taken: Rect[]): Rect[] {
  const things = taken.filter((r) => r.x1 > area.x0 && r.x0 < area.x1 && r.y1 > area.y0 && r.y0 < area.y1);
  const ys = [...new Set([area.y0, area.y1, ...things.flatMap((r) => [r.y0, r.y1]).filter((y) => y > area.y0 && y < area.y1)].map((y) => Math.round(y * 100) / 100))].sort((a, b) => a - b);
  const found: Rect[] = [];
  for (let i = 0; i < ys.length; i++) for (let j = i + 1; j < ys.length; j++) {
    const [y0, y1] = [ys[i], ys[j]];
    if (y1 - y0 < SLIVER) continue;
    const inWay = things.filter((r) => r.y1 > y0 + 0.01 && r.y0 < y1 - 0.01).sort((a, b) => a.x0 - b.x0);
    let x = area.x0;
    for (const r of [...inWay, { x0: area.x1, x1: area.x1, y0: 0, y1: 0 }]) {
      if (r.x0 - x > SLIVER) found.push({ x0: x, y0, x1: r.x0, y1 });
      x = Math.max(x, r.x1);
    }
  }
  const holds = (a: Rect, b: Rect): boolean => a.x0 <= b.x0 + 0.02 && a.x1 >= b.x1 - 0.02 && a.y0 <= b.y0 + 0.02 && a.y1 >= b.y1 - 0.02;
  return found.filter((a, i) => !found.some((b, k) => k !== i && holds(b, a) && (!holds(a, b) || k < i))).sort((a, b) => wide(b) * tall(b) - wide(a) * tall(a));
}

/** Breaks a name over at most `most` lines, as evenly as the words allow. */
export function wrap(text: string, most: number, width: (line: string) => number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  let best = [words.join(' ')];
  const widest = (ls: string[]): number => Math.max(...ls.map(width));
  const cut = (from: number, lines: string[]): void => {
    if (from === words.length) { if (widest(lines) < widest(best) - 1e-6) best = lines; return; }
    if (lines.length === most) return;
    for (let to = from + 1; to <= words.length; to++) cut(to, [...lines, words.slice(from, to).join(' ')]);
  };
  // Long names have few sensible breaks; anything past eight words stays on the longest lines that fit.
  if (words.length <= 8) for (let n = 2; n <= most; n++) cut(0, []);
  return best;
}

const LINE = 1.12; // line height in font sizes
const EDGE = { x: 1.9, y: 1.1 }; // white border round the words

/** Label tape carrying `text`, as big as this space allows. null when it would be too small to read. */
export function fitTape(text: string, room: Rect, measure: Measure, o: { most?: number; least?: number; at?: 'left' | 'middle' } = {}): Tape | null {
  const [most, least] = [o.most ?? 9, o.least ?? 3.2];
  let best: Tape | null = null;
  for (let n = 1; n <= 3; n++) {
    const lines = wrap(text, n, (l) => measure(l, 'tape'));
    if (lines.length < n) continue;
    const w = Math.max(...lines.map((l) => measure(l, 'tape')));
    const size = Math.min(most, (wide(room) - 2 * EDGE.x) / w, (tall(room) - 2 * EDGE.y) / (n * LINE));
    if (size < least || (best && size < best.size * 1.12)) continue;
    const [tw, th] = [w * size + 2 * EDGE.x, n * LINE * size + 2 * EDGE.y];
    const x0 = o.at === 'middle' ? (room.x0 + room.x1 - tw) / 2 : room.x0;
    const y0 = (room.y0 + room.y1 - th) / 2;
    best = { rect: { x0, y0, x1: x0 + tw, y1: y0 + th }, lines, size };
  }
  return best;
}

/** Runs of neighbouring jacks share one dark housing. */
export function housings(ports: PortBox[], t: Template): Rect[] {
  const out: Rect[] = [];
  const rows = new Map<string, Rect[]>();
  for (const j of ports) {
    if (j.kind === 'coax' || j.kind === 'usb') continue;
    const key = `${j.group.id}`;
    rows.set(key, [...(rows.get(key) ?? []), jackRect(j, t)]);
  }
  for (const list of rows.values()) {
    list.sort((a, b) => a.x0 - b.x0);
    let run: Rect | null = null;
    for (const r of list) {
      if (run && r.x0 - run.x1 < 1.6) { run.x1 = Math.max(run.x1, r.x1); run.y0 = Math.min(run.y0, r.y0); run.y1 = Math.max(run.y1, r.y1); } else out.push(run = { ...r });
    }
  }
  return out.map((r) => inset(r, -0.7));
}

/** Parts that hang on the front of nothing else: the same name as the kind of thing adds no information. */
const PLAIN_KINDS = new Set(['cable-manager', 'blank', 'shelf']);
export const wantsTape = (d: Pick<Device, 'name' | 'kind'>, t: Template): boolean =>
  d.name.trim() !== '' && !(PLAIN_KINDS.has(d.kind) && [DEVICE_KINDS[d.kind].one, t.model].some((w) => w.toLowerCase() === d.name.trim().toLowerCase()));

const BREATHES = new Set(['switch', 'router', 'firewall', 'server', 'recorder', 'storage', 'ups', 'modem', 'computer', 'other', 'controller', 'speaker']);
const HAS_LAMP = new Set(['switch', 'router', 'firewall', 'server', 'recorder', 'storage', 'ups', 'modem', 'computer', 'other', 'controller']);

/** Lays out the front (or back) of one device. `band` is how far from its jack a port's name can reach. */
export function layFace(d: Pick<Device, 'name' | 'kind'>, t: Template, plate: Faceplate, side: 'front' | 'rear', measure: Measure, band = BAND): Face {
  const ports = side === 'front' ? plate.front : plate.rear;
  const face: Face = { blocks: housings(ports, t), tape: null, words: [], vents: [], bays: [], screen: null, lamp: null };
  const taken = ports.map((j) => withBand(j, t, band));
  const edge = plate.ear ? plate.ear + 3.4 : Math.min(4, t.width * 0.04);
  const area: Rect = { x0: edge - t.width / 2, y0: Math.min(3, t.height * 0.1), x1: t.width / 2 - edge, y1: t.height - Math.min(3, t.height * 0.1) };
  const free = (): Rect[] => gaps(area, taken);
  const take = (r: Rect, margin = 2): Rect => { taken.push(inset(r, -margin, -1)); return r; };
  if (side === 'rear') { breathe(face, free(), 'mesh', 9); return face; }

  if (t.drives != null || d.kind === 'server' || d.kind === 'storage') driveBays(d.kind, t, face, area, taken, take);
  if (d.kind === 'recorder' && t.drives == null) {
    const g = free()[0];
    if (g && wide(g) > 150) face.screen = take({ x0: g.x1 - Math.min(150, wide(g) * 0.42), y0: g.y0 + 4, x1: g.x1 - 6, y1: g.y1 - 4 }, 6);
  }
  if (d.kind === 'ups') {
    const g = free()[0];
    if (g) {
      const [w, h] = [Math.min(74, wide(g) * 0.24), Math.min(36, tall(g) * 0.56)];
      const [cx, cy] = [g.x0 + wide(g) * 0.5, (g.y0 + g.y1) / 2];
      face.screen = take({ x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 }, 12);
    }
  }

  // The name comes first, wherever it can be largest. Being further left breaks near-ties, like a person would stick it.
  if (wantsTape(d, t)) {
    const tries = free().map((g) => ({ g, tape: fitTape(d.name, inset(g, Math.min(2, wide(g) * 0.05), Math.min(1.4, tall(g) * 0.1)), measure, { at: t.form === 'rack' ? 'left' : 'middle' }) }))
      .filter((x): x is { g: Rect; tape: Tape } => !!x.tape)
      .sort((a, b) => (b.tape.size - a.tape.size) + (a.tape.rect.x0 - b.tape.rect.x0) * 0.004);
    const best = tries[0]?.tape;
    if (best) {
      if (t.kind === 'patch-panel') { const low = Math.min(...ports.map((j) => jackRect(j, t).y0)); const h = tall(best.rect); if (low - 2 > h) { const y0 = (low - h) * 0.42; best.rect = { ...best.rect, y0, y1: y0 + h }; } }
      face.tape = { ...best, rect: take(best.rect, 3.5) };
    }
  }
  if (HAS_LAMP.has(d.kind)) {
    const g = face.tape ? face.tape.rect : area;
    const spot = free().find((r) => wide(r) > 6 && tall(r) > 6);
    if (spot) {
      const x = face.tape && Math.abs(spot.x0 - g.x0) < 30 ? Math.min(Math.max(g.x0 + 2, spot.x0 + 3), spot.x1 - 3) : spot.x0 + 4;
      face.lamp = { x, y: spot.y1 - 3.4 };
      take({ x0: x - 2, y0: spot.y1 - 5.4, x1: x + 2, y1: spot.y1 - 1.4 }, 1);
    }
  }
  if (!PLAIN_KINDS.has(d.kind)) makersName(t, face, free(), take, measure);
  if (BREATHES.has(d.kind)) breathe(face, free(), d.kind === 'server' || d.kind === 'storage' ? 'mesh' : 'slots', d.kind === 'ups' ? 16 : 11);
  return face;
}

function makersName(t: Template, face: Face, room: Rect[], take: (r: Rect, m?: number) => Rect, measure: Measure): void {
  const lines = ([[t.maker, 'maker'], [t.model, 'model']] as const).filter(([text]) => text.trim());
  if (!lines.length) return;
  const need = Math.max(...lines.map(([text, style]) => measure(text, style)));
  for (const least of [2.6, 2]) {
    const g = room.find((r) => wide(r) - 3 >= need * least && tall(r) >= lines.length * least * 1.3);
    if (!g) continue;
    const size = Math.min(4.2, (wide(g) - 3) / need, tall(g) / (lines.length * 1.3 + 0.4));
    const high = lines.length * 1.3 * size;
    // Printed level with the label tape when they share a face, so the two read as one set.
    const mid = face.tape && tall(g) > high + 6 && face.tape.rect.y0 > g.y0 && face.tape.rect.y1 < g.y1 ? (face.tape.rect.y0 + face.tape.rect.y1) / 2 : (g.y0 + g.y1) / 2;
    lines.forEach(([text, style], i) => face.words.push({ text, style, size, x: g.x0 + 2, y: mid + high / 2 - (i + 0.5) * 1.3 * size }));
    take({ x0: g.x0, y0: mid - high / 2, x1: g.x0 + 2 + need * size, y1: mid + high / 2 }, 5);
    return;
  }
}

const APART = 1.6; // metal between two drives
/** Metal to keep above the drives for a name. */
const NAME = 11;
/** How drives sit: `w` by `h` each, in at most `rows` rows, beside the name or under it. */
type Trays = { w: number; h: number; rows: number; beside?: boolean };

/** Rows of drives, filled from the bottom, each as long as the ports leave room for. */
function stack(n: number, { w, h, rows, beside }: Trays, area: Rect, taken: Rect[]): Rect[][] {
  const most = Math.min(rows, Math.floor((tall(area) + APART) / (h + APART)));
  let best: Rect[][] = [];
  // Drives beside the name use all the height there is. The rest take no more rows than they need.
  for (let r = beside ? most : 1; r >= 1 && r <= most && best.flat().length < n; r++) {
    const high = r * (h + APART) - APART;
    const under = !beside && tall(area) - high >= NAME;
    const y0 = under ? area.y0 + 1.5 : (area.y0 + area.y1 - high) / 2;
    const each = beside ? Math.ceil(n / r) : n;
    let left = n;
    let from: number | null = null;
    best = Array.from({ length: r }, (_, i) => {
      const y = y0 + i * (h + APART);
      const [run] = gaps({ ...area, y0: y, y1: y + h }, taken).filter((g) => tall(g) > h - 0.01).sort((a, b) => wide(b) - wide(a));
      const cols = run ? Math.min(left, each, Math.floor((wide(run) + APART) / (w + APART))) : 0;
      if (!run || cols < 1) return [];
      left -= cols;
      const long = cols * (w + APART) - APART;
      /** Clear of the ports, when it is ports that end the space. */
      const right = Math.max(run.x0, run.x1 - long - (run.x1 < area.x1 - 1 ? 6 : 0));
      // A shorter row stands over the start of the one below it.
      const x0: number = from !== null && from >= run.x0 && from + long <= run.x1 ? from : under ? (run.x0 + run.x1 - long) / 2 : right;
      from ??= x0;
      return Array.from({ length: cols }, (_, c) => ({ x0: x0 + c * (w + APART), y0: y, x1: x0 + c * (w + APART) + w, y1: y + h }));
    });
  }
  return best;
}

/** Full-size drives lie flat in a rack, and stand on their ends in a box on a desk unless there are too many for that. Where a rack can't fit them all, they are the laptop size. */
function driveBays(kind: Device['kind'], t: Template, face: Face, area: Rect, taken: Rect[], take: (r: Rect, m?: number) => Rect): void {
  const [flat, small]: Trays[] = [{ w: 101.6, h: 26, rows: 3 }, { w: 72, h: 16.4, rows: 4, beside: true }];
  const low = t.height < 60;
  /** A router with room for a drive has it beside the ports. */
  const oneOrTwo = !['server', 'storage', 'recorder'].includes(kind);
  const [n, ways]: [number, Trays[]] = oneOrTwo ? [t.drives ?? 0, [{ ...flat, rows: 1, beside: true }]] : t.form !== 'rack'
    ? [t.drives ?? Math.min(8, Math.floor(t.width / 42)), [{ w: 27, h: Math.min(118, tall(area) - 26), rows: 1 }, { ...flat, rows: 12 }]]
    : t.drives != null ? [t.drives, [flat, { w: 15.4, h: 72, rows: 1, beside: true }, small]]
      : kind === 'server' && low ? [6, [small]] : [low ? 4 : 8, [flat]];
  let best: Rect[][] = [];
  for (const way of ways) {
    if (best.flat().length >= n || way.h < 12) continue;
    const next = stack(n, way, area, taken);
    if (next.flat().length > best.flat().length) best = next;
  }
  for (const row of best.filter((r) => r.length > 0)) {
    face.bays.push(...row);
    take({ x0: row[0].x0, y0: row[0].y0, x1: row.at(-1)!.x1, y1: row[0].y1 }, 3);
  }
}

/** Turns leftover space into vents, as long as each one is big enough to look meant. */
function breathe(face: Face, room: Rect[], pattern: 'mesh' | 'slots', least: number): void {
  const [narrowest, widest] = [26, 130];
  const fits = room.map((g) => inset(g, 4, 3)).filter((r) => wide(r) >= narrowest && tall(r) >= least).map((r) => ({ ...r, x0: Math.max(r.x0, r.x1 - widest) }));
  // The biggest vents, not the biggest gaps: a long thin strip of space only makes a small one.
  for (const r of fits.sort((a, b) => wide(b) * tall(b) - wide(a) * tall(a))) {
    if (face.vents.some(({ rect: o }) => o.x0 < r.x1 && o.x1 > r.x0 && o.y0 < r.y1 && o.y1 > r.y0)) continue;
    face.vents.push({ rect: r, pattern });
    if (face.vents.length === 2) return;
  }
}
