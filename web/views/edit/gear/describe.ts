// Turns a few answers about a piece of equipment into a type that can be drawn and plugged into.
import { PORT_SIZE, leastHeight } from '../../../../shared/faceplate.ts';
import { standIn } from '../../../../shared/library/index.ts';
import { RACK_UNIT, RACK_WIDTH, makeGroup, makeTemplate } from '../../../../shared/make.ts';
import type { DeviceKind, Poe, PortGroup, Template } from '../../../../shared/schema.ts';
import { DEVICE_KINDS, count, takesPower } from '../../../../shared/words.ts';
import { networkGroups } from './catalogue.ts';

export type Form = Template['form'];
export type Line = 'fiber' | 'coax' | 'rj11' | 'aerial';
export type Answers = {
  kind: DeviceKind;
  maker: string;
  /** Left empty, it is named from the other answers. */
  model: string;
  form: Form;
  units: number;
  inches: 19 | 10;
  ports: number;
  /** null when nobody can say. A guess would have a till that links at 100 Mb called slow. */
  speed: number | null;
  poe: Poe;
  slots: number;
  slotSpeed: number;
  outlets: number;
  /** How the internet gets in. Only for internet boxes. */
  line: Line;
  finish: Template['finish'];
};

export const LINES: Record<Line, { name: string; kind: PortGroup['kind']; label: string }> = {
  fiber: { name: 'Fibre', kind: 'fiber', label: 'Fibre' }, coax: { name: 'Coax cable', kind: 'coax', label: 'Cable' },
  rj11: { name: 'Phone line', kind: 'rj11', label: 'Line' }, aerial: { name: '4G or 5G', kind: 'coax', label: 'Aerial' },
};

const NOTHING_TO_PLUG = new Set<DeviceKind>(['cable-manager', 'shelf', 'blank']);
const ONLY_IN_RACKS = new Set<DeviceKind>(['patch-panel', 'cable-manager', 'shelf', 'blank']);
const GIVES_POWER = new Set<DeviceKind>(['switch', 'router', 'firewall', 'modem', 'recorder']);
const TAKES_POWER = new Set<DeviceKind>(['access-point', 'camera', 'phone', 'speaker', 'sensor', 'door', 'controller', 'iot', 'tv', 'till']);
const TAKES_FIBRE = new Set<DeviceKind>(['switch', 'router', 'firewall', 'server', 'storage']);
/** Gear with its sockets round the back, the way the everyday ones in the library have them. */
const BEHIND = new Set<DeviceKind>(['server', 'storage', 'ups', 'recorder']);

/** About how big one that stands on a shelf is, for the kinds whose everyday one bolts into a rack. */
const STANDING: Partial<Record<DeviceKind, Pick<Template, 'width' | 'height' | 'depth'>>> = {
  server: { width: 245, height: 119, depth: 245 }, recorder: { width: 375, height: 52, depth: 317 }, ups: { width: 170, height: 220, depth: 430 }, pdu: { width: 260, height: 42, depth: 60 },
};

/** Which questions make sense for a kind of thing. */
export const asks = (kind: DeviceKind) => ({
  ports: !NOTHING_TO_PLUG.has(kind),
  speed: !NOTHING_TO_PLUG.has(kind) && kind !== 'patch-panel' && kind !== 'pdu' && kind !== 'ups',
  poe: GIVES_POWER.has(kind) ? 'gives' as const : TAKES_POWER.has(kind) ? 'takes' as const : null,
  slots: TAKES_FIBRE.has(kind),
  outlets: kind === 'ups' || kind === 'pdu',
  line: kind === 'modem',
  forms: ONLY_IN_RACKS.has(kind) ? ['rack' as const] : ['rack' as const, 'desktop' as const, 'wall' as const, 'ceiling' as const],
});

const sum = (t: Template, kind: PortGroup['kind']): number => t.groups.filter((g) => g.kind === kind).reduce((n, g) => n + g.count, 0);
const mainJacks = (t: Template): PortGroup | undefined => t.groups.find((g) => g.kind === 'rj45' && g.role === 'lan') ?? t.groups.find((g) => g.kind === 'rj45');

/** Starts from the usual size for that kind of thing, so most answers are already right. */
export function startWith(kind: DeviceKind, ports = 0): Answers {
  const t = standIn(kind, ports);
  const lan = mainJacks(t);
  return {
    kind, maker: '', model: '', form: t.form, units: Math.max(1, t.units), inches: 19,
    // Nobody runs a cable to a phone or a tablet.
    ports: kind === 'mobile' ? 0 : networkGroups(t).filter((g) => g.kind === 'rj45').reduce((n, g) => n + g.count, 0), speed: lan ? lan.speed : 1000, poe: asks(kind).poe ? lan?.poe ?? 'none' : 'none',
    slots: asks(kind).slots ? sum(t, 'sfp') : 0, slotSpeed: 10_000, outlets: sum(t, 'outlet'), line: 'fiber', finish: t.finish,
  };
}

