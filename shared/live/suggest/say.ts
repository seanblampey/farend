// Small pieces of wording the findings share.
import { describeEnd } from '../../lookup.ts';
import { portEnd } from '../../make.ts';
import type { Device, DeviceKind, Site } from '../../schema.ts';
import { DEVICE_KINDS } from '../../words.ts';
import type { Socket } from '../paths.ts';

/** 'Core switch port 17' */
export const portWords = (site: Site, s: Socket): string => describeEnd(site, portEnd(s.deviceId, s.portId));

/** Sentences without blanks or repeats. */
export const reasons = (...list: (string | false | null | undefined)[]): string[] => [...new Set(list.filter((x): x is string => !!x))];
export const sentences = (...list: (string | false | null | undefined)[]): string => reasons(...list).join(' ');

/** Till 2 comes before Till 10. */
export const byName = (a: Device, b: Device): number => a.name.localeCompare(b.name, 'en-AU', { numeric: true }) || (a.id < b.id ? -1 : 1);

/** 'a sensor', 'an internet box', 'a TV or streamer', 'storage' */
export function aKind(kind: DeviceKind): string {
  const { one, many } = DEVICE_KINDS[kind];
  const word = /[A-Z]/.test(one.split(' ')[0].slice(1)) ? one : one[0].toLowerCase() + one.slice(1);
  if (one === many) return word;
  return `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;
}
