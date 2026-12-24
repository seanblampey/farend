// What cards are called away from the card itself.
import { hostTitle, type Target } from '../../../shared/live.ts';
import { describeEnd, lookup, portName } from '../../../shared/lookup.ts';
import type { Site, SiteLive } from '../../../shared/schema.ts';
import { capital } from '../../../shared/words.ts';

/** What to call something in a few words, e.g. for 'Back to Core switch'. */
export function targetName(site: Site, live: SiteLive, t: Target): string {
  const l = lookup(site);
  if (t.type === 'device') return l.device.get(t.id)?.name ?? 'the device';
  if (t.type === 'port') return `${l.device.get(t.deviceId)?.name ?? 'the device'} port ${portName(site, t.deviceId, t.portId)}`;
  if (t.type === 'cable') { const c = l.cable.get(t.id); return c?.label ? `cable ${c.label}` : 'the cable'; }
  if (t.type === 'rack') return l.rack.get(t.id)?.name ?? 'the rack';
  if (t.type === 'host') { const h = live.hosts.find((x) => x.key === t.key); return h ? hostTitle(h) : 'what was found'; }
  return 'the site';
}

/** The same for the browser's tab and its list of places to go back to, where many of them stand under each other. */
export function cardName(site: Site, live: SiteLive, t: Target): string {
  const c = t.type === 'cable' ? lookup(site).cable.get(t.id) : null;
  return c && !c.label ? `${describeEnd(site, c.a)} to ${describeEnd(site, c.b)}` : capital(targetName(site, live, t));
}
