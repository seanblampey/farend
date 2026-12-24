import { describe, expect, it } from 'vitest';
import { demoSite } from './demo/site.ts';
import { drawnAs, handLead, sideToPlug, sureBetween, sureCable, usualBetween, usualCable, usualColour, whyNotConnect, whyNotJoin, whyTaken } from './joins.ts';
import { makeCable, placeEnd, portEnd } from './make.ts';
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
  it('is sure of a cable from its sockets only when nothing else goes in them', () => {
    expect([sureCable('outlet', 'inlet'), sureCable('dc', 'outlet'), sureCable('coax', 'coax'), sureCable('rj45', 'console'), sureCable('rj11', 'rj11'), sureCable('usb', 'usb')]).toEqual(['power', 'power', 'coax', 'console', 'phone', 'other']);
    // Any of five sorts of network cable, two sorts of fibre, or a direct attach lead.
    for (const [a, b] of [['rj45', 'rj45'], ['sfp', 'sfp'], ['sfp', 'fiber'], ['fiber', 'fiber'], ['sfp', 'rj45'], ['rj11', 'rj45']] as const) expect(sureCable(a, b), `${a} to ${b}`).toBe('unknown');
  });
  it('goes by whichever ends are in the record', () => {
    const site = demoSite();
    const [switchPort, till, sfp, wall] = [portEnd('core', 'lan-19'), portEnd('till-1', 'lan-1'), portEnd('core', 'sfp-3'), placeEnd('Brewhouse wall')];
    expect(usualBetween(site, switchPort, till)).toBe('cat6');
    expect(usualBetween(site, sfp, portEnd('office-switch', 'sfp-2'))).toBe('dac');
    expect(usualBetween(site, portEnd('ups', 'out-2'), portEnd('server', 'psu-1'))).toBe('power');
    expect(usualBetween(site, sfp, wall)).toBe('fiber-multi');
    expect(usualBetween(site, placeEnd('Roof'), portEnd('lte', 'ant-1'))).toBe('coax');
    expect(usualBetween(site, null, null)).toBe('cat6');
    expect([sureBetween(site, switchPort, till), sureBetween(site, sfp, portEnd('office-switch', 'sfp-2')), sureBetween(site, sfp, wall), sureBetween(site, null, null)]).toEqual(['unknown', 'unknown', 'unknown', 'unknown']);
    expect([sureBetween(site, portEnd('ups', 'out-2'), portEnd('server', 'psu-1')), sureBetween(site, portEnd('ups', 'out-2'), null), sureBetween(site, placeEnd('Roof'), portEnd('lte', 'ant-1'))]).toEqual(['power', 'power', 'coax']);
  });
  it('draws a cable of no known type as the usual one, because a picture has to show some plug', () => {
    const site = demoSite();
    const cable = makeCable({ a: portEnd('core', 'sfp-3'), b: portEnd('office-switch', 'sfp-2') });
    expect([cable.kind, drawnAs(site, cable)]).toEqual(['unknown', 'dac']);
    expect(drawnAs(site, { ...cable, kind: 'fiber-single' })).toBe('fiber-single');
  });
  it('puts in a lead by hand in the colour that was picked, and of a type only when the sockets settle it', () => {
    expect(handLead('rj45', 'rj45', '#2e9b57')).toEqual({ kind: 'unknown', color: '#2e9b57' });
    expect(handLead('sfp', 'sfp', null)).toEqual({ kind: 'unknown', color: null });
    expect(handLead('outlet', 'inlet', '#2e9b57')).toEqual({ kind: 'power', color: '#2b3032' }); // the green was for the network leads either side of it
  });
  it('uses colours the picker offers', () => {
    const offered: string[] = JACKETS.map((j) => j.hex);
    for (const k of ['fiber-multi', 'fiber-single', 'dac', 'power', 'coax'] as const) expect(offered).toContain(usualColour(k));
    expect(usualColour('cat6')).toBeNull();
  });
});
