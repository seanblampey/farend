// What to say when a list has nothing left in it. With one filter on, that is often good news.
import { count } from '../../../shared/words.ts';
import type { CableFilter } from './cables.ts';
import type { DeviceFilter } from './devices.ts';

/** `loosen` offers to take just the filters off, because what was typed does match something. */
export type Nothing = { title: string; text: string; loosen: boolean };

/** `matches` is how many fit what was typed before any filter had its say. */
function nothing(one: string, q: string, on: number, matches: number, hint: string, alone: Omit<Nothing, 'loosen'> | null): Nothing {
  if (q && on && matches) return { title: `No ${one} matches “${q}” with ${on === 1 ? 'this filter' : 'these filters'} on`, text: `${count(matches, one)} ${matches === 1 ? 'does' : 'do'} without ${on === 1 ? 'it' : 'them'}.`, loosen: true };
  if (q) return { title: `No ${one} matches “${q}”`, text: hint, loosen: false };
  if (on === 1) return { ...(alone ?? { title: 'None left', text: 'Take the filter off to see the rest.' }), loosen: false };
  return { title: `No ${one} is all of those things`, text: 'Try taking one of the filters off.', loosen: false };
}

const howMany = (...on: unknown[]): number => on.filter(Boolean).length;

/** `strangers` is true when something on the network fits, but nobody has written it down. */
export const noDevices = (f: DeviceFilter, matches: number, strangers: boolean): Nothing => nothing(
  'device', f.q.trim(), howMany(f.kind, f.room, f.look), matches,
  strangers ? 'It isn’t in the record, but something on the network fits.' : 'Try part of a name, a room, an address, or the last few characters of a MAC.',
  f.look ? { title: 'Nothing needs a look', text: 'Every device has been checked, and nothing on watch has gone quiet.' } : null,
);

export const noCables = (f: CableFilter, matches: number): Nothing => nothing(
  'cable', f.q.trim(), howMany(f.colour, f.kind, f.flagged, f.stops, f.bare), matches,
  'Try what is printed on the label, or the name of the device on either end.',
  f.flagged ? { title: 'No cable is flagged', text: 'When someone flags one, it will be listed here with what they said about it.' }
    : f.stops ? { title: 'No cable stops at a panel', text: 'Everything that goes into a patch panel has been followed to its far end.' }
      : f.bare ? { title: 'Every cable has a label', text: 'If one goes in without a label, it will be listed here.' } : null,
);
