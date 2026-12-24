import { describe, expect, it } from 'vitest';
import { faceplate, type PortBox } from '../../shared/faceplate.ts';
import { LIBRARY } from '../../shared/library/index.ts';
import { layFace, type Rect } from './faces.ts';
import { NAME_REACH, measure, nameBox } from './print.ts';

type Area = { x0: number; y0: number; x1: number; y1: number };
const touch = (a: Area, b: Area): boolean => a.x0 < b.x1 - 0.05 && b.x0 < a.x1 - 0.05 && a.y0 < b.y1 - 0.05 && b.y0 < a.y1 - 0.05;
const hole = (b: PortBox): Area => ({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h });

/** Every name that is printed over something else on this side. */
function clashes(boxes: PortBox[]): string[] {
  const names = boxes.flatMap((b) => { const at = nameBox(b); return at ? [{ b, at }] : []; });
  return names.flatMap(({ b, at }, i) => [
    ...names.slice(i + 1).filter((o) => touch(at, o.at)).map((o) => `${b.label} and ${o.b.label}`),
    ...boxes.filter((o) => o !== b && touch(at, hole(o))).map((o) => `${b.label} on ${o.id}`),
  ]);
}

describe('names printed beside sockets', () => {
  it('stay clear of each other and of every socket, on all the equipment in the library', () => {
    const wrong = LIBRARY.flatMap((t) => (['front', 'rear'] as const).flatMap((side) => clashes(faceplate(t)[side]).map((what) => `${t.id} ${side}: ${what}`)));
    expect(wrong).toEqual([]);
  });

  it('are printed for nearly every socket', () => {
    const all = LIBRARY.flatMap((t) => { const f = faceplate(t); return [...f.front, ...f.rear]; });
    expect(all.filter((b) => nameBox(b)).length / all.length).toBeGreaterThan(0.95);
  });
});

describe('everything else on a flat face', () => {
  it('leaves the names of the sockets alone, on all the equipment in the library', () => {
    const wrong = LIBRARY.flatMap((t) => (['front', 'rear'] as const).flatMap((side) => {
      const laid = layFace({ name: 'Packaging battery backup', kind: t.kind }, t, faceplate(t), side, measure, NAME_REACH);
      const flat = (r: Rect): Area => ({ x0: r.x0 + t.width / 2, x1: r.x1 + t.width / 2, y0: t.height - r.y1, y1: t.height - r.y0 });
      const parts: [string, Area][] = [
        ...laid.vents.map((v): [string, Area] => ['a vent', flat(v.rect)]), ...laid.bays.map((b): [string, Area] => ['a drive', flat(b)]),
        ...(laid.screen ? [['the screen', flat(laid.screen)] as [string, Area]] : []), ...(laid.tape ? [['the tape', flat(laid.tape.rect)] as [string, Area]] : []),
        ...laid.words.map((w): [string, Area] => [w.text, flat({ x0: w.x, x1: w.x + measure(w.text, w.style) * w.size, y0: w.y - w.size * 0.36, y1: w.y + w.size * 0.36 })]),
      ];
      const names = faceplate(t)[side].flatMap((b) => { const at = nameBox(b); return at ? [{ b, at }] : []; });
      return parts.flatMap(([what, area]) => names.filter((n) => touch(area, n.at)).map((n) => `${t.id} ${side}: ${what} on ${n.b.label}`));
    }));
    expect(wrong).toEqual([]);
  });
});

describe('how wide words are', () => {
  it('knows narrow letters from wide ones, and each way of printing', () => {
    expect(measure('Till', 'tape')).toBeCloseTo(1.2, 1);
    expect(measure('Core switch', 'tape')).toBeCloseTo(4.86, 1);
    expect(measure('Core switch', 'maker')).toBeCloseTo(6.43, 1);
    expect(measure('Core switch', 'model')).toBeCloseTo(4.67, 1);
  });
  it('counts an accent as part of its letter, and has a guess for any other script', () => {
    expect(measure('Café Zoë', 'tape')).toBe(measure('Cafe Zoe', 'tape'));
    expect(measure('東京', 'tape')).toBe(2);
    expect(measure('Склад', 'tape')).toBeGreaterThan(2.5);
    expect(measure('', 'tape')).toBe(0);
  });
});
