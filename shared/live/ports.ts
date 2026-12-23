// Lines up a switch's own list of ports with the ports printed on the equipment.
import { portsOf, type PortInfo } from '../faceplate.ts';
import type { PortKind, SwitchPort, SwitchView, Template } from '../schema.ts';
import { CAGES, isNetwork, numbersOn } from './equipment.ts';
import { isManagement, isUnreal, printedNumber, readPortName, type PortName } from './port-names.ts';
import { once } from './remember.ts';

/** One port as the switch lists it. `nth` is its place counting from one, however the switch counts. */
type Entry = { port: SwitchPort; name: PortName | null; nth: number | null; series: string };
type Put = (hole: PortInfo | undefined, port: SwitchPort) => void;

const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9+]/g, '');
/** What is printed 'X0/LAN' is X0 to the firewall itself, and 'F1' can be PortF1. */
const isCalled = (name: string, label: string): boolean =>
  [plain(name), plain(name).replace(/^port/, '')].some((n) => n !== '' && (n === plain(label) || n === plain(label.split('/')[0])));

/** The switch gave it a number no other port has, so what it is called does not matter. */
const hasOwnNumber = (view: SwitchView, p: SwitchPort): boolean => !!p.number && view.ports.every((o) => o === p || o.number !== p.number);
const isForManaging = (view: SwitchView, p: SwitchPort): boolean => isManagement(p.name) && !hasOwnNumber(view, p);

function entriesOf(view: SwitchView, holes: number): Entry[] {
  const ports = view.ports.filter((p) => isNetwork(p.kind) && !(p.number === null && isUnreal(p.name)) && !isForManaging(view, p));
  const names = new Map(ports.map((p) => [p, readPortName(p.name)]));
  const zeroes = new Set([...names.values()].flatMap((n) => (n && (n.fromZero || n.n === 0) ? [n.series] : [])));
  const all = ports.map((port) => {
    const name = names.get(port) ?? null;
    // People rename ports, so a name only counts when it agrees with the number the switch gave.
    const agrees = name && (port.number === null || port.number === name.n || (port.number === name.n + 1 && zeroes.has(name.series)));
    return { port, name: agrees ? name : null };
  });
  // A stack answers as one switch. This is one box, so take the member that fits it best.
  const sizes = new Map<number, number>();
  for (const e of all) if (e.name) sizes.set(e.name.unit, (sizes.get(e.name.unit) ?? 0) + 1);
  const unit = [...sizes].sort(([a, x], [b, y]) => Math.abs(x - holes) - Math.abs(y - holes) || a - b)[0]?.[0];
  const mine = all.filter((e) => !e.name || e.name.unit === unit);
  if (mine.some((e) => !e.name && e.port.number === 0)) zeroes.add('');
  return mine.map(({ port, name }) => {
    const series = name?.series ?? '';
    const n = name?.n ?? port.number;
    return { port, name, series, nth: n === null ? null : n + (zeroes.has(series) ? 1 : 0) };
  // On a switch whose ports are called something else, eth0 is the socket for managing it.
  }).filter((e, _, list) => e.port.name.trim().toLowerCase() !== 'eth0' || hasOwnNumber(view, e.port) || list.every((x) => x.series === e.series));
}

