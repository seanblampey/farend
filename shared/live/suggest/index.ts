// Everything worth a person's attention, most important first.
import { lossWithout, offWithout } from '../../power.ts';
import type { Site, SiteLive } from '../../schema.ts';
import { remember } from '../remember.ts';
import type { Suggestion } from '../types.ts';
import { cableFindings } from './cables.ts';
import { detailFindings } from './details.ts';
import { factsFor, promise, type Facts } from './facts.ts';
import { knownNowFindings } from './known-now.ts';
import { loopFindings } from './loops.ts';
import { newDeviceFindings } from './new-devices.ts';
import { quietFindings } from './quiet.ts';
import { countBehind } from './rely.ts';
import { inWords } from './say.ts';
import { slowFindings } from './slow.ts';

const TONES: Suggestion['tone'][] = ['fault', 'look', 'tidy'];
const SURENESS: Suggestion['confidence'][] = ['certain', 'likely', 'guess'];
const KINDS: Suggestion['kind'][] = ['quiet', 'loop', 'different-far-end', 'moved', 'slow-link', 'new-device', 'new-cable', 'new-address', 'details'];

/** Details go last, because a device can't become a different model if a new cable needs a port that model doesn't have. */
const FINDERS: ((f: Facts) => Suggestion[])[] = [quietFindings, cableFindings, slowFindings, loopFindings, newDeviceFindings, knownNowFindings, detailFindings];

/** Most important first. */
function inOrder(site: Site, all: Suggestion[]): Suggestion[] {
  const goesWith = (id: string): number => {
    if (!offWithout(site, id).length) return countBehind(site, id);
    const { off, cut } = lossWithout(site, { deviceId: id });
    return off.length + cut.length;
  };
  const behind = (s: Suggestion): number => (s.kind === 'quiet' && s.about.type === 'device' ? goesWith(s.about.id) : 0);
  const rank = (s: Suggestion): number => ((TONES.indexOf(s.tone) * 10 + SURENESS.indexOf(s.confidence)) * 10 + KINDS.indexOf(s.kind)) * 1e6 - behind(s);
  return all.map((s) => ({ s, at: rank(s) }))
    .sort((a, b) => a.at - b.at || inWords(a.s.title, b.s.title) || (a.s.id < b.s.id ? -1 : 1))
    .map((x) => x.s);
}

const findings = remember((site: Site, live: SiteLive): Suggestion[] => {
  const f = factsFor(site, live);
  const all = FINDERS.flatMap((find) => {
    const found = find(f);
    promise(f, found);
    return found;
  });
  return inOrder(site, all.filter((s) => !f.isTurnedDown(s.id)));
});

/** Everything worth a person's attention, most important first. Leaves out dismissed ones and hidden hosts. */
export const suggestions = (site: Site, live: SiteLive): Suggestion[] => [...findings(site, live)];

/** What people have said no to and is still true, for changing their mind. A no can bring up something else, which can be turned down too, so this keeps looking until nothing more turns up. */
export function turnedDown(site: Site, live: SiteLive): Suggestion[] {
  const no = new Set(live.dismissed);
  const found = new Map<string, Suggestion>();
  for (let before = -1; found.size > before && found.size < no.size;) {
    before = found.size;
    for (const s of suggestions(site, { ...live, dismissed: [...found.keys()] })) if (no.has(s.id)) found.set(s.id, s);
  }
  return inOrder(site, [...found.values()]);
}
