// What 'Find anything' knows besides the things on a site: every page, and what can be done from anywhere.
import { Boxes, DoorOpen, Eye, FileDown, FileUp, Keyboard, KeyRound, PackagePlus, Pencil, Plus, Printer, Server, Settings } from 'lucide-react';
import type { Role } from '../../shared/schema.ts';
import { CableIcon, RackIcon } from '../ui/index.ts';
import type { Edit } from '../views/edit/open.ts';
import { SECTIONS, type Picture } from './sections.ts';
import { printLink, siteLink, type Section } from './where.ts';

export type Way = {
  id: string;
  title: string;
  detail: string;
  /** What else people call it. The words of its title and detail count as well. */
  words: string;
  Icon: Picture;
  /** A page, and not one thing that can be done there. */
  isPage?: boolean;
  /** Offered before anything has been typed. */
  isStart?: boolean;
  /** Who may do it. Everybody, when it is left out. */
  needs?: Role;
  /** Where it leads, or else the window it opens: one to edit something, or the list of keyboard shortcuts. */
  to?: string;
  edit?: Edit;
  keys?: true;
};

const PARTS: Record<Section, { detail: string; words: string }> = {
  rack: { detail: 'What is in each rack, front and back', words: 'cabinet 3d picture units' },
  map: { detail: 'How it all joins up, out to the internet', words: 'path way topology diagram drawing network' },
  devices: { detail: 'Every device in a list', words: 'equipment gear hardware inventory table' },
  cables: { detail: 'Every cable in a list', words: 'leads wires table' },
  network: { detail: 'Scan it, and see what is worth a look', words: 'discover find found suggestions gone quiet' },
  history: { detail: 'Who changed what, and how to undo it', words: 'activity log back' },
  share: { detail: 'A door sign, cable labels, port lists and files', words: 'printing qr code link visitors sheets paper pdf' },
};

function onSite(id: string): Way[] {
  return [
    ...SECTIONS.map((x): Way => ({ id: x.id, title: x.name, ...PARTS[x.id], Icon: x.Icon, isPage: true, isStart: true, to: siteLink(id, x.id) })),
    { id: 'add-equipment', title: 'Add equipment', detail: 'Into a rack or a room', words: 'new device gear hardware switch router panel', Icon: PackagePlus, isStart: true, needs: 'editor', edit: { type: 'device-new' } },
    { id: 'connect', title: 'Connect a cable', detail: 'From one port to another', words: 'add new lead plug patch join', Icon: CableIcon, isStart: true, needs: 'editor', edit: { type: 'cable-new' } },
    { id: 'add-rack', title: 'Add a rack', detail: 'An empty one, to put gear in', words: 'new cabinet', Icon: RackIcon, needs: 'editor', edit: { type: 'rack-new' } },
    { id: 'rooms', title: 'Rooms', detail: 'Add one, or change what they are called', words: 'new rename places building floors', Icon: DoorOpen, needs: 'editor', edit: { type: 'rooms' } },
    { id: 'import', title: 'Bring in a spreadsheet', detail: 'Devices or cables from a list you have', words: 'import upload csv excel xlsx file', Icon: FileUp, needs: 'editor', edit: { type: 'import' } },
    { id: 'details', title: 'Edit site details', detail: 'Its name, code, address and notes', words: 'rename change', Icon: Pencil, needs: 'editor', edit: { type: 'site' } },
    { id: 'logins', title: 'Switches and consoles', detail: 'Logins, so a scan can ask what is where', words: 'password unifi controller keys api snmp community', Icon: KeyRound, needs: 'editor', to: siteLink(id, 'network', null, 'ask-logins') },
    { id: 'watch', title: 'Keep watch', detail: 'Scan by itself, and say what goes quiet', words: 'schedule automatic alerts notify', Icon: Eye, needs: 'editor', to: siteLink(id, 'network', null, 'ask-watch') },
    { id: 'print-sign', title: 'Print a door sign', detail: 'A QR code that opens this site on a phone', words: 'stickers rack poster', Icon: Printer, to: printLink(id, 'sign') },
    { id: 'print-labels', title: 'Print cable labels', detail: 'For every cable, or only some of them', words: 'stickers tape tags label maker', Icon: Printer, to: printLink(id, 'labels') },
    { id: 'print-racks', title: 'Print a rack sheet', detail: 'What is in it, to hang inside its door', words: 'drawing elevation paper pdf', Icon: Printer, to: printLink(id, 'racks') },
    { id: 'print-ports', title: 'Print a port list', detail: 'What is on the far end of every port', words: 'switch panel sheet paper pdf', Icon: Printer, to: printLink(id, 'ports') },
    { id: 'files', title: 'Save as files', detail: 'The whole site, or its devices or cables', words: 'export download backup copy spreadsheets csv excel', Icon: FileDown, to: printLink(id, 'files') },
  ];
}

const everywhere = (isStart: boolean): Way[] => [
  { id: 'sites', title: 'All sites', detail: 'Every place with a record of its own', words: 'home list', Icon: Boxes, isPage: true, isStart, to: '/sites' },
  { id: 'equipment', title: 'Equipment', detail: 'Every type, and making one of your own', words: 'library catalogue models makers brands templates', Icon: Server, isPage: true, isStart, to: '/equipment' },
  { id: 'settings', title: 'Settings', detail: 'You, the look, and who else may come in', words: 'people users accounts invite roles password email theme dark light address version about', Icon: Settings, isPage: true, isStart, to: '/settings' },
  { id: 'add-site', title: 'Add a site', detail: 'Another place, with a record of its own', words: 'new', Icon: Plus, isStart, needs: 'editor', to: '/sites?new=1' },
];

/** All there is for this person, on this site or away from one. */
export function waysFrom(siteId: string | undefined, can: (role: Role) => boolean): Way[] {
  const all: Way[] = siteId === undefined ? everywhere(true) : [
    ...onSite(siteId), ...everywhere(false), { id: 'keys', title: 'Keyboard shortcuts', detail: 'Every key that does something', words: 'help hotkeys', Icon: Keyboard, keys: true },
  ];
  return all.filter((w) => !w.needs || can(w.needs));
}

const wordsIn = (text: string): string[] => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * The ways that answer what was typed. Every word of it has to start one of theirs.
 * `sure` are those it names: a page by a word on its tab, anything else by the word its name starts with. They go before the things on a site,
 * and the others after them, because 'cable' is as likely to be about a cable.
 */
export function findWays(ways: Way[], text: string): { sure: Way[]; maybe: Way[] } {
  if (!text.trim()) return { sure: ways.filter((w) => w.isStart), maybe: [] };
  const typed = wordsIn(text);
  const [sure, maybe]: [Way[], Way[]] = [[], []];
  for (const w of typed.length ? ways : []) {
    const name = wordsIn(w.title);
    const all = [...name, ...wordsIn(w.detail), ...wordsIn(w.words)];
    if (!typed.every((t) => all.some((x) => x.startsWith(t)))) continue;
    (typed.every((t) => name.includes(t)) && (w.isPage || typed.includes(name[0])) ? sure : maybe).push(w);
  }
  return { sure, maybe };
}
