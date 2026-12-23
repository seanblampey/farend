import { describe, expect, it } from 'vitest';
import { demoLive } from './demo/live.ts';
import { demoSite } from './demo/site.ts';
import { emptyLive } from './make.ts';
import { siteCard } from './site-card.ts';

describe('the card of a site', () => {
  const site = demoSite();
  it('counts what is in it, and what of', () => {
    const c = siteCard(site, emptyLive(site.id));
    expect([c.racks, c.devices, c.cables]).toEqual([2, site.devices.length, site.cables.length]);
    expect(c.uses['gen-camera']).toBe(site.devices.filter((d) => d.templateId === 'gen-camera').length);
    expect(Object.values(c.uses).reduce((a, b) => a + b, 0)).toBe(site.devices.length);
  });
  it('is worked out again when the network changes, and not before', () => {
    const live = demoLive('2026-12-23T01:00:00.000Z');
    const c = siteCard(site, live);
    expect(siteCard(site, live)).toBe(c);
    expect(c.quiet).toBe(1);
    expect(siteCard(site, emptyLive(site.id)).quiet).toBe(0);
  });
});
