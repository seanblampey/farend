// What matters about a type of equipment at a glance: its ports by socket and speed, its PoE, and its size.
import { printedLabel } from '../../../shared/faceplate.ts';
import type { DeviceKind, Poe, PortGroup, PortKind, Template } from '../../../shared/schema.ts';
import { POE_WORDS, PORT_KINDS, count, speedText } from '../../../shared/words.ts';

/** 'PoE', 'PoE+' or 'PoE++'. */
export const poeName = (p: Poe): string => POE_WORDS[p].split(',')[0];

/** 443 or 43.7: tenths where they matter, never 43.650000000000006. */
export const mm = (n: number): string => (Math.round(n * 10) / 10).toLocaleString('en-AU');
const whole = (n: number): string => Math.round(n).toLocaleString('en-AU');

/** What a socket is called when its speed is known. A 10 Gb SFP slot is an SFP+ slot to everyone who buys one. */
export function socketName(kind: PortKind, speed: number | null): string {
  if (kind === 'sfp') return `${PORT_KINDS.sfp}${(speed ?? 0) >= 25_000 ? '28' : (speed ?? 0) >= 10_000 ? '+' : ''}`;
  return PORT_KINDS[kind];
}
/** '24 ports', '4 SFP+ ports', '8 power outlets'. */
export function portWords(n: number, kind: PortKind, speed: number | null): string {
  if (kind === 'rj45') return count(n, 'port');
  if (kind === 'sfp' || kind === 'qsfp' || kind === 'usb') return count(n, `${socketName(kind, speed)} port`);
  if (kind === 'outlet' || kind === 'inlet') return count(n, PORT_KINDS[kind].toLowerCase());
  return count(n, `${PORT_KINDS[kind].toLowerCase()} ${kind === 'coax' || kind === 'rj11' ? 'socket' : 'port'}`);
}

const DATA: PortKind[] = ['rj45', 'sfp', 'qsfp', 'fiber', 'coax', 'rj11'];
const total = (groups: PortGroup[]): number => groups.reduce((n, g) => n + g.count, 0);
/** The sockets that make a 48-port switch a 48-port switch. One set aside for managing it does not count, unless it is all there is. */
export function dataGroups(t: Template): PortGroup[] {
  const data = t.groups.filter((g) => DATA.includes(g.kind));
  const everyday = data.filter((g) => g.role !== 'management');
  return everyday.length ? everyday : data;
}
export const jacks = (t: Template): number => total(dataGroups(t).filter((g) => g.kind === 'rj45'));
export const slots = (t: Template): number => total(dataGroups(t).filter((g) => g.kind === 'sfp' || g.kind === 'qsfp'));
/** A patch panel only passes a cable on, so its ports have no speed, PoE or purpose of their own. */
export const passesOn = (t: Template): boolean => t.kind === 'patch-panel';
export const powered = (t: Template): number => (passesOn(t) ? 0 : total(dataGroups(t).filter((g) => g.poe !== 'none')));
/** How many ports to say it has when there is one number to say it in: its copper ones, or what there is on something like a fibre panel. SFP slots are counted by themselves. */
export const portCount = (t: Template): number => (jacks(t) || slots(t) ? jacks(t) : total(dataGroups(t)));
export const speeds = (t: Template): number[] => (passesOn(t) ? [] : dataGroups(t).map((g) => g.speed ?? 0));
export const fastest = (t: Template): number => Math.max(0, ...speeds(t));

/** Gear that hands PoE out. On anything else with one PoE port, such as a desk phone, that port is how it gets its own power. */
const GIVES = new Set<DeviceKind>(['switch', 'router', 'firewall', 'modem', 'recorder', 'other']);
const runsOn = (t: Template): boolean => !GIVES.has(t.kind) && powered(t) === 1;

function poeWords(t: Template, groups: PortGroup[]): string {
  const n = total(groups);
  const classes = (['af', 'at', 'bt'] as const).map((p) => ({ name: poeName(p), n: total(groups.filter((g) => g.poe === p)) })).filter((x) => x.n > 0);
  if (!classes.length || passesOn(t)) return '';
  if (runsOn(t) || (n === 1 && !GIVES.has(t.kind))) return `, runs on ${classes[0].name}`;
  if (n === 1) return ` with ${classes[0].name}`;
  if (classes.length === 1) return classes[0].n === n ? `, all with ${classes[0].name}` : `, ${classes[0].n} with ${classes[0].name}`;
  return `, ${classes.map((c) => `${c.n} with ${c.name}`).join(', ')}`;
}

