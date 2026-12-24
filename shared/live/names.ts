// Names and addresses, boiled down so that different ways of writing the same thing compare equal.
import { DevicePatch, Ip, type Device, type Host } from '../schema.ts';
import { DEVICE_KINDS, unfold } from '../words.ts';
import { once } from './remember.ts';

const DOTTED = /^\d{1,3}(\.\d{1,3}){3}$/;

/** One spelling for each address, so '2001:DB8::1' and '2001:db8:0::1' compare equal. '' when it is not an address. */
export function plainIp(raw: string): string {
  const s = raw.trim().toLowerCase().replace(/%.*$/, '').replace(/^::ffff:(?=\d+\.)/, '');
  if (!/^[0-9a-f:.]+$/.test(s) || !Ip.safeParse(s).success) return ''; // a quick look first, because most of what comes here is names
  if (DOTTED.test(s) || s.includes('.')) return s;
  const [head, tail] = s.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0');
  return [...left, ...zeros, ...right].map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}

/** Every address it has, each in its one spelling. */
export const plainIps = once((h: Host): ReadonlySet<string> => new Set(h.ips.map(plainIp).filter(Boolean)));
export const hasIp = (h: Host, ip: string): boolean => plainIps(h).has(ip);

/** The address worth writing down: an everyday IPv4 one if there is one. '' when nothing it has would mean anything later. */
export const mainIp = once((h: Host): string => {
  const usable = h.ips.map((x) => x.trim().replace(/%.*$/, '')).filter((x) => x !== '' && Ip.safeParse(x).success && !/^fe[89ab]/i.test(x));
  const rank = (x: string): number => (x.includes(':') ? 2 : x.startsWith('169.254.') ? 1 : 0);
  return usable.sort((a, b) => rank(a) - rank(b))[0] ?? '';
});

/** Hostnames have no spaces, so in 'till-3.sbc.local' everything after the first dot is the network it is on. */
const withoutDomain = (s: string): string => (/\s/.test(s) || DOTTED.test(s) ? s : s.split('.')[0]);

/** Longer names than this are only compared as far as here. */
const LONGEST = 120;
/** 'TILL-3.sbc.local' and 'Till 3' both become 'till3'. '' when it is really an address or nothing at all. */
export function plainName(raw: string): string {
  const s = raw.trim().slice(0, LONGEST).toLowerCase();
  if (!s || plainIp(s)) return '';
  return unfold(withoutDomain(s)).replace(/[^\p{L}\p{N}]+/gu, '');
}

/** What gear calls itself before anyone has named it. Two of these being equal means nothing. */
const FACTORY_NAMES = new Set((
  'accesspoint android camera computer debian default desktop device esp espressif firewall gateway guest home host ipad ipcam ipcamera iphone '
  + 'laptop linux localhost localhostlocaldomain macbook mikrotik modem nas networkcamera none null nvr openwrt phone printer raspberrypi '
  + 'recorder router server speaker switch tablet ubnt ubuntu unifi unknown user wireless workgroup'
).split(' '));

/** Whether two things sharing this (plain) name are likely to be the same thing. */
const isDistinctive = (plain: string): boolean => plain.length >= 3 && /\p{L}/u.test(plain) && !FACTORY_NAMES.has(plain);

export const deviceNames = once((d: Device): ReadonlySet<string> => new Set([d.hostname, d.name].map(plainName).filter(isDistinctive)));
export const hostNames = once((h: Host): ReadonlySet<string> => new Set([h.name, ...h.names.map((n) => n.name)].map(plainName).filter(isDistinctive)));
export const shareName = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => [...a].some((x) => b.has(x));

const LOOKS_LIKE_HOSTNAME = /^[a-z0-9][a-z0-9._-]*$/i;

/** The name it goes by on the network, without the domain. '' when it has none. */
export const hostnameOf = once((h: Host): string => {
  const all = [h.name, ...h.names.map((n) => n.name)].map((x) => x.trim()).filter((x) => plainName(x) !== '');
  return withoutDomain(all.find((x) => LOOKS_LIKE_HOSTNAME.test(x)) ?? all[0] ?? '').slice(0, 160).trim();
});

const bare = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** 'Sample Sound Co TuneBox 2', saying the maker only once. '' without a model. */
export const modelWords = (maker: string, model: string): string => (model ? [bare(model).startsWith(bare(maker)) ? '' : maker, model].filter(Boolean).join(' ') : '');

/** What to call something on the network when talking to a person. Never blank. */
export const hostTitle = once((h: Host): string => {
  const own = plainName(h.name) ? withoutDomain(h.name.trim()) : '';
  const model = modelWords(h.maker.trim(), h.model.trim());
  const ip = mainIp(h);
  return (own || model || `${DEVICE_KINDS[h.kind].one} ${ip ? `at ${ip}` : h.mac || h.key}`).slice(0, 120).trim();
});

/** The last word, when it could be an address of either sort. */
const ENDS_IN_ADDRESS = / (at )?([0-9a-f.:]+)$/i;
const WHOLE_MAC = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;
/** Whether it goes by what it is and where it was found, as in 'Camera at 10.20.0.41', because nobody knew a name for it. Farend makes those up. */
export function isNameless(name: string): boolean {
  const [, at, last] = ENDS_IN_ADDRESS.exec(name) ?? [];
  return last !== undefined && (WHOLE_MAC.test(last) || (at !== undefined && plainIp(last) !== ''));
}

/** A web page to log in to it, if what it gave us is one we can store. */
export const linkOf = (h: Host): string => (DevicePatch.shape.link.safeParse(h.link).success ? h.link : '');
