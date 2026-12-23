// Which sockets on a piece of equipment a network cable goes into, how fast they are, and the number each goes by.
import { portsOf, type PortInfo } from '../faceplate.ts';
import type { PortKind, Template } from '../schema.ts';
import { printedNumber } from './port-names.ts';
import { once } from './remember.ts';

/** Sockets that take a plug-in module or a fibre rather than an everyday network plug. */
export const CAGES: PortKind[] = ['sfp', 'qsfp', 'fiber'];
export const isNetwork = (k: PortKind): boolean => k === 'rj45' || CAGES.includes(k);

/** Ports for everyday traffic, or the one for managing it on gear that has nothing else, such as a battery backup. */
export function networkPorts(t: Template): PortInfo[] {
  const all = [...portsOf(t).values()].filter((p) => isNetwork(p.kind));
  const everyday = all.filter((p) => p.group.role !== 'management');
  return everyday.length ? everyday : all;
}

/** The quickest it can go, or null when nothing says. */
export const topSpeed = (t: Template): number | null => Math.max(0, ...networkPorts(t).map((p) => p.group.speed ?? 0)) || null;

/** The number each socket goes by, by port id: 9 for '9', '9S' and 'SFP 9'. Cages worded from one, such as 'SFP 1', are only counting themselves. */
export const numbersOn = once((t: Template): Map<string, number> => {
  const numbers = new Map<string, number>();
  const worded = new Map<string, number>();
  for (const p of portsOf(t).values()) {
    if (!isNetwork(p.kind) || p.group.role === 'management') continue;
    const n = printedNumber(p.label);
    const words = CAGES.includes(p.kind) && /[\s+](\d+)$/.exec(p.label.trim());
    if (n !== null) numbers.set(p.id, n);
    else if (words) worded.set(p.id, Number(words[1]));
  }
  return Math.min(...worded.values()) > 1 ? new Map([...numbers, ...worded]) : numbers;
});

/** Sockets that share one port, such as 25 and 25F, each to the other. Only one of a pair works at a time. */
export const twinsOf = once((t: Template): Map<string, string> => {
  const all = [...numbersOn(t)].map(([id, n]) => ({ id, n, isJack: portsOf(t).get(id)?.kind === 'rj45' }));
  const twins = new Map<string, string>();
  for (const jack of all.filter((x) => x.isJack)) {
    const cage = all.find((x) => !x.isJack && x.n === jack.n && !twins.has(x.id));
    if (cage) twins.set(jack.id, cage.id).set(cage.id, jack.id);
  }
  return twins;
});
