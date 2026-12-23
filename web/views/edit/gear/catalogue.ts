// What there is to choose from: gear this site already uses, gear people described themselves, and the built-in library.
import { LIBRARY } from '../../../../shared/library/index.ts';
import type { DeviceKind, PortGroup, Site, Template } from '../../../../shared/schema.ts';
import { count, isPowerPort, speedText } from '../../../../shared/words.ts';

export type Piece = {
  t: Template;
  /** How many of these this site has. */
  here: number;
  /** Described by someone here, rather than taken from the library. */
  made: boolean;
  /** Its ports and size in a few words, for under its name. */
  about: string;
};
export type Group = { id: string; title: string; pieces: Piece[] };

/** Kinds in the order people look for them, in families that belong together. */
export const FAMILIES: DeviceKind[][] = [
  ['switch', 'patch-panel', 'firewall', 'router', 'modem', 'access-point'],
  ['server', 'storage', 'recorder', 'ups', 'pdu'],
  ['cable-manager', 'shelf', 'blank'],
  ['camera', 'phone', 'computer', 'laptop', 'mobile', 'printer', 'tv', 'speaker', 'till', 'controller', 'sensor', 'door', 'iot', 'other'],
];
const ORDER = new Map(FAMILIES.flat().map((k, i) => [k, i]));

/** Gear whose job is to have ports. For everything else the one socket on the back is not worth mentioning. */
const HAS_PORTS = new Set<DeviceKind>(['switch', 'patch-panel', 'firewall', 'router', 'modem', 'server', 'storage', 'recorder', 'ups', 'pdu', 'other', 'controller']);

const slotName = (g: PortGroup): string => (g.kind === 'qsfp' ? 'QSFP' : (g.speed ?? 0) >= 25_000 ? 'SFP28' : (g.speed ?? 0) >= 10_000 ? 'SFP+' : 'SFP');
const total = (groups: PortGroup[]): number => groups.reduce((n, g) => n + g.count, 0);
/** The sockets that make a 24-port switch a 24-port switch. One set aside for managing it isn't counted, unless there is nothing else, as on a battery backup. */
export function networkGroups(t: Template): PortGroup[] {
  const all = t.groups.filter((g) => !isPowerPort(g.kind) && g.kind !== 'usb' && g.kind !== 'console');
  const everyday = all.filter((g) => g.role !== 'management');
  return everyday.length ? everyday : all;
}

export function aboutWords(t: Template): string {
  const network = networkGroups(t);
  const jacks = network.filter((g) => g.kind === 'rj45');
  const powered = total(jacks.filter((g) => g.poe !== 'none'));
  const quickest = Math.max(0, ...jacks.map((g) => g.speed ?? 0));
  const tall = t.form === 'rack' && t.units > 1 ? `${count(t.units, 'unit')} tall` : '';
  if (!HAS_PORTS.has(t.kind)) {
    const spot = t.form === 'ceiling' ? 'Goes on a ceiling' : t.form === 'wall' ? 'Goes on a wall' : '';
    return [spot, quickest > 1000 && `${speedText(quickest)} port`, powered > 0 && `${spot ? 'runs' : 'Runs'} on PoE`, tall].filter(Boolean).join(', ');
  }
  const n = total(jacks);
  const slots = new Map<string, number>();
  for (const g of network) if (g.kind === 'sfp' || g.kind === 'qsfp') slots.set(slotName(g), (slots.get(slotName(g)) ?? 0) + g.count);
  const fibre = total(network.filter((g) => g.kind === 'fiber'));
  const outlets = total(t.groups.filter((g) => g.kind === 'outlet'));
  return [
    n > 0 && `${count(n, 'port')}${powered === n ? ' with PoE' : ''}`,
    powered > 0 && powered < n && `${powered} with PoE`,
    ...[...slots].map(([name, k]) => `${k} ${name}`),
    fibre > 1 && `${fibre} fibre ports`,
    outlets > 0 && count(outlets, 'outlet'),
    tall,
  ].filter(Boolean).join(', ');
}

