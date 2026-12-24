// Short names for equipment, the way people write them on a label: 'Core switch' is CORE, 'Patch panel A' is PP-A.
import type { DeviceKind, Site } from '../../../../shared/schema.ts';

/** What each kind is called on a label, and the words in a name that only say what kind it is. */
const KIND: Partial<Record<DeviceKind, [short: string, says: RegExp]>> = {
  router: ['ROUTER', /^(ROUTER|RTR)$/], firewall: ['FW', /^(FIREWALL|FW)$/], switch: ['SW', /^(SWITCH|SW)$/],
  'access-point': ['AP', /^(WI-?FI|WIRELESS|ACCESS|POINT|AP)$/], server: ['SERVER', /^(SERVER|SRV)$/], storage: ['NAS', /^(STORAGE|NAS)$/], recorder: ['RECORDER', /^(RECORDER|NVR|DVR)$/],
  ups: ['UPS', /^(BATTERY|BACKUP|UPS)$/], pdu: ['STRIP', /^(POWER|STRIP|PDU)$/], camera: ['CAM', /^(CAMERA|CAM|CCTV)$/], phone: ['PHONE', /^(PHONE|HANDSET)$/],
  printer: ['PRINTER', /^PRINTER$/], computer: ['PC', /^(COMPUTER|PC|DESKTOP|WORKSTATION)$/], laptop: ['LAPTOP', /^LAPTOP$/], tv: ['SCREEN', /^(TV|SCREEN|DISPLAY)$/],
  speaker: ['SPEAKER', /^SPEAKER$/], till: ['TILL', /^(TILL|POS)$/], controller: ['CTRL', /^CONTROLLER$/], sensor: ['SENSOR', /^SENSOR$/], door: ['DOOR', /^(DOOR|READER)$/],
};
const SHORT_ENOUGH = 9;
const MOST = 16;

/** Ways to write one name, shortest first. */
function waysToWrite(name: string, kind: DeviceKind): string[] {
  const words = name.toUpperCase().replace(/['’`]S\b/g, '').replace(/['’`"“”]/g, '').split(/[\s_,]+/).filter(Boolean);
  const full = words.join(' ');
  if (kind === 'patch-panel') {
    if (/^PP/.test(full)) return [full];
    const rest = words.filter((w) => w !== 'PATCH' && w !== 'PANEL').join(' ');
    return [rest ? `PP-${rest}` : 'PP'];
  }
  const [short, says] = KIND[kind] ?? ['', /^$/];
  const own = words.filter((w) => !says.test(w));
  // 'Taproom access point 2' is TAPROOM AP 2, so a number on the end stays there. 'Desk 2 computer' is DESK 2 PC.
  const last = words.at(-1) ?? '';
  const tail = own.length > 1 && own.at(-1) === last && /^([A-Z]|\d+[A-Z]?)$/.test(last) ? [last] : [];
  const main = tail.length ? own.slice(0, -1) : own;
  const named = main.some((w) => /\p{L}/u.test(w));
  const dropped = own.length < words.length;
  return [
    full.length <= SHORT_ENOUGH && full,
    // People say 'core, port 17'. Out in the building it helps to know whether it's the camera or the access point.
    kind === 'switch' && named && dropped && !tail.length && main.join(' '),
    named && dropped && short && [...main, short, ...tail].join(' '),
    !named && (kind === 'ups' || kind === 'access-point') && [short, ...own].join(' '),
    full,
    named && short && [main[0], short, ...tail].join(' '),
  ].filter((x): x is string => !!x);
}

const cut = (text: string): string => (text.length <= MOST ? text : text.slice(0, MOST).replace(/\s+\S{0,2}$/, '').trimEnd());

/** One short name for each device, never the same one twice. Earlier devices choose first, so adding equipment doesn't change labels that are already stuck on. */
export function shortNames(site: Site): Map<string, string> {
  const taken = new Set<string>();
  const names = new Map<string, string>();
  for (const d of site.devices) {
    const ways = waysToWrite(d.name, d.kind);
    let pick = ways.find((w) => w.length <= MOST && !taken.has(w));
    for (let n = 2; !pick; n++) {
      const numbered = `${cut(ways[0] ?? 'DEVICE').slice(0, MOST - 3).trimEnd()} ${n}`;
      const first = cut(ways.at(-1) ?? 'DEVICE');
      pick = !taken.has(first) ? first : !taken.has(numbered) ? numbered : undefined;
    }
    taken.add(pick);
    names.set(d.id, pick);
  }
  return names;
}
