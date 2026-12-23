import { describe, expect, it } from 'vitest';
import { faceplate } from '../../../shared/faceplate.ts';
import { LIBRARY } from '../../../shared/library/index.ts';
import { makeGroup, makeTemplate } from '../../../shared/make.ts';
import type { Template } from '../../../shared/schema.ts';
import { drawn, drawnBoth, strips, tear, unprinted } from './folds.ts';

const lib = (id: string): Template => LIBRARY.find((t) => t.id === id)!;

describe('folding a wide face', () => {
  it('covers the whole face and never cuts through a port', () => {
    for (const t of LIBRARY) for (const side of ['front', 'rear'] as const) for (const n of [2, 3, 4]) {
      const boxes = faceplate(t)[side];
      const cut = strips(t.width, boxes, n);
      expect(cut[0].from).toBe(0);
      expect(cut.at(-1)!.to).toBe(t.width);
      cut.forEach((c, i) => { if (i) expect(c.from).toBe(cut[i - 1].to); expect(c.to).toBeGreaterThan(c.from); });
      for (const { to } of cut.slice(0, -1)) {
        const hit = boxes.find((b) => b.x + 0.01 < to && b.x + b.w - 0.01 > to);
        expect(hit?.id, `${t.id} ${side} cut at ${to}`).toBeUndefined();
      }
    }
  });

  it('stays in one piece on a wide screen and folds on a phone', () => {
    const t = lib('gen-switch-48-poe');
    const boxes = faceplate(t).front;
    expect(drawn(t, boxes, 1232).strips).toHaveLength(1);
    const phone = drawn(t, boxes, 343);
    expect(phone.strips.length).toBe(3);
    expect(phone.scale).toBeGreaterThan(1.5);
    for (const c of phone.strips) expect((c.to - c.from) * phone.scale).toBeLessThanOrEqual(343.01);
  });

  it('does not blow small boxes up out of all proportion, or fold tall ones', () => {
    const mini = lib('ubnt-usw-flex-mini');
    expect(drawn(mini, faceplate(mini).front, 1232)).toEqual({ strips: [{ from: 0, to: 107 }], scale: 4.2 });
    const tv = lib('gen-tv');
    const big = drawn(tv, faceplate(tv).front, 1232);
    expect(big.strips).toHaveLength(1);
    expect(tv.height * big.scale).toBeLessThanOrEqual(360.01);
    const ap = lib('ubnt-u6-lr');
    expect(drawn(ap, [], 343).strips).toHaveLength(1);
  });
});

describe('both sides of a type', () => {
  const both = (id: string, room: number, margin = 72) => drawnBoth(lib(id), faceplate(lib(id)), room, margin, 40);
  const wide = (t: { width: number }, d: { strips: { from: number; to: number }[]; scale: number }) => Math.max(...d.strips.map((c) => c.to - c.from)) * d.scale;

  it('come out the same size, with room kept for the height beside the front', () => {
    for (const t of LIBRARY) for (const room of [343, 660, 976, 1392, 1872]) {
      const sides = faceplate(t);
      const how = drawnBoth(t, sides, room, room > 700 ? 72 : 0, 40);
      const each = how.beside ? (room - 40) / 2 : room;
      if (sides.front.length && sides.rear.length) expect(how.front.scale, `${t.id} at ${room}`).toBe(how.rear.scale);
      for (const d of [how.front, how.rear]) expect(wide(t, d), `${t.id} at ${room}`).toBeLessThanOrEqual(each + 0.01);
      if (how.front.strips.length === 1 && room > 700) expect(wide(t, how.front), `${t.id} at ${room}`).toBeLessThanOrEqual(each - 72 + 0.01);
    }
  });

  it('take the whole width once the front is folded, for then its height isn’t written beside it', () => {
    const whole = lib('gen-switch-48-poe');
    const bare = { ...whole, groups: whole.groups.filter((g) => g.face === 'front') };
    const how = drawnBoth(bare, faceplate(bare), 976, 72, 40);
    expect(how.front.strips).toHaveLength(2);
    expect(wide(bare, how.front)).toBeCloseTo(976, 1);
    expect(wide(bare, how.rear)).toBeCloseTo(976, 1);
  });

  it('stand beside each other when both can still be read, and under each other when not', () => {
    expect(both('ubnt-usw-flex-mini', 1392).beside).toBe(true);
    expect(both('ubnt-usw-flex-mini', 361, 0).beside).toBe(false);
    expect(both('gen-switch-48-poe', 1392).beside).toBe(false);
  });
});

describe('a torn edge', () => {
  it('goes through the metal and never through a port', () => {
    const t = lib('gen-switch-48-poe');
    const boxes = faceplate(t).front;
    for (const { to } of strips(t.width, boxes, 3).slice(0, -1)) for (const out of [1, -1] as const) {
      const mine = boxes.filter((b) => (out === 1 ? b.x < to : b.x >= to - 0.01));
      const edge = tear(to, t.height, mine, out);
      expect(edge.some(([x]) => x !== to), 'it is torn somewhere').toBe(true);
      for (const [x, y] of edge) {
        const hit = mine.find((b) => x > b.x + 0.01 && x < b.x + b.w - 0.01 && y > b.y && y < b.y + b.h);
        expect(hit?.label, `at ${x}, ${y}`).toBeUndefined();
      }
    }
  });

  it('leaves a side without ports in one piece', () => {
    expect(drawn(lib('gen-switch-48-poe'), [], 343).strips).toHaveLength(1);
  });
});

describe('names a face has no room for', () => {
  it('finds the ports of thin boxes, and none on a rack switch', () => {
    const thin = makeTemplate({ id: 'thin', maker: 'Nobody', model: 'Thin', kind: 'switch', form: 'desktop', width: 107, height: 15, groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 5 })] });
    expect(unprinted(faceplate(thin).front)).toHaveLength(5);
    const rack = lib('gen-switch-48-poe');
    expect(unprinted(faceplate(rack).front)).toEqual([]);
  });
});
