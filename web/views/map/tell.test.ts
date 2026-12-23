import { describe, expect, it } from 'vitest';
import { demoLive } from '../../../shared/demo/live.ts';
import { demoSite } from '../../../shared/demo/site.ts';
import { spareOn, spareWords } from '../../../shared/live.ts';
import type { Device } from '../../../shared/schema.ts';
import { wiringOf, type Thing } from './plan/wiring.ts';
import { freeWords, lightOf, pluggedInto, sayThing } from './tell.ts';

const site = demoSite();
const live = demoLive('2026-12-23T09:00:00.000Z');
const w = wiringOf(site);
const thing = (id: string): Thing => w.things.get(id) as Thing;

describe('saying how things are', () => {
  it('names the port a thing uses', () => expect(pluggedInto(w, thing('till-2'))).toEqual(['Core switch port 2']));
  it('puts the way to the internet first when there are two leads', () => expect(pluggedInto(w, thing('server'))).toEqual(['Core switch port 41', 'Core switch port 42']));
  it('counts free ports the way the side panel does', () => {
    for (const id of ['core', 'office-switch', 'pack-switch', 'firewall']) expect(spareWords(spareOn(site, live, thing(id).device as Device)), id).toContain(freeWords(site, live, thing(id)));
  });
  it('says so when every port is taken', () => expect(freeWords(site, live, thing('lte'))).toBe('No free ports'));
  it('leaves ports out for something with one of them', () => expect(freeWords(site, live, thing('till-1'))).toBe(''));
  it('reads out a row in one breath', () => expect(sayThing(site, live, w, thing('till-1'))).toMatch(/plugged into Core switch port 1, /));
  it('keeps the capitals that belong to a word', () => {
    expect(sayThing(site, live, w, thing('ap-taproom'))).toMatch(/^Wi-Fi access point, /);
    expect(sayThing(site, live, w, thing('menu-screen'))).toMatch(/^TV or streamer, /);
    expect(sayThing(site, live, w, thing('core'))).toMatch(/^switch, plugged into Firewall port LAN 1, 25 free ports, linked /);
  });
  it('has a light and words for everything', () => {
    for (const t of w.things.values()) {
      const { light, words } = lightOf(site, live, w, t);
      expect(['good', 'slow', 'bad', 'off']).toContain(light);
      expect(words, t.name).not.toBe('');
    }
  });
});
