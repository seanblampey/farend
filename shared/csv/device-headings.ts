// What each column of a list of devices holds, going by its heading, and by what is in it where a heading could mean two things.
import { readIp, readMac } from './addresses.ts';
import { put, startWith, type Columns, type DeviceFact, type Said } from './columns.ts';
import { plainHeading } from './headings.ts';
import { kindNamed, readKind } from './kinds.ts';

const OF = '(?:(?:device|equipment|asset|item|hardware|client|product|machine|unit) )?';
const ADDRESS = '(?:address|addr|addresses)';
/**
 * Checked in order. These have to match the whole heading, because the wrong address is worse than none: 'Gateway IP', 'AP MAC' and 'DNS' are not this device's own.
 * A '?' is settled by what is in the column.
 */
const HEADINGS: [RegExp, DeviceFact | '?name' | '?thing' | '?dns' | '?address' | '?type' | '?asset' | '?unit' | '?position' | '?site' | 'who'][] = [
  [new RegExp(`^(?:(?:primary|main|lan|wired|ethernet|eth|nic|wi ?fi|wlan|wireless|device|client|host|hardware|base) )*mac(?: ${ADDRESS}| id)?$`), 'mac'],
  [new RegExp(`^(?:(?:device|client) )?(?:hardware|physical|ethernet|link layer) ${ADDRESS}$|^hw ?addr$`), 'mac'],
  [new RegExp(`^(?:(?:primary|main|management|mgmt|lan|static|fixed|reserved|assigned|current|last|known|private|internal|local|device|client|host) )*ip(?:v4| ?4| v4)?(?: ${ADDRESS})?$|^ipv6(?: ${ADDRESS})?$`), 'ip'],
  [/^address$|^(management|mgmt) address$/, '?address'],
  [/^serial( (number|no|num|nr|code))?$|^s n$|^sn$|^service tag$/, 'serial'],
  [/^(asset|inventory|property) (tag|number|no|id|code|label)$|^tag$|^bar ?code$/, 'asset'], [/^asset$/, '?asset'],
  [/^(firmware|fw|software|sw|os|running)( (version|ver|rev|revision))$|^firmware$|^version$/, 'firmware'],
  [/^web ?(page|site|address|ui|interface|admin)$|^ur[li]$|^link$|^(management|admin|login) (url|page|link|interface)$/, 'link'],
  [/^host ?name$|^(dns|fqdn|net ?bios|network|computer|machine|system|domain|dhcp)( host)? ?name$|^fqdn$/, 'hostname'], [/^dns$/, '?dns'],
  [/^((device|equipment|asset|item|hardware|client|machine|node|unit|display|friendly|custom|given) )?name$/, 'name'], [/^(client|device|equipment|item|host|node|machine|computer|hardware|gear)$/, '?thing'], [/^alias$|^label$/, '?name'],
  [new RegExp(`^${OF}(kind|category|class|role)$|^type of (device|equipment)$`), 'kind'], [new RegExp(`^${OF}type$`), '?type'],
  [/^(maker|make|manufacturer|vendor|brand|oem|oui)( name)?$|^mac (vendor|manufacturer)$/, 'maker'],
  [new RegExp(`^${OF}model( (name|number|no|code))?$|^(product|part) (name|number|no|code)$|^product$|^sku$|^mak(e|er) (and )?model$`), 'model'],
  [/^rack( (name|number|no|id))?$|^(cabinet|enclosure)$/, 'rack'],
  [/^(rack )?(u|ru)( (position|number|no|slot|location))?$|^rack (unit|position|slot|location)$|^(start|starting|bottom|lowest) (u|ru|unit)$|^elevation$/, 'u'], [/^unit( (number|no))?$/, '?unit'], [/^position$/, '?position'],
  [/^room( (name|number|no))?$/, 'room'], [/^(place|(physical )?location|where|building|floor|level|area|desk|zone|spot|branch|campus)$/, 'place'], [/^site$/, '?site'],
  [/^(status|state)$/, 'status'], [/^flag/, 'flag'],
  [/^(notes?|comments?|remarks?|description|details|info(rmation)?|purpose|used for)$/, 'notes'],
  [/^(assigned( to)?|user|user ?name|used by|owner|custodian|department|contact( name| person)?|responsible( person)?|employee|staff( member)?|person|operating system|os)$/, 'who'],
];

