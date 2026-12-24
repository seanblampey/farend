// Drawing a wide face large on a narrow screen: it is folded into strips, never through a port or a word.
import type { PortBox } from '../../../shared/faceplate.ts';
import type { Across, Span } from '../../draw/flat.ts';
import { nameSize } from '../../draw/print.ts';

export type Strip = { from: number; to: number };

/** The clear places between things, as [left, right] in millimetres. */
function gaps(width: number, things: Span[]): [number, number][] {
  const out: [number, number][] = [];
  let edge = 0;
  for (const b of [...things].sort((a, z) => a.x - z.x)) {
    if (b.x > edge) out.push([edge, b.x]);
    edge = Math.max(edge, b.x + b.w);
  }
  if (width > edge) out.push([edge, width]);
  return out;
}

/** Cuts a face into `n` strips of about the same length. */
export function strips(width: number, { ports, words, parts }: Across, n: number): Strip[] {
  const whole = [...ports, ...words];
  // A drive or a screen is only cut when going round it would make one strip much longer than the rest.
  const clear = [...gaps(width, [...whole, ...parts]).map(([a, z]) => ({ a, z, extra: 0 })), ...(parts.length ? gaps(width, whole).map(([a, z]) => ({ a, z, extra: width * 0.035 })) : [])];
  const cuts: number[] = [];
  for (let i = 1; i < n; i++) {
    const want = (width * i) / n;
    let best = want;
    let worst = Infinity;
    for (const { a, z, extra } of clear) {
      // Straight through the middle of a small gap; anywhere inside a wide one, a little clear of what is beside it.
      const room = Math.min(4, (z - a) / 2);
      const at = Math.min(Math.max(want, a + room), z - room);
      const cost = Math.abs(at - want) + extra + (z - a < 2 ? width * 0.07 : 0); // go a little out of the way for a real space
      if (cost < worst) { worst = cost; best = at; }
    }
    if (best > (cuts.at(-1) ?? 0) + 1 && best < width - 1) cuts.push(best);
  }
  return [0, ...cuts].map((from, i) => ({ from, to: cuts[i] ?? width }));
}

/** The edge of a strip, top to bottom, `out` being the way the missing part lies. It is torn through the metal but goes straight past any port beside it. */
export function tear(x: number, height: number, boxes: Pick<PortBox, 'x' | 'y' | 'w' | 'h'>[], out: 1 | -1, depth = 1.6, tooth = 3.4): [number, number][] {
  const beside = boxes.filter((b) => (out === 1 ? b.x + b.w <= x + 0.01 && b.x + b.w > x - depth - 1 : b.x >= x - 0.01 && b.x < x + depth + 1));
  const points: [number, number][] = [[x, -1]];
  for (let y = tooth / 2, i = 1; y < height + 1; y += tooth, i++) {
    const clear = beside.every((b) => y < b.y - 0.8 || y > b.y + b.h + 0.8);
    points.push([i % 2 && clear ? x - out * depth : x, y]);
  }
  points.push([x, height + 1]);
  return points;
}

export type Drawn = { strips: Strip[]; /** Screen pixels for each millimetre. */ scale: number };
type Limits = { /** Fold rather than go smaller than this. */ least?: number; most?: number; /** In pixels. */ tallest?: number; /** Pixels to keep clear beside it, for its height to be written in, while it is in one piece. */ beside?: number };

/**
 * How to draw a face in the room there is. Big enough to read the port names when it can be: it folds before the names get too small,
 * and small things are not blown up past `most`. A side with no ports has nothing to read, so it never folds.
 */
export function drawn(t: { width: number; height: number }, across: Across, room: number, { least = 1.9, most = 4.2, tallest = 360, beside = 0 }: Limits = {}): Drawn {
  const clear = room - beside;
  const whole = Math.min(clear / t.width, most, tallest / t.height);
  if (whole >= least || !across.ports.length || t.height * least > tallest / 1.5 || t.width <= t.height) return { strips: [{ from: 0, to: t.width }], scale: whole };
  const n = Math.min(4, Math.ceil((least * t.width) / clear));
  const cut = strips(t.width, across, n);
  const longest = Math.max(...cut.map((c) => c.to - c.from));
  return { strips: cut, scale: Math.min(room / longest, most) };
}

/** How to draw both sides so they come out the same size, and whether they fit beside each other. `margin` is kept for the dimension beside the front. */
export function drawnBoth(t: { width: number; height: number }, { front, rear }: Record<'front' | 'rear', Across>, room: number, margin: number, gap: number): { front: Drawn; rear: Drawn; beside: boolean } {
  const half = (room - gap) / 2;
  // Side by side only when both can still be read.
  const beside = margin > 0 && (half - margin) / t.width >= Math.min(2.4, 360 / t.height);
  const each = beside ? half : room;
  const a = drawn(t, front, each, { beside: margin });
  // A folded front has no dimension beside it, so a back with nothing on it can be as wide as the folds are.
  const b = drawn(t, rear, each, { beside: a.strips.length > 1 && !rear.ports.length ? 0 : margin });
  const scale = Math.min(front.ports.length ? a.scale : Infinity, rear.ports.length ? b.scale : Infinity, 4.2);
  const fit = (d: Drawn, blank: boolean): Drawn => ({ ...d, scale: blank ? Math.min(d.scale, scale) : scale });
  return { front: fit(a, !front.ports.length), rear: fit(b, !rear.ports.length), beside };
}

/** Ports whose names have no room on the face itself. Thin boxes have ports almost to the edge. */
export const unprinted = (boxes: PortBox[]): PortBox[] => boxes.filter((b) => !nameSize(b));
