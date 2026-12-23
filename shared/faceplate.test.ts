import { describe, expect, it } from 'vitest';
import { faceplate, type PortBox } from './faceplate.ts';
import { makeGroup, makeTemplate } from './make.ts';
import { Template, type PortGroup } from './schema.ts';

const box = (groups: PortGroup[], p: Partial<Template> = {}) => makeTemplate({ id: 'x', maker: '', model: 'X', kind: 'switch', groups, ...p });
const jacks = (id: string, count: number, p: Partial<PortGroup> = {}) => makeGroup({ id, kind: 'rj45', count, ...p });
const touch = (a: PortBox, b: PortBox): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const lap = (boxes: PortBox[]): boolean => boxes.some((a, i) => boxes.slice(i + 1).some((b) => touch(a, b)));

describe('where sockets go on a face', () => {
  it('stands one socket above another when it is told how far down each one is', () => {
    const { front } = faceplate(box([
      makeGroup({ id: 'con', kind: 'console', count: 1, x: 40, y: 4, labels: ['Console'] }), jacks('mgmt', 1, { x: 40, y: 24, labels: ['Mgmt'] }), jacks('lan', 8, { x: 80 })]));
    const [con, mgmt, lan] = ['con-1', 'mgmt-1', 'lan-1'].map((id) => front.find((b) => b.id === id)!);
    expect([con.y, mgmt.y]).toEqual([4, 24]);
    expect(lan.y + lan.h / 2).toBeCloseTo(43.65 / 2, 5); // and the rest stay halfway up
    expect(lap(front)).toBe(false);
  });

  it('prints each name on the side with bare metal, and says how much there is', () => {
    const { front } = faceplate(box([jacks('a', 1, { x: 40, y: 8 }), jacks('b', 1, { x: 40, y: 22.4 })]));
    expect(front.map((b) => b.labelAt)).toEqual(['above', 'below']);
    expect(front[0].room).toBeCloseTo(8, 5);
    expect(front[1].room).toBeCloseTo(43.65 - 22.4 - 11.6, 5);
    // A single row in the middle has the same above and below, and names go above.
    const [plain] = faceplate(box([jacks('a', 8)])).front;
    expect([plain.labelAt, plain.room]).toEqual(['above', expect.closeTo((43.65 - 11.6) / 2, 5)]);
  });

  it('gives a tall column of jacks a gap for each number, when there is the height for it', () => {
    const tower = faceplate(box([jacks('lan', 5, { rows: 5 })], { form: 'desktop', width: 110, height: 184, depth: 110 })).front;
    expect(new Set(tower.map((b) => b.x)).size).toBe(1);
    expect(tower.every((b) => b.labelAt === 'above' && b.room >= 7)).toBe(true);
    // Three rows on a one-unit panel only just fit, so there is nowhere to print the ones in between.
    const tight = faceplate(box([jacks('p', 36, { rows: 3 })])).front;
    expect(lap(tight)).toBe(false);
    expect(tight.filter((b) => b.row === 1).every((b) => b.room < 3)).toBe(true);
  });

  it('never pushes a socket past the bottom edge', () => {
    const { front } = faceplate(box([jacks('a', 2, { rows: 2, x: 40, y: 30 })]));
    expect(Math.max(...front.map((b) => b.y + b.h))).toBeLessThan(43.651);
  });

  it('keeps the name plate clear of ports that were put near the left', () => {
    const near = faceplate(box([jacks('lan', 24, { rows: 2, x: 50 })]));
    expect(near.plate.x + near.plate.w).toBeLessThan(50);
    expect(faceplate(box([jacks('lan', 24, { rows: 2, x: 200 })])).plate.w).toBeGreaterThan(60);
  });

  it('reads equipment saved before sockets could be placed up and down', () => {
    const { y: _gone, ...old } = jacks('lan', 4);
    expect(Template.parse({ ...box([]), groups: [old] }).groups[0].y).toBeNull();
  });
});