const share = (values: string[], is: (s: string) => unknown): number => (values.length ? values.filter(is).length / values.length : 0);
const isTag = (s: string): boolean => /^(?=.*\d)[\w./#-]{3,}$/.test(s);
/** The unit something is in: '12', 'U12' and '12-13' are all unit 12. Zero when it doesn't say. */
export function readUnit(s: string): number {
  const [, one, two] = /^(?:(?:rack )?units?|ru|u)?\s*(\d{1,2})\s*u?(?:\s*(?:-|–|to|\/)\s*u?(\d{1,2})\s*u?)?$/i.exec(s.trim()) ?? [];
  return one ? Math.min(Number(one), Number(two ?? one)) : 0;
}

/** Works them out around whatever somebody has said. `valuesOf` gives what a column holds, without its blanks. */
export function readDeviceHeadings(cells: string[], valuesOf: (i: number) => string[], said: Said = []): Columns {
  const found = startWith(said);
  const put1 = (fact: DeviceFact, i: number): void => put(found, `device.${fact}`, i);
  const heads = cells.map((raw, i) => ({ i, is: said[i] !== undefined || /^[\s\d.]*$/.test(raw) ? undefined : HEADINGS.find(([re]) => re.test(plainHeading(raw)))?.[1] }));
  const later: (() => void)[] = [];
  /** Whatever names each device best: a proper name, then 'Device' or 'Asset', then an alias. */
  const names = [...heads.filter((h) => h.is === 'name'), ...heads.filter((h) => h.is === '?thing' || h.is === '?asset'), ...heads.filter((h) => h.is === '?name')];
  // The same few words on most rows are kinds of things, not names.
  const isVaried = (i: number): boolean => { const all = valuesOf(i); return all.length < 4 || new Set(all).size > all.length / 2; };
  const name = found.has('device.name') ? undefined : names.find((h) => h.is === 'name') ?? names.find((h) => isVaried(h.i) && share(valuesOf(h.i), kindNamed) < 0.5) ?? names[0];
  if (name) put1('name', name.i);

  for (const { i, is } of heads) {
    if (!is || i === name?.i) continue;
    if (is === 'who') put1('notes', i);
    else if (!is.startsWith('?')) put1(is as DeviceFact, i);
    else later.push(() => {
      const values = valuesOf(i);
      const rack = found.has('device.rack');
      if (is === '?asset') put1('asset', i);
      // Its own name on the network, or the address of whatever looks names up for it.
      if (is === '?dns' && values.length && share(values, readIp) < 0.1) put1('hostname', i);
      if (is === '?thing' && /host/i.test(cells[i])) put1('hostname', i);
      else if (is === '?thing' && share(values, kindNamed) > 0.5) put1('kind', i);
      if (is === '?type') { if (!values.length || share(values, readKind) > 0.2) put1('kind', i); else if (/device|product|hardware/i.test(cells[i]) && share(values, (s) => /\d/.test(s)) > 0.3) put1('model', i); }
      if (is === '?address') { if (share(values, readIp) > 0.5) put1('ip', i); else if (share(values, readMac) > 0.5) put1('mac', i); }
      if (is === '?unit' && rack && share(values, readUnit) > 0.5) put1('u', i);
      if (is === '?position') put1(rack || share(values, readUnit) > 0.9 ? 'u' : 'place', i);
      if (is === '?site' && new Set(values).size > 1) put1('place', i);
    });
  }
  for (const settle of later) settle();
  // An asset number is a fair name when there is nothing better, and still the asset number.
  if (name?.is === '?asset' && share(valuesOf(name.i), isTag) > 0.8 && !found.has('device.asset')) { found.delete('device.name'); put1('asset', name.i); }
  return found;
}
