import { expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { describeEnd, lookup } from '../../../shared/lookup.ts';
import { splitPort } from './ends.ts';

const site = demoSite();

it('can tell the port from the name', () => {
  expect(splitPort('Core switch port SFP+ 1')).toEqual({ name: 'Core switch', port: 'port SFP+ 1' });
  expect(splitPort('Battery backup outlet 1')).toEqual({ name: 'Battery backup', port: 'outlet 1' });
  expect(splitPort('Till 1')).toBeNull();
  expect(splitPort('port 17')).toBeNull();
  for (const c of site.cables) for (const e of [c.a, c.b]) { const words = describeEnd(site, e); const s = splitPort(words); if (s) expect(`${s.name} ${s.port}`).toBe(words); }
  expect(lookup(site).cable.size).toBeGreaterThan(50);
});
