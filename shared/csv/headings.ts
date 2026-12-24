// What each column of a cable sheet holds, going by its heading.
import { put, startWith, type Columns, type CableColumn, type EndOf, type Said, type Thing } from './columns.ts';

type Heading = { i: number; words: string; thing: Thing; side: 'from' | 'to' | null; /** The end somebody said it is about, whatever the heading says. */ said?: EndOf };

/** Headings about the cable itself. Checked in order, so 'Port speed' is a speed and 'Port VLAN' is a VLAN. */
const ABOUT_CABLE: [RegExp, CableColumn][] = [
  [/\bvlans?\b/, 'vlan'], [/^flag/, 'flag'], [/^(status|state)$/, 'status'], [/\b(speed|bandwidth)\b/, 'speed'], [/^(power|watts|poe|poe watts)$/, 'watts'], [/^(length )?units?$/, 'unit'],
  [/\b(length|metres|meters)\b/, 'length'], [/\bcolou?r\b|^jacket$/, 'color'], [/\b(notes?|comments?|remarks?|description|details)\b/, 'notes'],
  [/^(cable |lead |link |media )?(type|kind|category)$|^media$/, 'kind'], [/^((cable|lead|link) ?)?(label|id|tag|ref|reference|number|no)?$/, 'label'],
];
const ABOUT_END: [RegExp, Thing][] = [
  [/\bip\b|^address$/, 'ip'], [/\bmac\b|\b(hardware|physical) address\b/, 'mac'],
  [/\b(psu|power supply|inlet)\b|\b(pdu|ups|strip|board|rail)\b.* (outlet|socket|port|number|no)\b/, 'port'],
  [/\b(wall|data) \w|\b(place|location|building|floor|level|room|area|desk|outlet|point|where|rack|cabinet|site)\b/, 'place'], [/\b(port|interface|jack|socket|termination)\b/, 'port'],
  [/\b(from|source|src|near|local|start|a|1|to|destination|dest|dst|far|remote|target|end|endpoint|other|b|z|2|neighbou?r|peer|opposite|device|equipment|switch|panel|host|hostname|name|system|user|client|machine|server|pdu|ups|power (strip|board|rail))\b/, 'device'],
];
const FROM = /\b(from|source|src|near|local|start|a|1)\b/;
const TO = /\b(to|destination|dest|dst|far|remote|target|end|endpoint|other|b|z|2|neighbou?r|peer|opposite)\b/;
/** Every word of a heading about an end has to be one of these. 'Core switch' is somebody's switch, not a heading. */
const HEADING_WORDS = new Set((
  'from source src near local start a 1 to destination dest dst far remote target end endpoint other b z 2 neighbor neighbour peer opposite lldp cdp device equipment switch patch panel host hostname name system user client machine '
  + 'port interface jack socket termination ip mac address hardware physical place location building floor level room area desk where outlet wall data point plate rack cabinet site connected connects goes plugged into is on the of side number no id cable '
  + 'server pdu ups power strip board rail psu supply inlet'
).split(' '));
const GEAR = /\b(switch|panel|pdu|ups|strip|board|rail)\b/;
/** What the power comes from. */
const GIVER = /\b(pdu|ups|power (strip|board|rail))\b/;
/** Whether a heading is over the names of power strips or battery backups. */
export const isGiver = (heading: string): boolean => GIVER.test(plainHeading(heading));
const SUPPLY = /\b(psu|power supply|inlet)\b/;
/** Whether a heading is over the power supplies of whatever is plugged in. */
export const isSupplyHeading = (heading: string): boolean => SUPPLY.test(plainHeading(heading));

