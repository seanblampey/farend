import { describe, expect, it } from 'vitest';
import { demoLive } from '../../demo/live.ts';
import { demoSite } from '../../demo/site.ts';
import { portsOf, templateOf } from '../../lookup.ts';
import { dependsOn, followFrom } from '../../trace.ts';
import { muddle } from '../muddle.ts';
import { AT } from '../test-kit.ts';
import { followAll, isPast, recordedFarEnd } from '../paths.ts';
import { countBehind, reliesOn } from './rely.ts';

const [brewery, network] = [demoSite(), demoLive(AT)];
/** Each with a few dozen things wrong with it: circles, leads to nowhere, second ways out. */
const RECORDS = Array.from({ length: 60 }, (_, seed) => muddle(brewery, network, 7_000 + seed, 40).site);

describe('the quick ways of asking about every device at once', () => {
  it('agree with taking out one device after another about what relies on what', () => {
    let relying = 0;
    for (const site of RECORDS) for (const { id: what, kind } of site.devices) {
      const lost = new Set(dependsOn(site, what));
      relying += lost.size;
      expect(countBehind(site, what)).toBe(lost.size);
      if (kind !== 'patch-panel') expect(site.devices.filter((d) => reliesOn(site, d.id, what)).map((d) => d.id)).toEqual(site.devices.filter((d) => lost.has(d.id)).map((d) => d.id));
    }
    expect(relying).toBeGreaterThan(1000);
  });
  it('agree with following the cables from every socket', () => {
    let joined = 0;
    for (const site of RECORDS) {
      followAll(site);
      for (const d of site.devices) for (const portId of portsOf(templateOf(site, d)).keys()) {
        const from = { deviceId: d.id, portId };
        const { end } = followFrom(site, from);
        const far = end.type === 'port' ? { deviceId: end.deviceId, portId: end.portId } : null;
        expect(recordedFarEnd(site, from)).toEqual(far);
        if (!far || far.deviceId === d.id) continue;
        joined++;
        expect(isPast(site, from, far.deviceId)).toBe(true);
      }
    }
    expect(joined).toBeGreaterThan(1000);
  });
});
