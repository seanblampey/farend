// Plain names for things. If the website shows a word for a kind of device, cable or speed, it comes from here.
import type { CableKind, DeviceKind, Poe, PortKind, RackKind, Role, Status } from './schema.ts';
import { shadeWord } from './shades.ts';

type KindWords = {
  one: string;
  many: string;
  /** Passes other devices' traffic along, so a path to the internet can run through it. */
  forwards: boolean;
  /** Should normally be on day and night, so going quiet means something. */
  steady: boolean;
};

const kind = (one: string, many: string, forwards = false, steady = false): KindWords => ({ one, many, forwards, steady });

export const DEVICE_KINDS: Record<DeviceKind, KindWords> = {
  modem: kind('Internet box', 'Internet boxes', true, true),
  router: kind('Router', 'Routers', true, true),
  firewall: kind('Firewall', 'Firewalls', true, true),
  switch: kind('Switch', 'Switches', true, true),
  'patch-panel': kind('Patch panel', 'Patch panels'),
  'access-point': kind('Wi-Fi access point', 'Wi-Fi access points', true, true),
  server: kind('Server', 'Servers', false, true),
  storage: kind('Storage', 'Storage', false, true),
  recorder: kind('Camera recorder', 'Camera recorders', false, true),
  ups: kind('Battery backup', 'Battery backups', false, true),
  pdu: kind('Power strip', 'Power strips', false, true),
  camera: kind('Camera', 'Cameras', false, true),
  phone: kind('Desk phone', 'Desk phones', true, true),
  printer: kind('Printer', 'Printers'),
  computer: kind('Computer', 'Computers'),
  laptop: kind('Laptop', 'Laptops'),
  mobile: kind('Phone or tablet', 'Phones and tablets'),
  tv: kind('TV or streamer', 'TVs and streamers'),
  speaker: kind('Speaker', 'Speakers'),
  till: kind('Till', 'Tills'),
  controller: kind('Controller', 'Controllers', false, true),
  sensor: kind('Sensor', 'Sensors', false, true),
  door: kind('Door access', 'Door access', false, true),
  iot: kind('Smart device', 'Smart devices'),
  'cable-manager': kind('Cable tidy', 'Cable tidies'),
  shelf: kind('Shelf', 'Shelves'),
  blank: kind('Blank panel', 'Blank panels'),
  other: kind('Device', 'Devices', true),
};
/** The bits that make up a rack. They have no ports and no power, so there is nothing to say about them. */
export const isRackBit = (k: DeviceKind): boolean => k === 'cable-manager' || k === 'shelf' || k === 'blank';
/** As it is written inside a sentence: 'patch panel' and 'desk phones', while 'Wi-Fi access point' and 'TV or streamer' keep their capitals. */
export const midSentence = (s: string): string => (/^[A-Z][a-z]+\b(?!-)/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
/** 'a patch panel', 'an internet box', and plain 'storage'. */
export function aKind(k: DeviceKind): string {
  const { one, many } = DEVICE_KINDS[k];
  return one === many ? midSentence(one) : `${/^[aeiou]/i.test(one) ? 'an' : 'a'} ${midSentence(one)}`;
}

export const RACK_KINDS: Record<RackKind, { name: string; about: string }> = {
  floor: { name: 'Floor rack', about: 'A full cabinet that stands on the floor' },
  wall: { name: 'Wall cabinet', about: 'A small cabinet fixed to a wall' },
  open: { name: 'Open frame', about: 'Posts only, no sides or door' },
  shelf: { name: 'Shelves', about: 'No rack: gear sitting on shelves or a board' },
};

export const PORT_KINDS: Record<PortKind, string> = {
  rj45: 'Network', sfp: 'SFP', qsfp: 'QSFP', fiber: 'Fibre', coax: 'Coax', rj11: 'Phone',
  usb: 'USB', console: 'Console', outlet: 'Power outlet', inlet: 'Power inlet', dc: 'Plug pack socket',
};
/** 'Unit 5' from 'unit 5'. */
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Where power comes in: a mains lead, or a plug pack or USB-C lead on small gear. */
export const takesPower = (k: PortKind | undefined): boolean => k === 'inlet' || k === 'dc';
export const isPowerPort = (k: PortKind): boolean => k === 'outlet' || takesPower(k);

export const CABLE_KINDS: Record<CableKind, string> = {
  cat5e: 'Cat 5e', cat6: 'Cat 6', cat6a: 'Cat 6A', cat7: 'Cat 7', cat8: 'Cat 8',
  'fiber-single': 'Fibre, single-mode', 'fiber-multi': 'Fibre, multi-mode', dac: 'Direct attach',
  coax: 'Coax', phone: 'Phone', console: 'Console', power: 'Power', other: 'Other', unknown: 'Not written down',
};

export const STATUS_WORDS: Record<Status, string> = {
  confirmed: 'Confirmed', 'to-confirm': 'To confirm', flagged: 'Flagged',
};

/** What people may do. `can` follows the name of the role, and `you` is said to somebody whose role it has just become. */
export const ROLES: Record<Role, { name: string; one: string; can: string; you: string }> = {
  admin: { name: 'Admin', one: 'an admin', can: 'everything, including people and logins', you: 'Everything is open to you.' },
  editor: { name: 'Editor', one: 'an editor', can: 'change sites and scan', you: 'You can change sites and scan.' },
  viewer: { name: 'Viewer', one: 'a viewer', can: 'look only', you: 'You can look, but not change anything.' },
};
export const ROLE_ORDER: Role[] = ['admin', 'editor', 'viewer'];

/** Real jacket colours, tuned to read well on both the light and the dark page. */
export const JACKETS = [
  { name: 'Blue', hex: '#2563c9' },
  { name: 'Grey', hex: '#8c9594' },
  { name: 'White', hex: '#e6ebe9' },
  { name: 'Black', hex: '#2b3032' },
  { name: 'Yellow', hex: '#f5b80c' },
  { name: 'Orange', hex: '#e8711a' },
  { name: 'Red', hex: '#c8322b' },
  { name: 'Green', hex: '#2e9b57' },
  { name: 'Purple', hex: '#7a4fbf' },
  { name: 'Pink', hex: '#d65a9a' },
  { name: 'Aqua', hex: '#2bb3b8' },
  { name: 'Brown', hex: '#7b5537' },
] as const;

/** Whether it is just the shade that leads are drawn in here. One from another system's export can be any shade there is. */
export const isUsualJacket = (hex: string | null): boolean => JACKETS.some((j) => j.hex === hex?.toLowerCase());
/** The colour of lead that a shade counts as. */
export const jacketOf = (hex: string): (typeof JACKETS)[number] => {
  const word = JACKETS.find((j) => j.hex === hex.toLowerCase())?.name ?? shadeWord(hex);
  return JACKETS.find((j) => j.name === word) ?? JACKETS[0];
};
/** 'Green', or nothing at all when nobody has said. */
export const colourWord = (hex: string | null): string => (hex === null ? '' : jacketOf(hex).name);
export const jacketName = (hex: string | null): string => colourWord(hex) || 'Not written down';
/** What to draw a lead in. Until somebody says what colour it is, that is one no lead is sold in, so it can't be taken for a fact. */
export const paintOf = (color: string | null): string => color ?? '#b4bdba';

const needsNoun = (k: CableKind): boolean => k === 'power' || k === 'phone' || k === 'console' || k === 'dac';
/** A type of lead in the middle of a sentence: 'Cat 6', 'fibre, multi-mode', 'power lead', or just 'cable' when nobody has said. */
const typeWords = (k: CableKind): string => (k === 'unknown' ? 'cable' : k === 'other' ? 'lead' : k.startsWith('cat') ? CABLE_KINDS[k] : `${CABLE_KINDS[k].toLowerCase()}${needsNoun(k) ? ' lead' : ''}`);
/** 'Cat 6', or 'a power lead'. */
export const aLead = (k: CableKind): string => `${needsNoun(k) || k === 'other' || k === 'unknown' ? 'a ' : ''}${typeWords(k)}`;
/** 'Blue Cat 6', 'Black power lead'. Whatever nobody has said is left out, down to just 'Cable'. */
export const leadWords = (k: CableKind, color: string | null): string => capital(`${colourWord(color)} ${typeWords(k)}`.trim());
/** The same for a list, which has nothing to say about a lead when nobody has said either. */
export const leadSaid = (k: CableKind, color: string | null): string => (k === 'unknown' && !color ? '' : leadWords(k, color));

/** The eight wires of a network cable in T568B order: Farend's mark, and the eight steps of a scan. */
export const WIRES = [
  { name: 'White and orange', solid: '#e8711a', striped: true },
  { name: 'Orange', solid: '#e8711a', striped: false },
  { name: 'White and green', solid: '#2e9b57', striped: true },
  { name: 'Blue', solid: '#2563c9', striped: false },
  { name: 'White and blue', solid: '#2563c9', striped: true },
  { name: 'Green', solid: '#2e9b57', striped: false },
  { name: 'White and brown', solid: '#7b5537', striped: true },
  { name: 'Brown', solid: '#7b5537', striped: false },
] as const;

/** Most watts each PoE class can deliver at the switch. */
export const POE_WATTS: Record<Poe, number> = { none: 0, af: 15.4, at: 30, bt: 90 };
export const POE_WORDS: Record<Poe, string> = { none: 'No PoE', af: 'PoE, up to 15 W', at: 'PoE+, up to 30 W', bt: 'PoE++, up to 90 W' };

export function speedText(mbps: number | null): string {
  if (mbps == null) return '';
  if (mbps < 1000) return `${mbps} Mb`;
  const g = mbps / 1000;
  return `${Number.isInteger(g) ? g : g.toFixed(1)} Gb`;
}

export function wattsText(w: number | null): string {
  if (w == null) return '';
  return `${w >= 10 || Number.isInteger(w) ? Math.round(w * 10) / 10 : w.toFixed(1)} W`;
}

/** 1 device, 2 devices. */
export function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-AU')} ${n === 1 ? one : many}`;
}

/** 'A', 'A and B', 'A, B and C', 'A, B and 4 more'. */
export function listOf(items: string[], max = 3): string {
  if (items.length <= 1) return items[0] ?? '';
  const shown = items.length > max ? items.slice(0, max - 1) : items.slice(0, -1);
  const last = items.length > max ? `${items.length - shown.length} more` : items[items.length - 1];
  return `${shown.join(', ')} and ${last}`;
}

/**
 * Takes letters apart, so that é is an e with a mark on it. One sign can stand for a whole sentence, so this stops at three times the length, and
 * a little: nothing people write comes to more.
 */
export const unfold = (s: string): string => s.normalize('NFKD').slice(0, 3 * s.length + 20);

/** 'Saltbush Brewing' with '-cables.csv' makes 'saltbush-brewing-cables.csv'. Plain letters and numbers only, so any computer can keep it. */
export function fileName(name: string, end: string, otherwise = 'site'): string {
  const plain = unfold(name).replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-|-$/g, '');
  return `${plain || otherwise}${end}`;
}
