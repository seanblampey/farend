// Everything worth a person's attention, most important first.
import { dependsOn } from '../../trace.ts';
import type { Site, SiteLive } from '../../schema.ts';
import { remember } from '../remember.ts';
import type { Suggestion } from '../types.ts';
import { cableFindings } from './cables.ts';
import { detailFindings } from './details.ts';
import { factsFor, promise, type Facts } from './facts.ts';
import { loopFindings } from './loops.ts';
import { newDeviceFindings } from './new-devices.ts';
import { quietFindings } from './quiet.ts';
import { slowFindings } from './slow.ts';

const TONES: Suggestion['tone'][] = ['fault', 'look', 'tidy'];
const SURENESS: Suggestion['confidence'][] = ['certain', 'likely', 'guess'];
const KINDS: Suggestion['kind'][] = ['quiet', 'loop', 'different-far-end', 'moved', 'slow-link', 'new-device', 'new-cable', 'new-address', 'details'];
const words = new Intl.Collator('en-AU', { numeric: true }); // Till 2 comes before Till 10

/** Details go last, because a device can't become a different model if a new cable needs a port that model doesn't have. */
const FINDERS: ((f: Facts) => Suggestion[])[] = [quietFindings, cableFindings, slowFindings, loopFindings, newDeviceFindings, detailFindings];

const findings = remember((site: Site, live: SiteLive): Suggestion[] => {
  const f = factsFor(site, live);
  const all = FINDERS.flatMap((find) => {
    const found = find(f);
    promise(f, found.flatMap((s) => s.ops));
    return found;
  });
  const no = new Set(live.dismissed);
  const wanted = all.filter((s) => !no.has(s.id));
  const behind = new Map(wanted.filter((s) => s.kind === 'quiet').map((s) => [s, s.about.type === 'device' ? dependsOn(site, s.about.id).length : 0]));
  const rank = (s: Suggestion): number[] => [TONES.indexOf(s.tone), SURENESS.indexOf(s.confidence), KINDS.indexOf(s.kind), -(behind.get(s) ?? 0)];
  return wanted.map((s) => ({ s, at: rank(s) }))
    .sort((a, b) => a.at.map((x, i) => x - b.at[i]).find((x) => x !== 0) ?? (words.compare(a.s.title, b.s.title) || (a.s.id < b.s.id ? -1 : 1)))
    .map((x) => x.s);
});

/** Everything worth a person's attention, most important first. Leaves out dismissed ones and hidden hosts. */
export const suggestions = (site: Site, live: SiteLive): Suggestion[] => [...findings(site, live)];
