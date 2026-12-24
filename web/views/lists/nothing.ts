// What to say when a list has nothing left in it. With one filter on, that is often good news.
import { count } from '../../../shared/words.ts';
import type { CableFilter } from './cables.ts';
import type { DeviceFilter } from './devices.ts';

/** `loosen` offers to take just the filters off, because what was typed does match something. */
export type Nothing = { title: string; text: string; loosen: boolean };

/** `matches` is how many fit what was typed before any filter had its say. */
function nothing(one: string, q: string, on: number, matches: number, hint: string, alone: Said | null): Nothing {
  if (q && on && matches) return { title: `No ${one} matches “${q}” with ${on === 1 ? 'this filter' : 'these filters'} on`, text: `${count(matches, one)} ${matches === 1 ? 'does' : 'do'} without ${on === 1 ? 'it' : 'them'}.`, loosen: true };
  if (q) return { title: `No ${one} matches “${q}”`, text: hint, loosen: false };
  if (on === 1) return { ...(alone ?? { title: 'None left', text: 'Take the filter off to see the rest.' }), loosen: false };
  return { title: `No ${one} is all of those things`, text: 'Try taking one of the filters off.', loosen: false };
}

const howMany = (...on: unknown[]): number => on.filter(Boolean).length;

/** `strangers` is true when something on the network fits, but nobody has written it down. */
type Said = Omit<Nothing, 'loosen'>;
const FLAGS = 'When someone flags one, it will be listed here with what they said about it.';
const DEVICES: Record<Exclude<DeviceFilter['todo'], null>, Said> = {
  any: { title: 'Nothing to do', text: 'Every device has been confirmed, and nothing on watch has gone quiet.' },
  flagged: { title: 'No device is flagged', text: FLAGS },
  quiet: { title: 'Nothing has gone quiet', text: 'Everything on watch was answering at the last scan.' },
  finding: { title: 'Nothing here is worth a look', text: 'The network agrees with what is written down about every device.' },
  confirm: { title: 'Every device has been confirmed', text: 'If one goes in without anybody making sure of it, it will be listed here.' },
};
const CABLES: Record<Exclude<CableFilter['todo'], null>, Said> = {
  any: { title: 'Nothing to do', text: 'Every cable has a label, goes somewhere and has been confirmed.' },
  flagged: { title: 'No cable is flagged', text: FLAGS },
  dead: { title: 'No cable is missing its link', text: 'Everything on watch that is plugged into a switch has a link.' },
  slow: { title: 'No cable is slower than it should be', text: 'Every one that a switch has told us about goes as fast as both ends can.' },
  stops: { title: 'No cable stops at a panel', text: 'Everything that goes into a patch panel has been followed to its far end.' },
  confirm: { title: 'Every cable has been confirmed', text: 'If one goes in without anybody making sure of it, it will be listed here.' },
  bare: { title: 'Every cable has a label', text: 'If one goes in without a label, it will be listed here.' },
};

export const noDevices = (f: DeviceFilter, matches: number, strangers: boolean): Nothing => nothing(
  'device', f.q.trim(), howMany(f.kind, f.room, f.todo), matches,
  strangers ? 'It isn’t in the record, but something on the network fits.' : 'Try part of a name, a room, an address, or the last few characters of a MAC.',
  f.todo && DEVICES[f.todo],
);

export const noCables = (f: CableFilter, matches: number): Nothing => nothing(
  'cable', f.q.trim(), howMany(f.colour, f.kind, f.todo), matches,
  'Try what is printed on the label, or the name of the device on either end.',
  f.todo && CABLES[f.todo],
);