/** The same words beside a name, without what the name has already said: a '24-port PoE switch' only has its '4 SFP+ slots' to add. */
export function aboutBeside(t: Template): string {
  const name = t.model.toLowerCase();
  const said = (part: string): boolean => {
    const [, n, what, powered] = /^(\d+) (port|outlet)s?( with PoE)?$/.exec(part) ?? [];
    return n ? name.startsWith(`${n}-${what}`) && (!powered || name.includes('poe')) : name.includes(part.replace(/ tall$/, ''));
  };
  return aboutWords(t).split(', ').filter((part) => !said(part)).join(', ').replace(/^(\d+) (Q?SFP\S*)$/, (_, n, slot) => count(Number(n), `${slot} slot`));
}

/** Everything on offer, each thing once: used here first, then described by people, then the library. */
export function catalogue(site: Pick<Site, 'devices' | 'templates'> | null, made: Template[]): Piece[] {
  const uses = new Map<string, number>();
  for (const d of site?.devices ?? []) uses.set(d.templateId, (uses.get(d.templateId) ?? 0) + 1);
  const madeIds = new Set(made.map((t) => t.id));
  const pieces = new Map<string, Piece>();
  const add = (t: Template) => {
    if (!pieces.has(t.id)) pieces.set(t.id, { t, here: uses.get(t.id) ?? 0, made: t.custom || madeIds.has(t.id), about: aboutBeside(t) });
  };
  const mine = Object.values(site?.templates ?? {}).filter((t) => uses.has(t.id));
  mine.sort((a, b) => (ORDER.get(a.kind) ?? 99) - (ORDER.get(b.kind) ?? 99) || (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.model.localeCompare(b.model));
  for (const t of [...mine, ...made, ...LIBRARY]) add(t);
  return [...pieces.values()];
}

/** Rack gear, then small boxes, then things for the building, so each shelf holds things of about the same height. */
const FORMS: Template['form'][] = ['rack', 'desktop', 'wall', 'ceiling'];
const alike = (pieces: Piece[]): Piece[] => {
  const tall = (t: Template): number => (t.form === 'desktop' && t.height > 60 ? 1.5 : FORMS.indexOf(t.form));
  return pieces.map((p, i) => ({ p, i })).sort((a, b) => tall(a.p.t) - tall(b.p.t) || a.i - b.i).map((x) => x.p);
};

/** Sorted onto shelves: used here, described by people, everyday gear without a brand, then each maker from A to Z. */
export function shelves(pieces: Piece[]): Group[] {
  const makers = [...new Set(pieces.filter((p) => !p.here && !p.made).map((p) => p.t.maker))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const rest = pieces.filter((p) => !p.here && !p.made);
  return [
    { id: 'here', title: 'Already used here', pieces: pieces.filter((p) => p.here > 0) },
    { id: 'made', title: 'Described by people here', pieces: pieces.filter((p) => !p.here && p.made) },
    { id: 'everyday', title: 'Everyday equipment', pieces: rest.filter((p) => !p.t.maker) },
    ...makers.map((m) => ({ id: `maker-${m}`, title: m, pieces: rest.filter((p) => p.t.maker === m) })),
  ].filter((g) => g.pieces.length > 0).map((g) => ({ ...g, pieces: alike(g.pieces) }));
}

/** Only the first few pieces, still on their own shelves. */
export function firstOf(groups: Group[], n: number): Group[] {
  let left = n;
  return groups.flatMap((g) => {
    const room = left;
    left -= g.pieces.length;
    // A whole shelf stays the very same object, so it isn't drawn again when more go on the next one.
    return left >= 0 ? [g] : room > 0 ? [{ ...g, pieces: g.pieces.slice(0, room) }] : [];
  });
}

export const kindCounts = (pieces: Piece[]): Map<DeviceKind, number> => {
  const m = new Map<DeviceKind, number>();
  for (const p of pieces) m.set(p.t.kind, (m.get(p.t.kind) ?? 0) + 1);
  return m;
};

/** 'Switch Pro 24' by itself, or with its maker in front when there is one. */
export const fullName = (t: Template): string => (t.maker && !t.model.toLowerCase().startsWith(t.maker.toLowerCase()) ? `${t.maker} ${t.model}` : t.model);

export const makersIn = (pieces: Piece[]): string[] => [...new Set(pieces.map((p) => p.t.maker).filter(Boolean))].sort((a, b) => a.localeCompare(b));
