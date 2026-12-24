// What colour a port light is, and how to say it. The 3D rack, the drawings, the lists and the side panel all ask here.
import { deviceLive, portLive } from './live.ts';
import { isPanel, lookup } from './lookup.ts';
import type { Site, SiteLive } from './schema.ts';
import { isNetworkRun, networkMap, wholeRun, type Run } from './trace.ts';
import { DEVICE_KINDS, speedText, wattsText } from './words.ts';

export type Light = 'good' | 'slow' | 'bad' | 'off';

/** Whether a run of cable with no link is worth a red light: it is when whatever it feeds is on watch. Anything else may just be switched off, and a console lead never has a link. */
function isMissed(site: Site, run: Run): boolean {
  if (!isNetworkRun(site, run)) return false;
  const l = lookup(site);
  const ids = new Set(run.steps.flatMap((s) => (s.type === 'port' ? [s.deviceId] : [])));
  const ends = [...ids].flatMap((id) => l.device.get(id) ?? []).filter((d) => !isPanel(d));
  if (run.end.type === 'internet') return ends.some((d) => d.watch);
  if (ends.length < 2) return false;
  const last = ends.filter((d) => !DEVICE_KINDS[d.kind].forwards);
  if (last.length) return last.some((d) => d.watch);
  // Both pass the network on, so the one further from the internet is the one being fed.
  const [a, b] = ends.map((d) => networkMap(site).depth.get(d.id));
  const fed = a === undefined || b === undefined || a === b ? ends : [ends[a > b ? 0 : 1]];
  return fed.some((d) => d.watch);
}

/** Green: linked at full speed. Orange: slower than it should be. Red: should be working and is not. Dark: nothing there, or nobody has told us. */
export function portLight(site: Site, live: SiteLive | null, deviceId: string, portId: string): { light: Light; words: string } {
  const l = lookup(site);
  const run = wholeRun(site, { deviceId, portId });
  if (l.device.get(deviceId)?.ports[portId]?.off) return { light: 'off', words: 'Turned off on purpose' };
  const now = live ? portLive(site, live, deviceId, portId) : null;
  if (!now || now.state === 'unknown') return { light: 'off', words: run.cables.length ? 'Cable recorded, link not known' : 'Nothing recorded here' };
  if (now.state === 'off') return { light: 'off', words: 'Turned off on the switch' };
  if (now.state === 'up') {
    const speed = speedText(now.port?.speed ?? null);
    const power = now.powering ? `, giving ${wattsText(now.port?.watts ?? null) || 'power'}` : '';
    return now.slow ? { light: 'slow', words: `Linked at ${speed}, slower than it should be${power}` } : { light: 'good', words: `Linked${speed && ` at ${speed}`}${power}` };
  }
  if (isMissed(site, run)) return { light: 'bad', words: 'No link, and there should be one' };
  return { light: 'off', words: run.cables.length ? 'Cable recorded, no link right now' : 'Nothing plugged in' };
}

/** What to say of a device that no scan has seen. Before the first scan nobody has looked, and 'not seen' would sound as if it were down. */
export const unseen = (live: SiteLive | null): string => (live && (live.lastScan || live.hosts.length) ? 'Not seen on the network' : 'Not scanned yet');

/** The same for a whole device. Red only when it is on watch and has stopped answering: other things get switched off all the time. */
export function deviceLight(site: Site, live: SiteLive | null, deviceId: string): { light: Light; words: string } {
  const state = live ? deviceLive(site, live, deviceId).state : 'unknown';
  if (state === 'up') return { light: 'good', words: 'On the network' };
  if (state === 'quiet') return { light: lookup(site).device.get(deviceId)?.watch ? 'bad' : 'off', words: 'Gone quiet' };
  return { light: 'off', words: unseen(live) };
}
