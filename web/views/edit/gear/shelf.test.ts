import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../../../shared/library/index.ts';
import type { Template } from '../../../../shared/schema.ts';
import { columnsFor, drawnAt, neighbour } from './shelf.ts';

const type = (id: string): Template => LIBRARY.find((t) => t.id === id) as Template;

describe('sizes on the shelf', () => {
  it('gives 19-inch gear half the width and small gear only what it needs', () => {
    expect(columnsFor(482.6, 2)).toBe(6);
    expect(columnsFor(254, 2)).toBe(4);
    expect(columnsFor(100, 2)).toBe(2);
    expect(columnsFor(100, 3)).toBe(3);
    expect(columnsFor(148.8, 2)).toBe(2);
    expect(columnsFor(150, 2)).toBe(3);
  });
  it('draws everything that goes in a rack at full size, and big things smaller', () => {
    for (const t of LIBRARY) if (t.form === 'rack' && t.units <= 3) expect(drawnAt(t), t.id).toBe(1);
    expect(drawnAt(type('gen-switch-5'))).toBe(1);
    expect(drawnAt(type('gen-ap'))).toBe(0.5);
    expect(drawnAt(type('gen-till'))).toBe(0.5);
    expect(drawnAt(type('gen-tv'))).toBe(0.25);
  });
});

describe('arrow keys', () => {
  // Two wide things, then three narrow ones, then one on its own.
  const boxes = [[0, 0, 400], [420, 0, 400], [0, 100, 130], [150, 100, 130], [600, 100, 130], [0, 200, 130]].map(([left, top, width]) => ({ left, top, width }));
  it('goes along the shelf and to the closest thing above or below', () => {
    expect(neighbour(boxes, 0, 'ArrowRight')).toBe(1);
    expect(neighbour(boxes, 0, 'ArrowDown')).toBe(3);
    expect(neighbour(boxes, 1, 'ArrowDown')).toBe(4);
    expect(neighbour(boxes, 4, 'ArrowUp')).toBe(1);
    expect(neighbour(boxes, 4, 'ArrowDown')).toBe(5);
    expect(neighbour(boxes, 3, 'Home')).toBe(0);
    expect(neighbour(boxes, 0, 'End')).toBe(5);
  });
  it('stops at the edges', () => {
    expect(neighbour(boxes, 0, 'ArrowUp')).toBeNull();
    expect(neighbour(boxes, 0, 'ArrowLeft')).toBeNull();
    expect(neighbour(boxes, 5, 'ArrowDown')).toBeNull();
    expect(neighbour(boxes, 5, 'ArrowRight')).toBeNull();
  });
});