/** A different kind of thing keeps the answers that still make sense and takes the usual ones for the rest. */
export const switchKind = (a: Answers, kind: DeviceKind): Answers => ({ ...startWith(kind), maker: a.maker, model: a.model });

/** What someone searched for often says most of it already: 'netgear 8 port poe switch' is a maker, a size and a kind. */
export function fromTyped(typed: string, kind: DeviceKind | null, makers: string[]): Answers {
  const text = typed.trim();
  const low = text.toLowerCase();
  const maker = [...makers].sort((a, b) => b.length - a.length).find((m) => low === m.toLowerCase() || low.startsWith(`${m.toLowerCase()} `)) ?? '';
  const said = (Object.keys(DEVICE_KINDS) as DeviceKind[]).filter((k) => k !== 'other' && low.includes(DEVICE_KINDS[k].one.toLowerCase())).sort((a, b) => DEVICE_KINDS[b].one.length - DEVICE_KINDS[a].one.length)[0];
  const ports = Number(/(\d{1,2})[\s-]*port/i.exec(text)?.[1] ?? 0);
  const start = startWith(kind ?? said ?? 'switch', ports);
  const poe = /\bpoe\b/i.test(text) && asks(start.kind).poe && start.poe === 'none' ? 'at' : start.poe;
  // Whatever is left is the model, unless it was a description all along.
  const model = ports || (said && !/\d/.test(text)) ? '' : text.slice(maker.length).trim();
  return { ...start, poe, maker, model, ports: ports && asks(start.kind).ports ? ports : start.ports };
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(n) || 0));
const columnsApart = (cols: number): number => (cols >= 24 ? 12 : cols >= 12 ? 6 : cols >= 8 ? 4 : 0);

