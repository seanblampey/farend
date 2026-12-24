// How something on the map is doing, and how to say it.
import { portLight, unseen, type Light } from '../../../shared/light.ts';
import { deviceLive, spareOn, spareWords } from '../../../shared/live.ts';
import { portsOf, templateOf } from '../../../shared/lookup.ts';
import type { Site, SiteLive } from '../../../shared/schema.ts';
import { count, DEVICE_KINDS, isPowerPort } from '../../../shared/words.ts';
import { wayOut, type Lead, type Role, type Thing, type Wiring } from './plan/wiring.ts';

export type Now = { light: Light; words: string };

/** One light for a thing: red when it is being watched and has gone quiet, or else whatever the port it is plugged into says. */
export function lightOf(site: Site, live: SiteLive, w: Wiring, t: Thing): Now {
  if (!t.device) {
    // Where the internet comes in, or a wall jack: there is only ever one lead on it.
    const lead = w.leads.get(w.leadsOf.get(t.id)?.[0] ?? '');
    const at = lead && (lead.from.thing === t.id ? lead.to : lead.from);
    return at?.portId ? portLight(site, live, at.thing, at.portId) : { light: 'off', words: '' };
  }
  const { state } = deviceLive(site, live, t.id);
  if (state === 'quiet' && t.device.watch) return { light: 'bad', words: 'Gone quiet' };
  const lead = wayOut(w, t.id);
  const port = lead && (t.up ? lead.from : lead.to);
  const link = port?.portId ? portLight(site, live, port.thing, port.portId) : null;
  if (link && link.light !== 'off') return link;
  if (state === 'up') return { light: 'good', words: 'On the network' };
  if (state === 'quiet') return { light: 'off', words: 'Gone quiet' };
  // Not every cable is on the way to the internet: it can go to a wall jack, or nobody has written down where the internet comes in.
  return link ?? { light: 'off', words: w.leadsOf.get(t.id)?.length ? unseen(live) : 'No cable recorded' };
}

/** '25 free ports', for gear that passes the network on. The side panel counts them the same way, and says more about them. */
export function freeWords(site: Site, live: SiteLive, t: Thing): string {
  if (!t.device || [...portsOf(templateOf(site, t.device)).values()].filter((p) => !isPowerPort(p.kind)).length < 2) return '';
  const { ports, slots } = spareOn(site, live, t.device);
  return ports.length ? count(ports.length, 'free port') : spareWords({ ports, slots }) || 'No free ports';
}

/** 'Core switch port 17' for each lead into a thing, the way to the internet first. */
export function pluggedInto(w: Wiring, t: Thing): string[] {
  const leads = (w.leadsOf.get(t.id) ?? []).map((x) => w.leads.get(x) as Lead).filter((k) => k.to.thing === t.id);
  return leads.sort((a, b) => Number(b.id === t.up?.lead) - Number(a.id === t.up?.lead)).map((k) => {
    const far = w.things.get(k.from.thing) as Thing;
    return far.kind === 'internet' ? `the internet, ${far.name}` : `${far.name}${k.from.port && ` port ${k.from.port}`}`;
  });
}

/** Everything the map shows about a thing, for reading aloud after its name. */
export function sayThing(site: Site, live: SiteLive, w: Wiring, t: Thing): string {
  if (t.kind === 'internet') return 'where the internet comes in';
  const into = pluggedInto(w, t);
  const kind = t.device ? DEVICE_KINDS[t.device.kind].one : '';
  const { words } = lightOf(site, live, w, t);
  return [kind.toLowerCase() === t.name.toLowerCase() ? '' : kind, into.length ? `plugged into ${into.join(' and ')}` : '', t.plate ? freeWords(site, live, t) : '', words].filter(Boolean).map(inPassing).join(', ');
}
/** The same words further along in a sentence. 'Switch' loses its capital; 'TV or streamer' and 'Wi-Fi access point' keep theirs. */
const inPassing = (s: string): string => (/^[A-Z][a-z]*(?=[ ,]|$)/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

export const ROLE_WORDS: Record<Role, string> = {
  feed: '',
  aside: 'No way to the internet recorded past here',
  spare: 'Joins another way in from the internet',
  round: 'A second way round between the same gear',
  also: 'A second cable, not the one its internet comes through',
};
/** Everything but the way out to the internet is drawn as a broken line. */
export const isDashed = (role: Role): boolean => role !== 'feed' && role !== 'aside';
