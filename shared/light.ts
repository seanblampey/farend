// What colour a port light is, and how to say it. The 3D rack, the drawings, the lists and the side panel all ask here.
import { portLive } from './live.ts';
import { lookup } from './lookup.ts';
import type { Site, SiteLive } from './schema.ts';
import { wholeRun } from './trace.ts';
import { speedText, wattsText } from './words.ts';

export type Light = 'good' | 'slow' | 'bad' | 'off';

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
  const ends = new Set(run.steps.flatMap((s) => (s.type === 'port' && s.deviceId !== deviceId ? [s.deviceId] : [])));
  const expected = [...ends].some((id) => l.device.get(id)?.watch);
  if (expected) return { light: 'bad', words: 'No link, and there should be one' };
  return { light: 'off', words: run.cables.length ? 'Cable recorded, no link right now' : 'Nothing plugged in' };
}