function lineUp(t: Template, view: SwitchView): Map<string, SwitchPort> {
  const found = new Map<string, SwitchPort>();
  const used = new Set<SwitchPort>();
  const put: Put = (hole, port) => {
    if (!hole || found.has(hole.id) || used.has(port)) return;
    found.set(hole.id, port);
    used.add(port);
  };
  const holes = [...portsOf(t).values()].filter((h) => isNetwork(h.kind));
  const copper = holes.filter((h) => h.kind === 'rj45' && h.group.role !== 'management');
  const cages = countingUp(holes.filter((h) => h.kind !== 'rj45'));
  const entries = entriesOf(view, holes.length);
  const free = (list: PortInfo[]): PortInfo[] => list.filter((h) => !found.has(h.id));
  const left = (list: Entry[]): Entry[] => list.filter((e) => !used.has(e.port));

  const numbers = numbersOn(t);
  const printsZero = copper.some((h) => numbers.get(h.id) === 0);
  const [copperAt, cageAt] = [copper, cages].map((list) => {
    const shift = printsZero || list.some((h) => numbers.get(h.id) === 0) ? 1 : 0; // so that both sides count from one
    const at = new Map<number, PortInfo>();
    for (const h of list) { const n = numbers.get(h.id); if (n !== undefined && !at.has(n + shift)) at.set(n + shift, h); }
    return at;
  });
  const top = Math.max(0, ...copperAt.keys());

  // Most of the ports on the front belong to one series, and that is the one with numbers printed beside it.
  const saysCopper = (e: Entry): boolean => e.port.kind === 'rj45';
  const everyday = entries.some(saysCopper) ? entries.filter(saysCopper) : entries;
  const seriesSize = new Map<string, number>();
  for (const e of everyday) seriesSize.set(e.series, (seriesSize.get(e.series) ?? 0) + 1);
  const size = (e: Entry): number => seriesSize.get(e.series) ?? 0;
  const bySize = (a: Entry, b: Entry): number => size(b) - size(a) || Number(b.port.up) - Number(a.port.up) || a.port.index - b.port.index;
  const main = [...everyday].sort(bySize)[0];
  const isMain = (e: Entry): boolean => e.series === main?.series;

  // With nothing better to go by, a scan takes the last few ports to be plug-in ones. The drawing knows better when that makes more of them than there are
  // cages. When a jack and a cage share a port, calling every such port a plug-in one only says where it sits, and most people use the jack.
  const jackFor = (e: Entry): PortInfo | undefined => (e.nth === null ? undefined : copperAt.get(e.nth));
  const cageFor = (e: Entry): PortInfo | undefined => (e.nth === null ? undefined : cageAt.get(e.nth));
  const isTooMany = entries.length - entries.filter(saysCopper).length > cages.length;
  const tellsSharedApart = entries.some((e) => isMain(e) && saysCopper(e) && jackFor(e) && cageFor(e));
  const isCopper = (e: Entry): boolean => saysCopper(e) || (isMain(e) && jackFor(e) !== undefined && (cageFor(e) ? !tellsSharedApart && !e.name?.fast : isTooMany));
  const copperEntries = entries.filter(isCopper).sort(bySize);

  // 1. Ports with words on them, such as 'WAN 2' or 'SFP+ 1', when the switch uses the same words. What kind it says they are is less sure.
  for (const isAlike of [true, false]) for (const h of holes.filter((x) => printedNumber(x.label) === null)) {
    const same = left(entries).filter((e) => (!isAlike || isCopper(e) === (h.kind === 'rj45')) && isCalled(e.port.name, h.label) && !(jackFor(e) && hasOwnNumber(view, e.port)));
    if (same.length === 1) put(h, same[0].port);
  }

  // 2. Copper by printed number. Ports named as something faster belong in the cages, if there are any and the copper is not that fast.
  const isForCage = (e: Entry): boolean => e.name?.fast === true && cages.length > 0 && !copper.some((h) => (h.group.speed ?? 0) >= 10_000);
  for (const e of copperEntries) if (!isForCage(e)) put(jackFor(e), e.port);
  // A number that is only on a cage means that cage, whatever kind the switch says it is.
  for (const e of left(entries)) if (isMain(e) && !jackFor(e)) put(cageFor(e), e.port);

  // 3. Plug-in ports in order, each kind among its own. Entries of a kind the equipment does not have are left out.
  const viewTop = Math.max(0, ...copperEntries.map((e) => e.nth ?? 0));
  const kindOf = (e: Entry): PortKind => (e.port.kind === 'fiber' && !cages.some((h) => h.kind === 'fiber') ? 'sfp' : e.port.kind);
  const inOrder = (list: PortInfo[], from: Entry[], after: number[]): void => placeInOrder(free(list), from, { copperTop: top, after, cageFor }, put);
  let before = 0;
  for (const kind of CAGES) {
    const mine = cages.filter((h) => h.kind === kind);
    inOrder(mine, left(entries).filter((e) => kindOf(e) === kind), [top + before, viewTop + before, top, viewTop]);
    before += mine.length;
  }

  // 4. Copper that is not simply numbered: an uplink after the last number, a second group that starts again from one, or a router's WAN and LAN ports.
  const numbered = new Set(copperAt.values());
  const extra = free(copper.filter((h) => !numbered.has(h)));
  const spare = left(copperEntries).filter((e) => !isForCage(e)).sort((a, b) => a.port.index - b.port.index);
  if (!numbered.size && spare.length === extra.length) spare.forEach((e, i) => put(extra[i], e.port));
  for (const e of spare) {
    if (e.nth === null || !numbered.size) continue;
    if (e.nth > top) put(extra[e.nth - top - 1], e.port);
    else if (!isMain(e)) put(extra[e.nth - 1], e.port);
  }

  // 5. Many switches can't say which ports are plug-in ones. Then the ones that don't fit the copper must be.
  if (entries.every(saysCopper)) {
    const isUplink = (e: Entry): boolean => !isMain(e) && (slotOf(e) !== slotOf(main) || (e.port.maxSpeed ?? 0) > (main?.port.maxSpeed ?? 0));
    inOrder(cages, left(copperEntries).filter((e) => isForCage(e) || (e.nth ?? 0) > top || isUplink(e)), [top, viewTop]);
  }
  // 6. Quick copper ports that turned out not to be for the cages.
  for (const e of left(copperEntries)) put(jackFor(e), e.port);

  const forManaging = view.ports.filter((p) => isForManaging(view, p));
  if (forManaging.length === 1) put(holes.find((h) => h.group.role === 'management' && h.kind === 'rj45'), forManaging[0]);
  return found;
}

