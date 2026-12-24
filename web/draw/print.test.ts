import { describe, expect, it } from 'vitest';
import { faceplate, type PortBox } from '../../shared/faceplate.ts';
import { LIBRARY } from '../../shared/library/index.ts';
import { nameBox } from './print.ts';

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
