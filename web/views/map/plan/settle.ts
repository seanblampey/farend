// Decides how far across each stack stands, and where along the gear above each lead leaves.
import { riserWidth, type Ends, type Field, type Shifts } from './field.ts';
import { spreadExits, type Aim } from './lanes.ts';

/** For each stack: where its riser starts, where what it holds starts, and where it ends. */
export type Place = { track: Map<string, number>[]; content: number[]; left: number[]; right: number[] };
export type Settled = { place: Place; exits: Map<string, number>[]; moved: number; shifts: Shifts; cost: number };

/** A map no bigger than this fits an ordinary window at its natural size, so there is nothing to gain by squeezing it. */
const ROOMY = 740;
const FURTHEST_PUSH = 720;
/** Small steps sideways look like mistakes, so straightening them is always worth it. */
const NUDGE = 48;
/** How much better a new way has to be before anything already on the map moves for it. */
const LOYAL = 0.12;

/** `off` are stacks to stand half a step to one side, where their leads cannot land on any that come down from above. */
export function settle(f: Field, ends: Ends, off: Set<number>): Settled {
  const { pitch } = f;
  const lastTop = f.tops.at(-1);

  const put = (start: number, pushed: number[] = []): Place => {
    const p: Place = { track: ends.risers.map(() => new Map()), content: [], left: [], right: [] };
    let x = start;
    ends.risers.forEach((riser, s) => {
      x += pushed[s] ?? 0;
      p.left[s] = (riser.length ? Math.ceil(x / pitch) * pitch : x) + (off.has(s) ? pitch / 2 : 0);
      riser.forEach((lead, i) => p.track[s].set(lead, p.left[s] + i * pitch));
      p.content[s] = p.left[s] + riserWidth(riser.length, pitch);
      p.right[s] = p.content[s] + Math.max(0, ...(f.stacks[s] ?? []).map((b) => b.w));
      x = p.right[s] + f.gutter;
    });
    return p;
  };

  /** Where the leads leave the gear above, in the order of where they are going. One with nowhere to go in here leaves by the left edge. */
  const exitsFor = (p: Place, moved: number): { exits: Map<string, number>; aims: Aim[] }[] => f.tops.map((t, i) => {
    const aims = t.leads.map((lead, n): Aim => {
      const s = ends.through.get(lead) ?? ends.docks.get(lead)?.[0].stack;
      const x = s == null ? undefined : p.track[s].get(lead);
      const other = (ends.tops.get(lead) as number[]).find((k) => k !== i);
      return { lead, x: x ?? (other != null ? (f.tops[other].from + f.tops[other].to) / 2 : n - 1e6), straight: x != null };
    }).sort((a, b) => a.x - b.x);
    const by = t === lastTop ? moved : 0;
    return { aims, exits: t.fixed ?? spreadExits(aims, t.from + by, t.to + by, pitch) };
  });

  /** How it would all come out, near enough to choose between two ways of doing it. */
  const costOf = (p: Place, moved: number): number => {
    const runs = exitsFor(p, moved).flatMap(({ aims, exits }) => aims.map((x) => [Math.max(0, x.x), exits.get(x.lead) as number])).filter(([a, b]) => a !== b);
    const tall = Math.max(0, ...ends.heights.map((h, s) => h + runs.filter(([a, b]) => Math.min(a, b) < p.right[s] && Math.max(a, b) > p.left[s] - pitch).length * pitch));
    const wide = Math.max(p.right.at(-1) ?? 0, (lastTop?.to ?? 0) + moved);
    const sideways = runs.reduce((sum, [a, b]) => sum + Math.abs(a - b), 0) / Math.max(1, ends.docks.size);
    return Math.max(tall + (f.fit?.above ?? 0), wide / (f.fit?.aspect ?? 1.6), ROOMY) + wide / 12 + sideways / 4 + runs.length + moved / 8;
  };

  let start = f.indent;
  let place = put(start);
  if (f.under) {
    const right = place.right.at(-1) ?? 0;
    const slide = Math.floor(Math.min(f.under.x - (right + start) / 2, f.under.most - right) / pitch) * pitch;
    if (slide > 0) { start += slide; place = put(start); }
  }
  let cost = 0;
  let moved = 0;
  const shifted: string[] = [];
  if (f.fit && lastTop) {
    const [wasShifted, wasMoved] = f.fit.was ?? [];
    cost = costOf(place, 0);
    const pushed: number[] = [];
    // Leads that leave by the left edge take up the first places on the gear above.
    const before = f.tops.map((t) => t.leads.filter((x) => !ends.docks.has(x) && !ends.through.has(x)).length);
    ends.risers.forEach((riser, s) => {
      const owners = riser.map((lead) => ends.tops.get(lead)?.[0]).filter((i) => i != null);
      const owner = owners.at(-1);
      if (owner != null) {
        // Far enough across that these leads drop straight down, clear of the ones that turn off to the left.
        const settled = f.tops[owner].fixed?.get(riser[0]);
        const need = settled ?? Math.ceil(f.tops[owner].from / pitch) * pitch + (before[owner] + 1) * pitch;
        const by = settled == null ? Math.ceil((need - place.left[s]) / pitch) * pitch : need - place.left[s];
        if (by > 0 && by <= FURTHEST_PUSH) {
          pushed[s] = by;
          const next = put(start, pushed);
          const c = costOf(next, 0);
          const was = wasShifted?.[s];
          if (by <= NUDGE || c < cost * (was === 'yes' ? 1 + LOYAL : was === 'no' ? 1 - LOYAL : 1) - 1) { cost = c; place = next; } else pushed[s] = 0;
        }
      }
      shifted[s] = pushed[s] ? 'yes' : 'no';
      for (const i of owners) before[i]++;
    });
    if (lastTop.give && lastTop.leads.length <= 300) {
      const loyal = (by: number): number => (wasMoved && Math.abs(Number(wasMoved[0]) - by) <= pitch ? 1 - LOYAL : 1);
      let best = cost * loyal(0);
      for (let by = pitch; by <= lastTop.give; by += pitch) { const c = costOf(place, by); if (c * loyal(by) < best - 1) { cost = c; best = c * loyal(by); moved = by; } }
    }
  }
  return { place, exits: exitsFor(place, moved).map((x) => x.exits), moved, shifts: [shifted, [String(moved)]], cost };
}
