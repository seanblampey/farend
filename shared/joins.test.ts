import { describe, expect, it } from 'vitest';
import { usualCable, usualColour, whyNotJoin } from './joins.ts';
import { JACKETS } from './words.ts';

describe('joining ports', () => {
  it('refuses pairs that can’t work, and says why', () => {
    expect(whyNotJoin('rj45', 'outlet')).toMatch(/power/);
    expect(whyNotJoin('outlet', 'outlet')).toMatch(/both power outlets/);
    expect(whyNotJoin('coax', 'rj45')).toMatch(/coax/i);
    expect(whyNotJoin('outlet', 'inlet')).toBeNull();
    expect(whyNotJoin('dc', 'outlet')).toBeNull(); // a plug pack goes in between
    expect(whyNotJoin('dc', 'inlet')).toMatch(/One end has to be an outlet/);
    expect(whyNotJoin('dc', 'rj45')).toMatch(/power/);
    expect(whyNotJoin('rj45', 'rj45')).toBeNull();
    expect(whyNotJoin('sfp', 'rj45')).toBeNull(); // a copper module
    expect(whyNotJoin('usb', 'console')).toBeNull();
    expect(whyNotJoin('rj45', 'fiber')).toMatch(/fibre plug/);
    expect(whyNotJoin('sfp', 'fiber')).toBeNull(); // an optical module
  });
  it('picks the usual cable', () => {
    expect(usualCable('rj45', 'rj45')).toBe('cat6');
    expect(usualCable('outlet', 'inlet')).toBe('power');
    expect(usualCable('dc', 'outlet')).toBe('power');
    expect(usualCable('sfp', 'sfp')).toBe('dac');
    expect(usualCable('sfp', 'fiber')).toBe('fiber-multi');
    expect(usualCable('rj45', 'console')).toBe('console');
  });
  it('uses colours the picker offers', () => {
    const offered: string[] = JACKETS.map((j) => j.hex);
    for (const k of ['fiber-multi', 'fiber-single', 'dac', 'power', 'coax'] as const) expect(offered).toContain(usualColour(k));
    expect(usualColour('cat6')).toBeNull();
  });
});
