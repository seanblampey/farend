import { describe, expect, it } from 'vitest';
import type { Target } from '../../shared/live.ts';
import { inAddress, passOn, printLink, siteLink, targetToText, textToTarget } from './where.ts';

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

describe('what the address does when something else is chosen', () => {
  const server: Target = { type: 'device', id: 'server' };
  it('takes a step from one card to the next, so going back returns to the one before', () => {
    expect(inAddress({ said: core, was: core, now: server, steps: true })).toEqual([{ to: server, replace: false, state: { from: 'device.core' } }]);
  });
  it('is only put right when a card opens or closes, so going back leaves the page', () => {
    expect(inAddress({ said: null, was: null, now: core, steps: true })).toEqual([{ to: core, replace: true, state: { from: '' } }]);
    expect(inAddress({ said: core, was: core, now: null, steps: true })).toEqual([{ to: null, replace: true, state: { from: '' } }]);
  });
  it('keeps what is known about the place before, for as long as the place stays the same', () => {
    expect(inAddress({ said: core, was: core, now: server, steps: false, from: 'rack.main' })).toEqual([{ to: server, replace: true, state: { from: 'rack.main' } }]);
  });
  it('takes no steps on a phone, where every card has a place already, nor while somebody moves along a list', () => {
    expect(inAddress({ said: core, was: core, now: server, steps: false })).toEqual([{ to: server, replace: true, state: { from: '' } }]);
  });
  it('stays as it is when it was the address that chose it', () => {
    expect(inAddress({ said: server, was: core, now: server, steps: true })).toEqual([]);
    expect(inAddress({ said: null, was: core, now: null, steps: true })).toEqual([]);
  });
  it('names the card that is left first, where the address didn’t, as on a list opened for what there is to do', () => {
    expect(inAddress({ said: null, was: core, now: server, steps: true })).toEqual([{ to: core, replace: true, state: { from: '' } }, { to: server, replace: false, state: { from: 'device.core' } }]);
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
