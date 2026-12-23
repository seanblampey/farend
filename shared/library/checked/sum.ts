// Sums up what is on a model in one line, to hold against what was typed in from its maker's page.
import type { PortGroup, PortKind, Template } from '../../schema.ts';

const ORDER: PortKind[] = ['rj45', 'sfp', 'qsfp', 'fiber', 'coax', 'rj11', 'console', 'usb', 'outlet', 'inlet', 'dc'];
const NETWORK = new Set<PortKind>(['rj45', 'sfp', 'qsfp', 'fiber']);
const speed = (g: PortGroup): string => (!NETWORK.has(g.kind) ? '' : g.speed === null ? ' any speed' : g.speed >= 1000 ? ` ${g.speed / 1000}G` : ` ${g.speed}M`);
const job = (g: PortGroup): string => (NETWORK.has(g.kind) && (g.role === 'management' || g.role === 'wan') ? ` ${g.role}` : '');

/** Such as '24 rj45 1G, 1 rj45 1G management, 2 sfp 10G, 1 console, 1 inlet, PoE 16 at 8 bt'. Slowest first, and network ports before the rest. */
export function sumUp(t: Template): string {
  const sums = new Map<string, number>();
  const sorted = [...t.groups].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || job(a).localeCompare(job(b)) || (a.speed ?? 0) - (b.speed ?? 0));
  for (const g of sorted) { const what = `${g.kind}${speed(g)}${job(g)}`; sums.set(what, (sums.get(what) ?? 0) + g.count); }
  const poe = (['af', 'at', 'bt'] as const).flatMap((class_) => {
    const n = t.groups.reduce((sum, g) => sum + (g.poe === class_ ? g.count : 0), 0);
    return n ? [`${n} ${class_}`] : [];
  });
  return [...[...sums].map(([what, n]) => `${n} ${what}`), ...(poe.length ? [`PoE ${poe.join(' ')}`] : [])].join(', ') || 'nothing';
}
