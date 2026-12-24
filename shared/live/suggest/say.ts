// Small pieces of wording the findings share.
import { describeEnd } from '../../lookup.ts';
import { portEnd } from '../../make.ts';
import type { Device, Site } from '../../schema.ts';
import type { Socket } from '../paths.ts';

/** 'Core switch port 17' */
export const portWords = (site: Site, s: Socket): string => describeEnd(site, portEnd(s.deviceId, s.portId));

/** Sentences without blanks or repeats. */
export const reasons = (...list: (string | false | null | undefined)[]): string[] => [...new Set(list.filter((x): x is string => !!x))];
export const sentences = (...list: (string | false | null | undefined)[]): string => reasons(...list).join(' ');

/** Till 2 comes before Till 10. Made once, because localeCompare() makes a new one for every two names it compares. */
export const inWords = new Intl.Collator('en-AU', { numeric: true }).compare;
export const byName = (a: Device, b: Device): number => inWords(a.name, b.name) || (a.id < b.id ? -1 : 1);