/** A heading in small plain words: 'IPAddress', 'ip_address' and 'IP address (LAN)' are all 'ip address'. */
export function plainHeading(raw: string): string {
  return raw.replace(/\([^)]*\)/g, ' ').replace(/PoE|VoIP|WiFi|IPv/g, (w) => w[0] + w.slice(1).toLowerCase()).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z]{2})/g, '$1 $2')
    .replace(/(?<=\w\s*)#|#(?=\s*\w)/g, ' number ').toLowerCase().replace(/(switch|patch)(port|panel)/g, '$1 $2').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Which headings name the two ends, and the panel between them if there is one, from left to right. */
function findEnds(heads: Heading[]): [Heading, EndOf][] {
  const said = (end: EndOf): Heading | undefined => heads.find((h) => h.thing === 'device' && h.said === end);
  const devices = heads.filter((h) => h.thing === 'device' && !h.said);
  const isName = (h: Heading): boolean => h.words.includes('name');
  // Where a heading doesn't say which end it is about, the first device is the near end and the next is the far end.
  const from = said('from') ?? devices.find((h) => h.side === 'from') ?? devices.find((h) => !h.side);
  const spare = devices.filter((h) => h !== from && !h.side);
  // 'Host name' can be the far end in a list of ports, but not in a list of devices, or next to 'Host'.
  const to = said('to') ?? devices.find((h) => h.side === 'to') ?? spare.find((h) => !isName(h)) ?? (heads.some((h) => h.thing === 'port') ? spare.find((h) => h.words !== `${from?.words} name`) : undefined);
  const named = [from, to, spare.find((h) => h !== to && !isName(h))].filter((h) => h !== undefined);
  const panel = said('via') ?? named.find((h) => !h.said && /\bpanel\b/.test(h.words));
  const others = named.filter((h) => h !== panel);
  const near = said('from') ?? others.find((h) => !h.said && /\bswitch\b/.test(h.words)) ?? others.find((h) => !h.said);
  const far = said('to') ?? others.find((h) => h !== near);
  const isSchedule = panel?.said || (panel && near && (far || (/\bswitch\b/.test(near.words) && heads.some((h) => h.thing === 'place' && !h.side))));
  const ends: [Heading | undefined, EndOf][] = isSchedule ? [[near, 'from'], [panel, 'via'], [far, 'to']] : [[from, 'from'], [to, 'to']];
  return ends.filter((e): e is [Heading, EndOf] => !!e[0]).sort(([a], [b]) => a.i - b.i);
}

/** Works out what each column of a cable sheet holds from its heading, around whatever somebody has said. */
export function readCableHeadings(cells: string[], said: Said = []): Columns {
  const found = startWith(said);
  const heads: Heading[] = [];
  Array.from({ length: Math.max(cells.length, said.length) }, (_, i) => cells[i] ?? '').forEach((raw, i) => {
    const words = /^[\s\d.]*$/.test(raw) ? '' : plainHeading(raw); // a number on its own is never a heading
    const side = /\bto\b/.test(words) ? 'to' : FROM.test(words) ? 'from' : TO.test(words) ? 'to' : null;
    if (said[i] !== undefined) {
      const [, of, thing] = /^(from|via|to)\.(.+)$/.exec(said[i] ?? '') ?? [];
      if (of) heads.push({ i, words, thing: thing as Thing, side, said: of as EndOf });
      return;
    }
    const cable = words && ABOUT_CABLE.find(([re]) => re.test(words));
    const end = words.split(' ').every((w) => HEADING_WORDS.has(w)) && ABOUT_END.find(([re]) => re.test(words));
    if (cable) {
      if (cable[1] === 'label' && /\blabel$/.test(words) && !said.includes('label')) found.delete('label'); // a number of its own is only a label when there is nothing better
      put(found, cable[1], i);
    }
    // A rack or a site only counts next to 'A' or 'B'. By itself it is where the switch is, or the same on every row.
    // And under 'PDU A' and 'PDU B' are the outlets of two power strips, on one row for each device.
    else if (end && (side ? !GIVER.test(words) || end[1] !== 'device' || !/ (a|b|1|2)$/.test(words) : !/\b(rack|cabinet|site)\b/.test(words))) heads.push({ i, words, thing: end[1], side });
  });
  // An outlet is a place on the wall, unless there is a power strip for it to be on.
  if (heads.some((h) => h.thing === 'device' && GIVER.test(h.words))) for (const h of heads) if (h.thing === 'place' && /^outlet\b/.test(h.words)) h.thing = 'port';
  // NetBox calls the port on each side of a cable its 'name'.
  const beside = (h: Heading, thing: Thing): boolean => heads.some((x) => x !== h && x.side === h.side && x.thing === thing);
  for (const h of heads) if (!h.said && h.side && h.thing === 'device' && / name$/.test(h.words) && beside(h, 'device') && !beside(h, 'port')) h.thing = 'port';

  const ends = findEnds(heads);
  /** A switch, a panel or a power strip, which things are plugged into. */
  const isGear = ([d, end]: [Heading, EndOf]): boolean => end === 'via' || GEAR.test(d.words);
  const [gear, things] = [ends.filter(isGear), ends.filter((e) => !isGear(e))];
  const isOnlyPort = heads.filter((h) => h.thing === 'port').length === 1;
  /** Which end a port, a place or an address is about. */
  const endFor = (h: Heading): EndOf => {
    // 'Switch port' belongs with 'Switch', and 'To port' with 'To device'.
    const kin = ends.find(([d, end]) => (h.side ? d.side === h.side : h.words.includes(GEAR.exec(d.words)?.[0] ?? (end === 'via' ? 'panel' : '-'))));
    if (kin || h.side) return kin?.[1] ?? h.side ?? 'to';
    // Whatever is plugged into a switch seldom has a port with a number, so the only one there is belongs to the switch.
    if (h.thing === 'port' && isOnlyPort && gear.length === 1 && !SUPPLY.test(h.words) && !GEAR.test(h.words)) return gear[0][1];
    // Otherwise a plain 'Port' belongs with the device column before it.
    const before = ends.findLast(([d]) => d.i < h.i) ?? ends[0];
    if (h.thing === 'port') return [before, ...ends].find((e) => e && !found.has(`${e[1]}.port`))?.[1] ?? 'to';
    if (!ends.some(([, end]) => end === 'to')) return 'to';
    // A room or an address is about whatever is plugged in, not the switch or the panel, unless both have one or it comes before their port.
    const next = heads.find((x) => x.i > h.i && (x.thing === 'port' || x.thing === 'device'));
    const isInside = next?.thing === 'port' && (next.said ? next.said === before[1] : !found.has(`${before[1]}.port`));
    return (things.length === 1 && !isInside && !heads.some((x) => x !== h && x.words === h.words) ? things[0] : before)[1];
  };
  for (const [h, end] of ends) if (!h.said) put(found, `${end}.device`, h.i);
  for (const h of heads) if (!h.said && h.thing !== 'device') put(found, `${endFor(h)}.${h.thing}`, h.i);
  return found;
}
