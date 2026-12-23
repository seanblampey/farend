// What to say about one jack while choosing where a cable goes: what is in it, what it leads to, or why it can't be used.
import { portLive, switchFor } from '../../../../shared/live.ts';
import { isPanel, otherEnd, portInfo, type Side } from '../../../../shared/lookup.ts';
import type { Device, Site, SiteLive } from '../../../../shared/schema.ts';
import { farEnd } from '../../../../shared/trace.ts';
import { POE_WORDS, count, jacketName } from '../../../../shared/words.ts';
import { endWords } from '../../lists/ends.ts';
import type { Jack } from './ends.ts';

/** How it stands, more about that for the line under the picture, and the same in brief for the list. */
export type About = { is: string; full: string; brief: string };
const say = (is: string, full: string, brief = full): About => ({ is, full, brief });

export const hasPoe = (site: Site, d: Device, j: Jack): boolean => (portInfo(site, d.id, j.id)?.group.poe ?? 'none') !== 'none';

/** What a switch can see on a jack that nobody has written down. */
function seenOn(site: Site, live: SiteLive, d: Device, j: Jack): About | null {
  const now = portLive(site, live, d.id, j.id);
  if (now.state !== 'up') return null;
  const is = 'In use, but not in the record';
  if (!switchFor(site, live, d.id)) return say(is, 'Something is plugged in right now');
  const name = now.port?.neighbour?.name || (now.seen.length === 1 ? now.seen[0].name || now.seen[0].maker : '');
  const words = name ? `${name} is on it` : now.seen.length > 1 ? `${count(now.seen.length, 'thing')} are on it` : 'Something is on it';
  return say(is, `${words}, going by the switch`, words);
}

type More = {
  /** Say PoE in the list. It helps only where some ports have it and some don't. */
  sayPoe?: boolean;
  /** Another socket has the use of its port. */
  shared?: boolean;
};
export function aboutJack(site: Site, live: SiteLive, d: Device, side: Side, j: Jack, more: More = {}): About {
  const { is, full, brief } = whatIsOn(site, live, d, side, j, more);
  if (j.name === j.printed) return { is, full, brief };
  // Someone has labelled it, so the number on the device itself is needed to find it.
  return say(is, [`Port ${j.printed}`, full].filter(Boolean).join('. '), [`Port ${j.printed}`, brief].filter(Boolean).join(', '));
}

function whatIsOn(site: Site, live: SiteLive, d: Device, side: Side, j: Jack, { sayPoe = false, shared = false }: More): About {
  if (j.other) return say('Can’t be used', 'The other end of this cable is already in it');
  if (j.cable) {
    const to = endWords(site, otherEnd(j.cable, { deviceId: d.id, portId: j.id, side }));
    const colour = jacketName(j.cable.color);
    return say('Taken', `${colour} lead${j.cable.label && ` ${j.cable.label}`}, going to ${to}`, `${j.cable.label || colour}, to ${to}`);
  }
  if (j.misfit) return say('Can’t be used', j.misfit.replace(/\.$/, ''));
  if (j.own) return say('Where it was', '', 'Where it was');
  if (isPanel(d)) {
    // What is on the other side of the same jack is usually the reason to choose it.
    const beyond = farEnd(site, { deviceId: d.id, portId: j.id, side: side === 'front' ? 'back' : 'front' });
    return say('Free', beyond.title && `${side === 'front' ? 'Leads to' : 'Patched to'} ${[beyond.title, beyond.detail.split(',')[0]].filter(Boolean).join(' ')}`);
  }
  const seen = seenOn(site, live, d, j);
  if (seen) return seen;
  const note = d.ports[j.id]?.note.split('\n')[0].trim() ?? '';
  if (j.off || portLive(site, live, d.id, j.id).state === 'off') return say(`Turned off on ${j.off ? 'purpose' : 'the switch'}`, note || 'A cable here does nothing until it is turned on', note || (j.off ? 'On purpose' : 'On the switch'));
  if (shared) return say('Shares a port that is in use', 'Only one of the two sockets works at a time', 'Only one of the two works');
  const poe = hasPoe(site, d, j) ? POE_WORDS[portInfo(site, d.id, j.id)?.group.poe ?? 'none'] : '';
  return say('Free', note || poe, note || (sayPoe ? poe.split(',')[0] : ''));
}
