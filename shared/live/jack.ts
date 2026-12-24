// What to say about a jack with no cable in the record. The switch may well know something nobody has written down.
import { lookup } from '../lookup.ts';
import type { Host, Site, SiteLive } from '../schema.ts';
import { aKind, listOf } from '../words.ts';
import { matchHosts } from './match.ts';
import { hostTitle } from './names.ts';
import type { Socket } from './paths.ts';
import { portLive } from './state.ts';
import { portWords } from './suggest/say.ts';
import type { Target } from './types.ts';

export type BareJack = {
  state: 'seen' | 'off' | 'free';
  /** 'Office printer', '3 things', 'Something is plugged in', 'Turned off' or 'Free'. */
  title: string;
  /** One sentence more when something is there, or ''. */
  detail: string;
  /** Whatever is on it, as far as anybody can tell. */
  on: Target[];
};

/** What people call something on the network: its name in the record when it has one. */
export function hostName(site: Site, live: SiteLive, h: Host): string {
  const id = matchHosts(site, live).device.get(h.key);
  return (id && lookup(site).device.get(id)?.name) || hostTitle(h);
}

export function bareJack(site: Site, live: SiteLive, at: Socket): BareJack {
  const now = portLive(site, live, at.deviceId, at.portId);
  if (now.state === 'off') return { state: 'off', title: 'Turned off', detail: '', on: [] };
  if (now.state !== 'up') return { state: 'free', title: 'Free', detail: '', on: [] };
  if (now.from && now.from.deviceId !== at.deviceId) return { state: 'seen', title: portWords(site, now.from), detail: 'Going by the switch it’s plugged in there, but no cable is recorded.', on: [{ type: 'port', ...now.from }] };

  const d = lookup(site).device.get(at.deviceId);
  const who = `The ${aKind(d?.kind ?? 'switch').replace(/^an? /, '')}`;
  const direct = now.link && now.link.confidence !== 'guess' ? live.hosts.find((h) => h.key === now.link?.hostKey) : undefined;
  const things = direct ? [direct] : now.seen;
  const { device } = matchHosts(site, live);
  const on = things.map((h): Target => { const id = device.get(h.key); return id ? { type: 'device', id } : { type: 'host', key: h.key }; });
  const names = things.map((h) => hostName(site, live, h));
  if (!names.length) return { state: 'seen', title: 'Something is plugged in', detail: `${who} can see a link, but no cable is recorded.`, on };
  if (names.length === 1) return { state: 'seen', title: names[0], detail: `${who} can see it here, but no cable is recorded.`, on };
  return { state: 'seen', title: `${names.length} things`, detail: `${who} can see ${listOf(names, 3)} here, but no cable is recorded.`, on };
}
