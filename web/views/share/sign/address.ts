// Whether the address inside a code will open for somebody standing at the rack with their own phone.
import { targetToText } from '../../../app/where.ts';

/** 'nowhere' only means something on the computer Farend runs on. 'nearby' opens for phones on the same network. */
export type Reach = 'nowhere' | 'nearby' | 'anywhere';

const hostOf = (address: string): string => (URL.canParse(address) ? new URL(address).hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '') : '');
const NEARBY_NUMBERS = /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/;
const NEARBY_NAMES = /\.(local|localdomain|lan|home|internal|intranet|private|corp|home\.arpa)$/;

export function reachOf(address: string): Reach {
  const host = hostOf(address);
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '::' || host === '0.0.0.0' || host.startsWith('127.')) return 'nowhere';
  if (isNumber(address)) return NEARBY_NUMBERS.test(host) ? 'nearby' : 'anywhere';
  return !host.includes('.') || NEARBY_NAMES.test(host) ? 'nearby' : 'anywhere';
}

/** An address made of numbers can be handed to a different computer one day. A name stays put. */
export function isNumber(address: string): boolean {
  const host = hostOf(address);
  return host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host);
}

/** The start of an address, without the part that is the code: 'http://10.20.0.5:4870'. */
export const homeOf = (address: string): string => address.replace(/\/s\/[^/]*$/, '');

/** What goes in the code on one sign. The page it opens starts at that rack. */
export const signUrl = (share: string, rackId: string | null): string => (rackId ? `${share}?at=${encodeURIComponent(targetToText({ type: 'rack', id: rackId }))}` : share);
