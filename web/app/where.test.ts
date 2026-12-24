import { describe, expect, it } from 'vitest';
import type { Target } from '../../shared/live.ts';
import { passOn, printLink, siteLink, targetToText, textToTarget } from './where.ts';

const core: Target = { type: 'device', id: 'core' };

describe('addresses inside a site', () => {
  it('name the section, what is chosen there and where to land', () => {
    expect(siteLink('pub')).toBe('/sites/pub');
    expect(siteLink('pub', 'rack', { type: 'site' })).toBe('/sites/pub');
    expect(siteLink('pub', 'map', core)).toBe('/sites/pub/map?at=device.core');
    expect(siteLink('pub', 'network', null, 'found')).toBe('/sites/pub/network?see=found');
    expect(siteLink('pub', 'network', { type: 'host', key: '00-00-5e-00-53-01' }, 'found')).toBe('/sites/pub/network?at=host.00-00-5e-00-53-01&see=found');
  });
  it('lead to something to print, set up for one rack or device', () => {
    expect(printLink('pub', 'sign')).toBe('/sites/pub/share');
    expect(printLink('pub', 'sign', { type: 'rack', id: 'main' })).toBe('/sites/pub/share?at=rack.main');
    expect(printLink('pub', 'ports', core)).toBe('/sites/pub/share?print=ports&at=device.core');
  });
  it('can be read back', () => {
    const all: Target[] = [core, { type: 'rack', id: 'main' }, { type: 'cable', id: 'c1' }, { type: 'port', deviceId: 'core', portId: 'lan-17' }, { type: 'host', key: '10-20-0-9' }];
    for (const t of all) expect(textToTarget(targetToText(t))).toEqual(t);
    for (const bad of [null, '', 'device', 'port.core', 'nonsense.core']) expect(textToTarget(bad)).toBeNull();
  });
});

describe('a link to hand to somebody else', () => {
  const to = (here: string, visiting = false) => passOn(here, { siteId: 'pub', section: 'map', at: core }, visiting);
  it('is a whole address that opens the same thing on the same page', () => {
    expect(to('http://farend.local:4870/sites/pub/map?at=rack.main#top')).toBe('http://farend.local:4870/sites/pub/map?at=device.core');
    expect(to('http://farend.local:4870/demo/sites/pub')).toBe('http://farend.local:4870/demo/sites/pub/map?at=device.core');
  });
  it('stays on the page of the code for a visitor, who has no other', () => {
    expect(to('http://farend.local:4870/s/abc-123_x?at=rack.main', true)).toBe('http://farend.local:4870/s/abc-123_x?at=device.core');
  });
});