/** 'Router' to 'router', but 'TV or streamer' and 'Wi-Fi access point' stay as they are. */
export const midSentence = (s: string): string => (/^[A-Z][a-z]+\b(?!-)/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** Kinds people tell apart by how many ports they have. A server is just a server. */
const COUNTED = new Set<DeviceKind>(['switch', 'patch-panel', 'router', 'firewall', 'modem']);

/** A name made from the answers, such as '24-port PoE switch'. */
export function describedName(a: Answers): string {
  const word = DEVICE_KINDS[a.kind].one;
  const q = asks(a.kind);
  const extra = [a.form === 'rack' && a.units > 1 && a.kind !== 'patch-panel' && count(a.units, 'unit'), a.form === 'rack' && a.inches === 10 && '10-inch'].filter(Boolean);
  const tail = extra.length ? `, ${extra.join(', ')}` : '';
  if (q.outlets) return `${a.outlets ? `${a.outlets}-outlet ${midSentence(word)}` : word}${tail}`;
  if (!COUNTED.has(a.kind) || a.ports === 0) return `${word}${tail}`;
  return `${a.ports}-port ${q.poe === 'gives' && a.poe !== 'none' ? 'PoE ' : ''}${midSentence(word)}${tail}`;
}

/** Where its power comes in, as on the everyday ones: a mains lead, a plug pack, or neither when it runs on PoE or needs none. */
function powerIn(a: Answers, form: Form): PortGroup[] {
  if (ONLY_IN_RACKS.has(a.kind) || (asks(a.kind).poe === 'takes' && a.poe !== 'none')) return [];
  const everyday = standIn(a.kind);
  const same = everyday.groups.filter((g) => takesPower(g.kind));
  if (same.length && (everyday.form === 'rack') === (form === 'rack')) return same;
  const mains = form === 'rack' || same.some((g) => g.kind === 'inlet');
  return [makeGroup({ id: mains ? 'in' : 'dc', kind: mains ? 'inlet' : 'dc', count: 1, labels: ['Power'], face: 'rear' })];
}

export function describe(a: Answers, id: string): Template {
  const q = asks(a.kind);
  const form = q.forms.includes(a.form as never) ? a.form : 'rack';
  // The everyday one closest to it, of the sort that goes in the same place.
  const usual = [standIn(a.kind, a.ports), standIn(a.kind)].find((t) => t.form === form);
  const units = form === 'rack' ? clamp(a.units, 1, 20) : 0;
  const ports = q.ports ? clamp(a.ports, 0, 96) : 0;
  const slots = q.slots ? clamp(a.slots, 0, 48) : 0;
  const outlets = q.outlets ? clamp(a.outlets, 0, 48) : 0;
  const face = BEHIND.has(a.kind) ? 'rear' as const : 'front' as const;
  const narrow = form !== 'rack' || a.inches === 10;
  const panel = a.kind === 'patch-panel';

  const jacks = (gid: string, n: number, extra: Partial<PortGroup> = {}): PortGroup => {
    const across = panel ? (narrow ? 12 : 24) : narrow ? 10 : 12;
    const rows = n <= across ? 1 : panel ? Math.min(4, Math.ceil(n / across)) : n <= 52 ? 2 : units >= 2 ? 4 : 3;
    const cols = Math.ceil(n / rows);
    return makeGroup({
      id: gid, kind: 'rj45', count: n, rows, order: panel ? 'across' : 'down', block: panel ? 6 : columnsApart(cols),
      speed: q.speed ? a.speed : panel ? 1000 : mainJacks(standIn(a.kind))?.speed ?? null, poe: q.poe ? a.poe : 'none', face, ...extra,
    });
  };
  const groups: PortGroup[] = [];
  if (q.line) groups.push(makeGroup({ id: 'line', kind: LINES[a.line].kind, count: 1, labels: [LINES[a.line].label], role: 'wan', face, speed: 1000 }));
  // Routers and firewalls have one jack that faces the internet. The library gives it the same id, so cables survive a change of type.
  if ((a.kind === 'router' || a.kind === 'firewall') && ports > 1) groups.push(jacks('wan', 1, { labels: ['WAN'], role: 'wan', poe: 'none' }), jacks('lan', ports - 1));
  // On a battery backup or a power strip they are only for asking how it is going.
  else if (ports && q.outlets) groups.push(jacks('net', ports, { role: 'management', ...(ports === 1 && { labels: ['Network'] }) }));
  else if (ports) groups.push(jacks(panel ? 'p' : 'lan', ports, ports === 1 ? { labels: ['LAN'] } : {}));
  if (slots) {
    const prefix = a.slotSpeed >= 25_000 ? 'SFP28 ' : a.slotSpeed >= 10_000 ? 'SFP+ ' : 'SFP ';
    groups.push(makeGroup({ id: 'sfp', kind: 'sfp', count: slots, rows: slots > 8 ? 2 : 1, prefix, speed: a.slotSpeed, role: 'uplink', face }));
  }
  // A battery backup that stands up has them in threes, one above the other.
  if (outlets) groups.push(makeGroup({ id: 'out', kind: 'outlet', count: outlets, rows: form !== 'rack' && a.kind === 'ups' ? Math.min(6, Math.ceil(outlets / 3)) : units >= 2 && outlets > 6 ? 2 : 1, order: 'across', face }));
  groups.push(...powerIn(a, form));

  const base = { id, maker: a.maker.trim(), model: a.model.trim() || describedName(a), kind: a.kind, form, units, finish: a.finish, groups, custom: true };
  if (form === 'rack') return makeTemplate({ ...base, width: RACK_WIDTH[a.inches], height: units * RACK_UNIT - 0.8, depth: usual?.depth ?? 260 });
  const size = usual ?? (form === 'ceiling' ? { width: 180, height: 180, depth: 45 } : form === 'wall' ? { width: 180, height: 130, depth: 60 } : STANDING[a.kind] ?? { width: 160, height: 32, depth: 120 });
  // Wide enough for the sockets on either side of it, and tall enough for every row of them with its numbers.
  const across = (side: PortGroup['face']): number => groups.filter((g) => g.face === side).reduce((w, g) => w + Math.ceil(g.count / g.rows) * (PORT_SIZE[g.kind].w + 1.8) + 12, 0);
  const width = Math.ceil(Math.max(across('front'), across('rear')) + 10);
  const height = Math.max(26, ...groups.map((g) => Math.ceil(leastHeight(g)) + (g.rows > 1 ? 18 : 14)));
  return makeTemplate({ ...base, width: Math.min(1200, Math.max(size.width, width)), height: Math.max(size.height, height), depth: size.depth });
}

/** Where its sockets are. 'rear' only when every one of them is round the back. */
export function socketSide(t: Template): 'front' | 'rear' {
  const plugs = t.groups.filter((g) => g.kind !== 'usb' && g.kind !== 'console' && !takesPower(g.kind));
  return plugs.length && plugs.every((g) => g.face === 'rear') ? 'rear' : 'front';
}

/** Side of a type worth looking at: the one with its sockets, which on small boxes and battery backups is the back. Servers and storage in a rack show their drives. */
export const sideToShow = (t: Template): 'front' | 'rear' => (t.form === 'rack' && (t.kind === 'server' || t.kind === 'storage') ? 'front' : socketSide(t));
/** What is said about a type, which mentions it when the drawing is of its back. */
export const seenFrom = (side: 'front' | 'rear', about: string): string => (side === 'front' ? about : about ? `${about}, seen from the back` : 'Seen from the back');
