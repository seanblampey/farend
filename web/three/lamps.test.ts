import { describe, expect, it } from 'vitest';
import { demoLive } from '../../shared/demo/live.ts';
import { demoSite } from '../../shared/demo/site.ts';
import type { SiteLive } from '../../shared/schema.ts';
import { bytes } from './geo/solid.ts';
import { lampShape, shine } from './lamps.ts';
import { LAMP } from './palette.ts';

const site = demoSite();
const live = demoLive('2026-12-24T05:00:00.000Z');

/** The colour each light ends up with: a name out of the palette, 'dark', or 'bolt' for the white of a port that only gives power. */
function lights(names: [device: string, port: string | null][], heard: SiteLive | null = live, on = site): string[] {
  const list = names.map(([deviceId, portId]) => ({ at: [0, 0, 0] as [number, number, number], turn: 1 as const, w: 2.6, h: 1.5, object: 0, deviceId, portId }));
  const shape = lampShape(list);
  shine({ shape, list }, on, heard, 'light');
  const [light, bolt] = [shape.getAttribute('iLight'), shape.getAttribute('iBolt')];
  return list.map((_, i) => {
    if (!light.getW(i)) return 'dark';
    const rgb = [light.getX(i), light.getY(i), light.getZ(i)].map((v) => Math.round(v * 255));
    const name = (['good', 'slow', 'bad'] as const).find((k) => bytes(LAMP.light[k]).every((v, c) => Math.abs(v - rgb[c]) <= 1)) ?? 'bolt';
    return bolt.getX(i) ? `${name}, giving power` : name;
  });
}

describe('the light beside a port', () => {
  it('is green when linked, orange when slower than it should be, and shows a bolt when it is powering something', () => {
    expect(lights([['core', 'lan-1'], ['office-switch', 'lan-5'], ['core', 'lan-9']])).toEqual(['good', 'slow', 'good, giving power']);
  });
  it('is red only when something should be working there and is not', () => {
    // The till has gone quiet and is on watch. Nothing is plugged into port 4.
    expect(lights([['core', 'lan-3'], ['core', 'lan-4']])).toEqual(['bad', 'dark']);
    // A till nobody watches may just be switched off.
    const calm = { ...site, devices: site.devices.map((d) => (d.id === 'till-3' ? { ...d, watch: false } : d)) };
    expect(lights([['core', 'lan-3']], live, calm)).toEqual(['dark']);
  });
  it('stays dark for a port that is off on purpose, and for all of them when nobody has asked the network', () => {
    expect(lights([['core', 'lan-48']])).toEqual(['dark']);
    expect(lights([['core', 'lan-1'], ['core', null]], null)).toEqual(['dark', 'dark']);
  });
});

describe('the light on the front of a device', () => {
  it('is green when it answers, and red when it is on watch and does not', () => {
    expect(lights([['core', null], ['till-3', null]])).toEqual(['good', 'bad']);
    const calm = { ...site, devices: site.devices.map((d) => (d.id === 'till-3' ? { ...d, watch: false } : d)) };
    expect(lights([['till-3', null]], live, calm)).toEqual(['dark']);
  });
});
