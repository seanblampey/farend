import { describe, expect, it } from 'vitest';
import { demoSite } from './demo/site.ts';
import { sideToPlug, usualCable, usualColour, whyNotConnect, whyNotJoin, whyTaken } from './joins.ts';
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
  it('says when a port of this site is taken, whichever end it is', () => {
    const site = demoSite();
    const [free, other, busy] = [{ deviceId: 'core', portId: 'lan-33' }, { deviceId: 'panel-a', portId: 'p-20' }, { deviceId: 'panel-a', portId: 'p-21' }];
    expect(whyNotConnect(site, free, other)).toBeNull();
    expect(whyNotConnect(site, free, busy)).toBe('Patch panel A port 21 already has a cable in it.');
    expect(whyNotConnect(site, busy, free)).toBe('Patch panel A port 21 already has a cable in it.');
    expect(whyTaken(site, busy)).toBe('Patch panel A port 21 already has a cable in it.');
    // The back of the same jack is another matter, and so is a port that no longer exists.
    expect(whyTaken(site, { deviceId: 'panel-a', portId: 'p-20', side: 'back' })).toBeNull();
    expect(whyNotConnect(site, free, { deviceId: 'panel-a', portId: 'p-99' })).toMatch(/no longer in the record/);
    expect(whyNotConnect(site, free, { deviceId: 'ups', portId: 'out-6' })).toMatch(/power/);
  });
  it('plugs into the front of a panel first, and into the back once that is taken', () => {
    const site = demoSite();
    expect(sideToPlug(site, { deviceId: 'panel-a', portId: 'p-20' })).toBe('front');
    expect(sideToPlug(site, { deviceId: 'panel-a', portId: 'p-21' })).toBe('back');
    // Anything else has one side only, taken or not.
    expect(sideToPlug(site, { deviceId: 'core', portId: 'lan-17' })).toBe('front');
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