/** Which module of the switch it is on: '1/0' for 'Gi1/0/17'. */
const slotOf = (e: Entry | undefined): string => e?.name?.series.replace(/^\D*/, '') ?? '';

/** Each row of cages in the order its numbers go up, as some are drawn from right to left. */
function countingUp(cages: PortInfo[]): PortInfo[] {
  const rows = [...new Set(cages.map((h) => h.group))];
  const place = (h: PortInfo): number => rows.indexOf(h.group) * 1000 + Number(/\d+$/.exec(h.label.trim())?.[0] ?? 0);
  return [...cages].sort((a, b) => place(a) - place(b));
}

type Numbering = { copperTop: number; /** How many ports could come before these, best guess first. */ after: number[]; /** The cage with its number printed on it. */ cageFor: (e: Entry) => PortInfo | undefined };

/** Switches number plug-in ports on from the copper ones, or from one again, or (combo ports) the same as the last few copper ones. */
function placeInOrder(holes: PortInfo[], all: Entry[], { copperTop, after, cageFor }: Numbering, put: Put): void {
  if (!holes.length || !all.length) return;
  const exact = all.filter((e) => holes.includes(cageFor(e) as PortInfo));
  if (exact.length) { for (const e of exact) put(cageFor(e), e.port); return; }
  const list = new Set(holes.map((h) => h.group)).size > 1 ? all : withoutAliases(all, holes[0].group.speed);
  if (list.length === holes.length) {
    const starts = new Map<string, number>();
    for (const e of list) starts.set(e.series, Math.min(starts.get(e.series) ?? Infinity, e.port.index));
    const at = (e: Entry): number => starts.get(e.series) ?? 0;
    [...list].sort((a, b) => at(a) - at(b) || (a.nth ?? 0) - (b.nth ?? 0) || a.port.index - b.port.index).forEach((e, i) => put(holes[i], e.port));
    return;
  }
  const numbered = list.filter((e): e is Entry & { nth: number } => e.nth !== null);
  const starts = Math.max(...numbered.map((e) => e.nth)) <= copperTop ? [copperTop - holes.length, 0, ...after] : [...after, 0];
  const fits = (start: number): number => numbered.filter((e) => e.nth > start && e.nth <= start + holes.length).length;
  const best = starts.reduce((a, b) => (fits(b) > fits(a) ? b : a), starts[0]);
  for (const e of numbered) put(holes[e.nth - best - 1], e.port);
}

/** Some switches list one cage several times, as 'Gi1/1/1' and as 'Te1/1/1'. Keep whichever is in use, or the best fit. */
function withoutAliases(all: Entry[], speed: number | null): Entry[] {
  const best = new Map<string | SwitchPort, Entry>();
  const score = (e: Entry): number => (e.port.up ? 4 : 0) + (speed !== null && e.port.maxSpeed === speed ? 2 : 0) + (e.name?.fast ? 1 : 0);
  for (const e of all) {
    const key = slotOf(e) && e.nth !== null ? `${slotOf(e)}/${e.nth}` : e.port;
    const rival = best.get(key);
    if (!rival || score(e) > score(rival)) best.set(key, e);
  }
  return [...best.values()];
}

const forDrawing = once((t: Template) => once((view: SwitchView) => lineUp(t, view)));

/** Lines up a switch's own list of ports with the ports printed on the equipment: portId to SwitchPort. */
export const matchPorts = (template: Template, view: SwitchView): Map<string, SwitchPort> => forDrawing(template)(view);

/** The printed port that something means when it says it is using 'Gi0/1' or 'eth0'. null when that can't be told. */
export function portCalled(template: Template, name: string, kind: PortKind): string | null {
  if (!name.trim()) return null;
  const port: SwitchPort = { index: 0, name, alias: '', number: null, kind, up: true, enabled: true, speed: null, maxSpeed: null, watts: null, poe: 'none', vlan: '', macs: [], neighbour: null, errors: null };
  return [...lineUp(template, { hostKey: 'far-end', name: '', maker: '', model: '', serial: '', firmware: '', source: 'snmp', ports: [port] }).keys()][0] ?? null;
}