/** Its ports in a few short lines, network sockets first: '24 ports at 1 Gb, 16 with PoE+' and '2 SFP+ ports at 10 Gb'. */
export function portLines(t: Template): string[] {
  const sorts = new Map<string, PortGroup[]>();
  const groups = [...dataGroups(t), ...t.groups.filter((g) => g.kind === 'outlet')];
  for (const kind of [...DATA, 'outlet'] as PortKind[]) {
    for (const g of groups.filter((x) => x.kind === kind)) {
      const key = `${kind} ${passesOn(t) ? '' : g.speed ?? ''}`;
      sorts.set(key, [...(sorts.get(key) ?? []), g]);
    }
  }
  return [...sorts.values()].map((same) => {
    const { kind, speed } = same[0];
    const pace = passesOn(t) || kind === 'outlet' ? '' : speedText(speed);
    return `${portWords(total(same), kind, speed)}${pace && ` at ${pace}`}${poeWords(t, same)}`;
  });
}

/** '1 unit, 285 mm deep' for gear that bolts in, '21 mm high, 70 mm deep' for everything else. */
export function sizeLine(t: Template): string {
  if (t.form === 'rack') return `${count(t.units, 'unit')}${t.width < 300 ? ', 10-inch' : ''}, ${whole(t.depth)} mm deep`;
  return `${whole(t.height)} mm high, ${whole(t.depth)} mm deep`;
}
/** Hard spaces inside each fact, so a line that has to break does it between two of them. One too long for the narrowest card may still break anywhere. */
export const inFacts = (line: string): string => line.split(', ').map((fact) => (fact.length > 24 ? fact : fact.replaceAll(' ', '\u00a0'))).join(', ');
/** With hard spaces, so a number never parts from its unit at the end of a line. */
export const sizeWords = (t: Template): string => `${mm(t.width)}\u00a0mm\u00a0wide, ${mm(t.height)}\u00a0mm\u00a0high, ${mm(t.depth)}\u00a0mm\u00a0deep`;
/** 'Bolts into a rack, 2 units high' */
export const goesWords = (t: Template): string => (t.form === 'rack' ? `Bolts into a ${t.width < 300 ? '10-inch ' : ''}rack, ${count(t.units, 'unit')} high` : FORMS[t.form].where);

export const FORMS: Record<Template['form'], { where: string; short: string }> = {
  rack: { where: 'Bolts into a rack', short: 'In a rack' },
  desktop: { where: 'Sits on a shelf or a desk', short: 'On a shelf' },
  wall: { where: 'Fixes to a wall', short: 'On a wall' },
  ceiling: { where: 'Fixes to a ceiling', short: 'On a ceiling' },
};

/** The side to show when there is only room for one: where the network plugs in, or failing that the power. Plenty of gear keeps all of it on the back, and its front would be a blank plate. */
export function facingSide(t: Template): 'front' | 'rear' {
  const main = [dataGroups(t), t.groups.filter((g) => g.kind === 'outlet'), t.groups].find((groups) => groups.length > 0) ?? [];
  return main.length > 0 && main.every((g) => g.face === 'rear') ? 'rear' : 'front';
}

/** What is printed beside the ports of a group, with runs of numbers drawn together: ['1 to 24'], ['WAN', 'LAN 1 to 4']. */
export function namesOf(g: PortGroup): string[] {
  const out: { text: string; stem: string; from: number; to: number }[] = [];
  for (let i = 0; i < g.count; i++) {
    const text = printedLabel(g, i);
    const [, stem = '', digits] = /^(.*?)(\d+)$/.exec(text) ?? [];
    const n = digits === undefined || String(Number(digits)) !== digits ? NaN : Number(digits);
    const last = out.at(-1);
    if (last && last.stem === stem && last.to + 1 === n) last.to = n;
    else out.push({ text, stem, from: n, to: n });
  }
  return out.flatMap((r) => (r.to > r.from + 1 ? [`${r.stem}${r.from} to ${r.to}`] : r.to === r.from + 1 ? [r.text, `${r.stem}${r.to}`] : [r.text]));
}

/** A group in a few words, for lists and for reading aloud: '24 network ports, 1 to 24'. */
export function groupWords(g: PortGroup): string {
  const what = g.kind === 'rj45' ? count(g.count, 'network port') : portWords(g.count, g.kind, g.speed);
  const names = namesOf(g);
  return `${what}, ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}`;
}

/** 'Ubiquiti USW-24-PoE', or just the name when it has no maker or already starts with it. */
export const fullName = (t: Pick<Template, 'maker' | 'model'>): string => (t.maker && !t.model.toLowerCase().startsWith(t.maker.toLowerCase()) ? `${t.maker} ${t.model}`.trim() : t.model);

/** What a group of ports is for, when that is worth saying. */
const FOR: Partial<Record<PortGroup['role'], string>> = { wan: 'for the internet', uplink: 'for joining another switch', management: 'for setting it up' };

/** Speed, PoE and purpose in one line: '1 Gb, PoE+, up to 30 W, for the internet'. */
export function groupAbout(t: Template, g: PortGroup): string {
  if (passesOn(t)) return '';
  const poe = g.poe === 'none' ? '' : runsOn(t) ? `runs on ${poeName(g.poe)}` : POE_WORDS[g.poe];
  return [speedText(g.speed), poe, FOR[g.role]].filter(Boolean).join(', ');
}
