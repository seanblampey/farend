import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../../shared/library/index.ts';
import type { Template } from '../../../shared/schema.ts';
import { place, setGroup } from './draft.ts';
import { NEAT, clearSpot, reach, settleAt, sizeOf, spans, usable } from './layout.ts';

const lib = (id: string): Template => LIBRARY.find((t) => t.id === id)!;
const t = lib('gen-switch-24');
const sfp = t.groups[1];

describe('how wide a group really is', () => {
  it('agrees with the faceplate when there is room for everything', () => {
    for (const s of spans(t, 'front')) expect(sizeOf(s.g).w).toBeCloseTo(s.to - s.from, 5);
    expect(sizeOf(sfp).h).toBe(9);
  });

  it('is not fooled by a face that squashes its ports', () => {
    const packed = { ...lib('gen-switch-5'), groups: [{ ...t.groups[0], rows: 1 }] };
    const [s] = spans(packed, 'front');
    expect(sizeOf(s.g).w).toBeGreaterThan(s.to - s.from + 100);
  });
});

describe('finding room', () => {
  it('moves a group off its neighbour, to the nearest side with space', () => {
    const [lan] = spans(t, 'front');
    const on = place(t, 'sfp', Math.round(lan.to) - 5);
    const x = clearSpot(on, 'sfp')!;
    expect(x).toBeGreaterThanOrEqual(lan.to + NEAT);
    expect(x).toBeLessThan(lan.to + NEAT + 2);
    const early = place(t, 'sfp', Math.round(lan.from) + 5);
    expect(clearSpot(early, 'sfp')!).toBeLessThan(lan.from);
  });

  it('says so when there is none', () => {
    const wide = setGroup(place(lib('gen-switch-48'), 'sfp', 100), 'lan', { rows: 1, x: 20 });
    expect(clearSpot(wide, 'sfp')).toBeNull();
    expect(clearSpot(t, 'nothing')).toBeNull();
  });

  it('keeps groups between the ears', () => {
    expect(usable(t).left).toBeCloseTo(16);
    expect(reach(t, sfp)).toEqual({ least: 16, most: Math.floor(482.6 - 16 - sizeOf(sfp).w) });
    expect(usable(lib('gen-switch-5'))).toEqual({ left: 0, right: 100 });
  });
});

describe('letting go of a group', () => {
  it('settles on whole millimetres and never leaves the face', () => {
    expect(settleAt(t, sfp, 401.37)).toMatchObject({ x: 401, by: null });
    expect(settleAt(t, sfp, -300).x).toBe(16);
    expect(settleAt(t, sfp, 5000).x).toBe(reach(t, sfp).most);
  });

  it('is drawn to the middle, and to a neat space beside another group', () => {
    const middle = (t.width - sizeOf(sfp).w) / 2;
    expect(settleAt(lib('gen-switch-24'), { ...sfp, id: 'other' }, middle + 1.5)).toMatchObject({ x: Math.round(middle), by: 'middle' });
    const [lan] = spans(t, 'front');
    expect(settleAt(t, sfp, lan.to + NEAT - 2)).toMatchObject({ x: Math.round(lan.to + NEAT), by: 'beside', beside: { id: 'lan' } });
    expect(settleAt(t, sfp, lan.to + NEAT - 2, 0)).toMatchObject({ by: null });
  });
});
