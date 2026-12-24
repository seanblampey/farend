// Sorts what is worth a look into groups, and turns a yes to many findings into one change.
import { suggestions, type Suggestion } from '../../../../shared/live.ts';
import { OpError, applyOps } from '../../../../shared/ops.ts';
import type { DeviceKind, Op, Site, SiteLive, Template } from '../../../../shared/schema.ts';
import { DEVICE_KINDS, count } from '../../../../shared/words.ts';

export type GroupId = 'fault' | 'new' | 'look' | 'tidy';
export type Group = { id: GroupId; items: Suggestion[] };

const isNew = (s: Suggestion): boolean => s.kind === 'new-device' || s.kind === 'new-cable';
const groupOf = (s: Suggestion): GroupId => (s.tone === 'fault' ? 'fault' : isNew(s) ? 'new' : s.tone);

/** That nothing answered at all is said in big letters beside the scan, so it isn't repeated in the list. */
const isAboutScan = (s: Suggestion): boolean => s.kind === 'quiet' && s.about.type === 'site';

/** What is broken comes first, then what is missing, then what needs checking, then the small stuff. Empty groups are left out. */
export function groupWorth(list: Suggestion[]): Group[] {
  return (['fault', 'new', 'look', 'tidy'] as const).map((id) => ({ id, items: list.filter((s) => groupOf(s) === id && !isAboutScan(s)) })).filter((g) => g.items.length > 0);
}

/** The kind of device a finding would add, for sorting a long list into short ones. null for a cable by itself. */
function kindAdded(s: Suggestion): DeviceKind | null {
  const add = s.ops.find((o) => o.op === 'device.add');
  return add ? add.device.kind : null;
}

export type KindGroup = { kind: DeviceKind | null; name: string; items: Suggestion[] };
/** New things by kind, in the order Farend always lists kinds: what runs the network first, then what hangs off it. */
export function byKind(items: Suggestion[]): KindGroup[] {
  const groups = new Map<DeviceKind | null, Suggestion[]>();
  for (const s of items) groups.set(kindAdded(s), [...(groups.get(kindAdded(s)) ?? []), s]);
  const order: (DeviceKind | null)[] = [...(Object.keys(DEVICE_KINDS) as DeviceKind[]), null];
  return order.flatMap((kind) => { const found = groups.get(kind); return found ? [{ kind, name: kind ? DEVICE_KINDS[kind].many : 'Cables', items: found }] : []; });
}

const MOST_OPS = 5000; // what one change can hold
const ROUNDS = 4;

type BulkPlan = { ops: Op[]; devices: number; cables: number; /** Findings that no longer fit, or didn't fit in one change. */ left: number };

const isSame = (a: Template | undefined, b: Template): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * One change that says yes to all of these. Every finding was worked out by itself, so two of them can want the same socket or bring
 * the same drawing of a device: repeats are dropped, and one that no longer fits is left for another time instead of spoiling the rest.
 * A drawing can also change for a moment while cables cross over to it. Both of those stay, because the second one puts it right.
 */
export function planAll(site: Site, live: SiteLive, chosen: Suggestion[], shown: Suggestion[] = chosen): BulkPlan {
  const ops: Op[] = [];
  let at = site;
  let left = 0;
  const take = (list: Suggestion[]): void => {
    let batch = list.filter((s) => s.ops.length > 0);
    while (batch.length) {
      const owners: number[] = [];
      const drawn = new Map(Object.entries(at.templates));
      const next = batch.flatMap((s, i) => s.ops.filter((o) => {
        if (o.op === 'template.put' && isSame(drawn.get(o.template.id), o.template)) return false;
        if (o.op === 'template.put') drawn.set(o.template.id, o.template);
        owners.push(i);
        return true;
      }));
      const room = MOST_OPS - ops.length;
      if (next.length > room) { const fits = owners[room]; left += batch.length - fits; batch = batch.slice(0, fits); continue; }
      try {
        at = applyOps(at, next).site;
        ops.push(...next);
        return;
      } catch (e) {
        if (!(e instanceof OpError)) throw e;
        left++;
        batch = batch.filter((_, i) => i !== owners[e.index]);
      }
    }
  };
  take(chosen);
  // Once a switch is in the record, Farend can tell which cables run to it. Those belong to the same yes.
  const seen = new Set(shown.map((s) => s.id));
  if (chosen.some((s) => s.kind === 'new-device')) {
    for (let round = 0; round < ROUNDS && ops.length < MOST_OPS; round++) {
      const more = suggestions(at, live).filter((s) => s.kind === 'new-cable' && s.confidence !== 'guess' && !seen.has(s.id));
      if (!more.length) break;
      for (const s of more) seen.add(s.id);
      take(more);
    }
  }
  return { ops, devices: ops.filter((o) => o.op === 'device.add').length, cables: ops.filter((o) => o.op === 'cable.add').length, left };
}

type Amounts = Pick<BulkPlan, 'devices' | 'cables'>;
/** '41 devices and 28 cables', leaving out whichever there are none of. */
export const amounts = ({ devices, cables }: Amounts): string => [devices > 0 && count(devices, 'device'), cables > 0 && count(cables, 'cable')].filter(Boolean).join(' and ');
/** 'Added 41 devices and 28 cables to the record' */
export const addedWords = (plan: Amounts): string => (plan.devices || plan.cables ? `Added ${amounts(plan)} to the record` : 'Record updated');

/** 'Add both to the record', 'Add all 12 to the record', or 'Add 9 to the record' when some were left out. */
export function addWords(chosen: number, all: number): string {
  const which = chosen === 0 ? '' : chosen < all ? ` ${chosen.toLocaleString('en-AU')}` : all === 1 ? ' it' : all === 2 ? ' both' : ` all ${all.toLocaleString('en-AU')}`;
  return `Add${which} to the record`;
}
