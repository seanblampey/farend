import { describe, expect, it } from 'vitest';
import { bringIn, centred, clearOf, firstView, fitView, furthest, holds, inSight, keepIn, levelAt, NEAR, partWay, showing, touches, zoomAt, type MapSize, type View } from './view.ts';

const room = { w: 1000, h: 600 };
const pad = { top: 50, right: 400, bottom: 80, left: 20 };
const at = (v: View, x: number, y: number): [number, number] => [x * v.k + v.x, y * v.k + v.y];

describe('seeing it all', () => {
  it('puts the whole map in the part of the screen nothing sits on', () => {
    const v = fitView({ w: 2000, h: 900 }, room, pad);
    const [l, t] = at(v, 0, 0);
    const [r, b] = at(v, 2000, 900);
    expect(l).toBeGreaterThanOrEqual(20);
    expect(r).toBeLessThanOrEqual(600.01);
    expect(t).toBeGreaterThanOrEqual(50);
    expect(b).toBeLessThanOrEqual(520.01);
  });
  it('never blows a small map up', () => expect(fitView({ w: 100, h: 50 }, room, pad).k).toBe(1));
  it('puts what it is given in the middle', () => {
    const [x, y] = at(centred({ x: 300, y: 300, w: 100, h: 20 }, 0.5, room, pad), 350, 310);
    expect([x, y]).toEqual([310, 285]);
  });
});

describe('seeing all of a long strip on a phone', () => {
  const phone = { w: 390, h: 620 };
  const edge = { top: 18, right: 14, bottom: 72, left: 14 };
  const strip = (h: number, w = 480): MapSize => ({ w, h, shape: 'tall' });
  it('leaves room to its right for the names', () => {
    const v = fitView(strip(3000), phone, edge);
    const [l] = at(v, 0, 0);
    const [r, b] = at(v, 480, 3000);
    expect(b).toBeLessThanOrEqual(620 - 72 + 0.01);
    expect(l).toBeGreaterThanOrEqual(14);
    expect(390 - r).toBeGreaterThan(l + 150);
  });
  it('stays in the middle while names are still on the map itself', () => {
    const v = fitView(strip(1200), phone, edge);
    expect(levelAt(v.k)).toBe('mid');
    expect(at(v, 240, 0)[0]).toBeCloseTo(195);
  });
  it('never shrinks to nothing: one that is too long starts from its top', () => {
    const v = fitView(strip(20000), phone, edge);
    expect(v.k).toBe(0.1);
    expect(at(v, 0, 0)[1]).toBe(18);
    expect(furthest(strip(20000), phone, edge)).toBe(0.1);
    expect(furthest({ w: 480, h: 20000 }, phone, edge)).toBeLessThan(0.05);
  });
});

describe('starting with a note in the corner', () => {
  const edge = { top: 20, right: 20, bottom: 60, left: 20 };
  const note = { x: 640, y: 16, w: 344, h: 130 };
  const map = { w: 1200, h: 640 };
  const see = (p: typeof edge): View => firstView(map, room, p, false);
  const under = (v: View, b: { x: number; y: number; w: number; h: number }): boolean => {
    const [[l, t], [r, e]] = [at(v, b.x, b.y), at(v, b.x + b.w, b.y + b.h)];
    return l < note.x + note.w && r > note.x && t < note.y + note.h && e > note.y;
  };
  const left = { x: 0, y: 0, w: 230, h: 60 };
  it('leaves the map alone when the note covers nothing', () => expect(clearOf(note, [left, { x: 900, y: 400, w: 200, h: 20 }], edge, see)).toEqual(see(edge)));
  it('lowers it only as far as it takes', () => {
    const right = { x: 900, y: 120, w: 200, h: 20 };
    const v = clearOf(note, [left, right], edge, see);
    expect(under(see(edge), right)).toBe(true);
    expect(under(v, right)).toBe(false);
    expect(at(v, 0, 0)[1]).toBeLessThan(note.y + note.h - 20);
    expect(at(v, 0, 640)[1]).toBeLessThanOrEqual(room.h - edge.bottom + 0.01);
  });
  it('goes below the note when it lies right over the top', () => {
    const v = clearOf({ x: 14, y: 16, w: 972, h: 130 }, [left], edge, see);
    expect(at(v, 0, 0)[1]).toBeGreaterThanOrEqual(146);
  });
});

describe('where to start', () => {
  const none = { top: 10, right: 10, bottom: 10, left: 10 };
  it('shows it all when names can still be read', () => expect(firstView({ w: 1200, h: 600 }, room, none, false).k).toBeCloseTo(980 / 1200));
  it('starts readable at the internet end when it nearly fits', () => {
    const v = firstView({ w: 1600, h: 900 }, room, none, false);
    expect(levelAt(v.k)).toBe('near');
    expect(at(v, 0, 0)).toEqual([10, 10]);
  });
  it('shows an overview of something enormous', () => expect(levelAt(firstView({ w: 7000, h: 4000 }, room, none, false).k)).toBe('far'));
  it('starts big enough to read on a phone, however long the map is', () => {
    const v = firstView({ w: 500, h: 4000 }, { w: 390, h: 640 }, none, true);
    expect(v.k).toBeGreaterThanOrEqual(NEAR);
    expect(at(v, 0, 0)).toEqual([10, 10]);
  });
  it('lets you go out a little further than that, but not into nothing', () => {
    expect(furthest({ w: 7000, h: 4000 }, room, none)).toBeLessThan(fitView({ w: 7000, h: 4000 }, room, none).k);
    expect(furthest({ w: 300, h: 200 }, room, none)).toBe(0.7);
  });
});

