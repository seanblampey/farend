import { describe, expect, it } from 'vitest';
import { FINISH, isPale, toned } from './palette.ts';

describe('shades of a finish', () => {
  it('stay real colours however far they are pushed', () => {
    for (const { body } of Object.values(FINISH)) for (const by of [0.1, 0.92, 1.25, 1.7, 4]) expect(toned(body, by).color).toMatch(/^#[0-9a-f]{6}$/);
    expect(toned(FINISH.white.body, 1.7).color).toBe('#ffffff');
  });
  it('knows which cases are pale', () => {
    expect(Object.entries(FINISH).filter(([, f]) => isPale(f.body)).map(([name]) => name).sort()).toEqual(['beige', 'silver', 'white']);
  });
});
