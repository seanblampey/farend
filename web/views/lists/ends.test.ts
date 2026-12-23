import { expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { lookup } from '../../../shared/lookup.ts';
import { placeEnd, portEnd } from '../../../shared/make.ts';
import { endWords, splitPort } from './ends.ts';

const site = demoSite();

it('says the port only where there is more than one', () => {
  expect(endWords(site, portEnd('core', 'lan-17'))).toBe('Core switch port 17');
  expect(endWords(site, portEnd('till-1', 'lan-1'))).toBe('Till 1');
  expect(endWords(site, placeEnd('Wall jack behind the bar'))).toBe('Wall jack behind the bar');
});

it('calls the place a plug goes into an outlet', () => {
  const plugs = site.cables.filter((c) => c.kind === 'power').map((c) => [endWords(site, c.a), endWords(site, c.b)].join(' to '));
  expect(plugs).toContain('Battery backup outlet 1 to Power strip');
});

it('can tell the port from the name', () => {
  expect(splitPort('Core switch port SFP+ 1')).toEqual({ name: 'Core switch', port: 'port SFP+ 1' });
  expect(splitPort('Battery backup outlet 1')).toEqual({ name: 'Battery backup', port: 'outlet 1' });
  expect(splitPort('Till 1')).toBeNull();
  expect(splitPort('port 17')).toBeNull();
  for (const c of site.cables) for (const e of [c.a, c.b]) { const words = endWords(site, e); const s = splitPort(words); if (s) expect(`${s.name} ${s.port}`).toBe(words); }
  expect(lookup(site).cable.size).toBeGreaterThan(50);
});
