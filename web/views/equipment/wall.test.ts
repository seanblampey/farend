import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../../shared/library/index.ts';
import { makeTemplate } from '../../../shared/make.ts';
import { DeviceKind, type Template } from '../../../shared/schema.ts';
import { find } from './search.ts';
import { FAMILIES, HALF, TALLEST, WIDEST, bays, cutDown, isWide, kindsIn, makersIn, torn } from './wall.ts';

const mine = makeTemplate({ id: 't_1', maker: 'Ubiquiti', model: 'Ours', kind: 'switch', custom: true });

describe('the wall', () => {
  it('has a place for every kind, once', () => {
    expect(FAMILIES.flatMap((f) => f.kinds).sort()).toEqual([...DeviceKind.options].sort());
  });

  it('hangs every type once, switches first', () => {
    const wall = bays(LIBRARY, false);
    expect(wall[0].title).toBe('Switches');
    const hung = wall.flatMap((b) => b.shelves.flatMap((s) => s.types));
    expect(hung.length).toBe(LIBRARY.length);
    expect(new Set(hung).size).toBe(LIBRARY.length);
    for (const b of wall) expect(b.shelves.reduce((n, s) => n + s.types.length, 0)).toBe(b.n);
  });

  it('puts what people made first, then everyday gear, then makers from A to Z', () => {
    const [switches] = bays([...LIBRARY, mine], false);
    const titles = switches.shelves.map((s) => s.title);
    expect(titles.slice(0, 2)).toEqual(['Made here', 'Everyday equipment']);
    expect(titles.slice(2)).toEqual([...titles.slice(2)].sort((a, b) => a.localeCompare(b)));
    expect(switches.shelves[0].types).toEqual([mine]);
  });

  it('puts full-width gear before small boxes on each shelf', () => {
    for (const b of bays(LIBRARY, false)) for (const s of b.shelves) {
      const wide = s.types.map(isWide);
      expect(wide.lastIndexOf(true), `${b.title} ${s.title}`).toBeLessThan(wide.includes(false) ? wide.indexOf(false) : Infinity);
    }
  });

  it('keeps the best answers first after a search', () => {
    const { types } = find(LIBRARY, 'flex');
    const [first] = bays(types, true);
    expect(first.shelves).toHaveLength(1);
    expect(first.shelves[0].title).toBe('');
    expect(first.shelves[0].types[0]).toBe(types[0]);
  });

  it('counts kinds and makers', () => {
    const types: Template[] = [...LIBRARY.filter((t) => t.maker === 'WatchGuard'), mine];
    expect(kindsIn(types)).toEqual([{ kind: 'switch', n: 1 }, { kind: 'firewall', n: types.length - 1 }]);
    expect(makersIn(types)).toEqual([{ key: 'mine', n: 1 }, { key: 'WatchGuard', n: types.length - 1 }]);
  });
});

describe('gear too big to hang whole', () => {
  it('leaves rack gear alone and cuts a big screen down', () => {
    expect(cutDown({ width: 482.6, height: 88.1 })).toBeNull();
    expect(cutDown({ width: 1110, height: 640 })).toEqual({ width: WIDEST, height: TALLEST, right: true, top: true });
    expect(cutDown({ width: 420, height: 380 })).toEqual({ width: 420, height: TALLEST, right: false, top: true });
    for (const t of LIBRARY.filter((x) => x.form === 'rack')) expect(cutDown(t), t.id).toBeNull();
  });

  it('tears an edge without wandering off it', () => {
    const edge = torn([0, 0], [300, 0]);
    expect(edge[0]).toEqual([0, 0]);
    expect(edge.at(-1)).toEqual([300, 0]);
    for (const [, y] of edge) expect(Math.abs(y)).toBeLessThanOrEqual(5);
    const side = torn([480, 0], [480, 300]);
    for (const [x] of side) expect(Math.abs(x - 480)).toBeLessThanOrEqual(5);
  });

  it('fits two small things in the width of one rack, at any size the wall is drawn', () => {
    for (const scale of [0.65, 0.76, 1, 1.2]) expect(2 * HALF * scale + 24).toBeLessThanOrEqual(WIDEST * scale + 1);
  });
});
