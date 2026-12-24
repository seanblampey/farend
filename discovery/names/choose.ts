// A device can go by five names at once. This picks the one a person would recognise.
import type { Host, NameSource } from '../../shared/schema.ts';

type Named = Host['names'][number];

/** How likely each source is to hold a name that a person chose. */
const TRUST: Record<NameSource, number> = {
  unifi: 90, ubnt: 80, mndp: 80, lldp: 78, snmp: 76, mdns: 72, upnp: 66, wsd: 64, netbios: 62, dns: 58, web: 20, cert: 16,
};

/** Not names at all: placeholders, and addresses dressed up as names. */
const NOT_NAMES = [
  /^[^\p{L}\p{N}]*[a-z0-9]?[^\p{L}\p{N}]*$/iu, // letters of any alphabet will do, but one Latin letter on its own won't
  /^\(?(localhost|unknown|none|null|undefined|default|device|host|hostname|n\/?a|test|untitled|index|home|root|admin|login|welcome|self-signed)\)?$/i,
  /^[\d\s.:_-]+$/,
  /^[a-z]{0,10}[-_.]?\d{1,3}([-_.])\d{1,3}\1\d{1,3}\1\d{1,3}($|[-_.])/i,
  /^(dhcp|host|ip|client|dyn|dynamic|static|pool|user)[-_]?\d{1,3}$/i,
];
/** What a device is called until somebody changes it. True of thousands of them, so no help in telling two apart. */
const NEVER_CHANGED = [
  /^(wfa ?device|wps ?(access point|router).*|root ?device|(upnp )?(internet ?gateway ?device|igd|media ?renderer|media ?server|basic device).*|dlna.*)$/i,
  /^((embedded )?net(work)? (dvr|nvr|video recorder|camera)|ip ?c(am|amera)?|nvt|onvif.*|ipnc|dvr|nvr|general|h\.?26[45]( dvr)?|camera|hikvision|dahua)$/i,
  /^(openwrt|ubnt|mikrotik|raspberrypi|debian|ubuntu|fedora|linux|buildroot|generic|printer|scanner|switch|wireless|setup|dsldevice|modem|speedport.ip|(my|www\.)?(router|fritz\.(nas|box))|[_-]?gateway)$/i,
];
/** Made in a factory: a few letters, then a serial number or a hardware address. */
const FROM_A_FACTORY = [
  /^[a-z0-9]{0,12}[-_ ]?(?=[0-9a-f]*\d)[0-9a-f]{6,}$/i,
  /[0-9a-f]{12,}/i,
  /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i,
  /^(rincon|uuid|esp|esp32|esp8266|espressif|android|localhost)[-_:]/i,
];
const WINDOWS_DEFAULT = /^(desktop|laptop|win|minint)-[a-z0-9]{6,11}$/i;

/** 'sbc-nas.brewery.lan' to 'sbc-nas'. Leaves anything that is not a network name alone. */
export function shortName(name: string): string {
  return /^[a-z0-9_-]+(\.[a-z0-9_-]+)*\.[a-z][a-z0-9-]+\.?$/i.test(name) ? name.split('.')[0] : name;
}

export const isFactoryName = (name: string): boolean => NEVER_CHANGED.some((r) => r.test(name.trim()));

const plain = (name: string): string => name.toLowerCase().replace(/[\s._-]+/g, '');

function score(n: Named, name: string, model: string): number {
  let s = TRUST[n.source];
  if (WINDOWS_DEFAULT.test(name)) s -= 12;
  else if (FROM_A_FACTORY.some((r) => r.test(name)) || isFactoryName(name)) s -= 60;
  if (name.length > 40) s -= 10;
  if (model && plain(name) === plain(model)) s -= 25; // it is only telling us what it is, again
  if (/[a-z]/.test(name)) s += 3;
  if (/\p{L}\s+\p{L}/u.test(name)) s += 5; // two words: somebody typed that
  return s;
}

/** The best of them, or '' when none is worth showing. */
export function bestName(names: Named[], model = ''): string {
  const usable = names.map((n) => ({ n, name: shortName(n.name.trim()) })).filter(({ name }) => !NOT_NAMES.some((r) => r.test(name))).map((u) => ({ ...u, key: plain(u.name) }));
  // The same name from several places is more likely to be the one people know.
  const from = new Map<string, Set<NameSource>>();
  for (const { n, key } of usable) from.set(key, (from.get(key) ?? new Set()).add(n.source));
  const ranked = usable.map(({ n, name, key }) => ({ name, key, points: score(n, name, model) + from.get(key)!.size * 4 })).sort((a, b) => b.points - a.points);
  if (!ranked.length) return '';
  const { name: best, key } = ranked[0];
  // Windows' older name service cuts names to 15 characters and shouts them. Use the full version if anyone gave it.
  const same = ranked.filter((r) => r.key === key || (best.length === 15 && r.key.startsWith(key))).map((r) => r.name);
  return same.sort((a, b) => b.length - a.length).find((x) => /[a-z]/.test(x)) ?? best;
}