describe('bringing something into sight', () => {
  const near: View = { x: 20, y: 50, k: 1 };
  const way = { x: 0, y: 0, w: 680, h: 300 };
  const self = { x: 560, y: 200, w: 120, h: 27 };
  const seen = (v: View, b: { x: number; y: number; w: number; h: number }): boolean => { const [l, t] = at(v, b.x, b.y); const [r, btm] = at(v, b.x + b.w, b.y + b.h); return l >= 20 && t >= 50 && r <= 600 && btm <= 520; };
  it('leaves the map alone when all of it is in sight', () => { const v = { x: 60, y: 90, k: 1 }; expect(bringIn(v, [{ x: 0, y: 0, w: 300, h: 100 }], room, pad)).toEqual(v); });
  it('leaves it alone even when it only just fits', () => {
    const v = { x: 20, y: 50, k: 1 };
    expect(bringIn(v, [{ x: 0, y: 0, w: 580, h: 470 }], room, pad)).toEqual(v);
  });
  it('keeps the same distance while walking from one thing to the next', () => {
    const v = bringIn(near, [way, self], room, pad, near.k);
    expect(v.k).toBe(1);
    expect(seen(v, self)).toBe(true);
  });
  it('goes a little further out to show the whole way back', () => {
    const v = bringIn(near, [way, self], room, pad);
    expect(v.k).toBeLessThan(1);
    expect(levelAt(v.k)).toBe('near');
    expect(seen(v, way)).toBe(true);
  });
  it('shows the thing itself when the whole way back would be too small to read', () => {
    const v = bringIn(near, [{ x: 0, y: 0, w: 2000, h: 300 }, self], room, pad);
    expect(v.k).toBe(1);
    expect(seen(v, self)).toBe(true);
  });
  it('comes close enough to read from far out', () => {
    const v = bringIn({ x: 0, y: 0, k: 0.2 }, [{ x: 0, y: 0, w: 4000, h: 3000 }, self], room, pad);
    expect(levelAt(v.k)).toBe('near');
    expect(seen(v, self)).toBe(true);
  });
});

describe('moving about', () => {
  const v = { x: 30, y: -10, k: 0.8 };
  it('zooms to the pointer', () => {
    const world = [(200 - v.x) / v.k, (150 - v.y) / v.k];
    const [x, y] = at(zoomAt(v, 1.7, 200, 150), world[0], world[1]);
    expect(x).toBeCloseTo(200);
    expect(y).toBeCloseTo(150);
  });
  it('does not move for something already in sight', () => expect(showing(v, { x: 200, y: 200, w: 100, h: 20 }, room, pad)).toEqual(v));
  it('moves just enough for something under the side panel', () => {
    const to = showing(v, { x: 900, y: 200, w: 100, h: 20 }, room, pad);
    expect(at(to, 1000, 0)[0]).toBeCloseTo(1000 - 400 - 16);
    expect(to.y).toBe(v.y);
  });
  it('lines up the start of something too big to fit', () => expect(at(showing(v, { x: 900, y: 0, w: 3000, h: 20 }, room, pad), 900, 0)[0]).toBeCloseTo(20 + 16));
  it('always keeps a corner of the map on screen', () => {
    const map = { w: 1000, h: 700 };
    const gone = keepIn({ x: -9000, y: 9000, k: 1 }, map, room, pad);
    expect(at(gone, 1000, 0)[0]).toBeGreaterThan(pad.left);
    expect(at(gone, 0, 0)[1]).toBeLessThan(room.h - pad.bottom);
    expect(keepIn(v, map, room, pad)).toEqual(v);
  });
  it('starts and ends a flight exactly where it should', () => {
    const b = { x: -400, y: 90, k: 2 };
    expect(partWay(v, b, 0)).toEqual(v);
    const end = partWay(v, b, 1);
    expect([end.x, end.y, end.k]).toEqual([expect.closeTo(b.x), expect.closeTo(b.y), expect.closeTo(b.k)]);
    expect(partWay(v, { ...v, x: 130 }, 0.5).x).toBe(80);
  });
  it('knows what is in sight', () => {
    const box = inSight({ x: -100, y: 0, k: 2 }, room);
    expect(box).toEqual({ x: 50, y: 0, w: 500, h: 300 });
    expect(touches(box, { x: 540, y: 290, w: 50, h: 50 })).toBe(true);
    expect(touches(box, { x: 560, y: 290, w: 50, h: 50 })).toBe(false);
    expect(holds(box, { x: 60, y: 10, w: 10, h: 10 })).toBe(true);
    expect(holds(box, { x: 545, y: 10, w: 10, h: 10 })).toBe(false);
  });
});
