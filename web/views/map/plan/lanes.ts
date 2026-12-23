// Which line of the tray each lead runs on, and where it leaves the gear above.

export type Aim = { lead: string; /** Where it is heading. */ x: number; /** Something to drop straight down to. */ straight: boolean };

/**
 * Where along a bottom edge each lead leaves, given where they are heading in order. Those with their riser right underneath go straight down; the rest
 * bunch up at the end nearest to where they are going, half a step off the risers so that no two leads can ever run down the same line.
 */
export function spreadExits(aims: Aim[], from: number, to: number, pitch: number): Map<string, number> {
  const lo = Math.ceil(from / pitch) * pitch + pitch / 2;
  const hi = Math.floor(to / pitch) * pitch - pitch / 2;
  let a = 0;
  let b = aims.length;
  while (a < b && !(aims[a].straight && aims[a].x >= lo + a * pitch)) a++;
  while (b > a && !(aims[b - 1].straight && aims[b - 1].x <= hi - (aims.length - b) * pitch)) b--;
  // With nothing going straight down, the leads split where they turn: left for the left, right for the right.
  if (a === b || aims.slice(a, b).some((x) => !x.straight)) a = b = aims.filter((x) => x.x < (from + to) / 2).length;
  return new Map(aims.map((x, i) => [x.lead, i < a ? lo + i * pitch : i >= b ? hi - (aims.length - 1 - i) * pitch : x.x]));
}

export type Lane = {
  lead: string;
  /** From left to right. */
  l: number;
  r: number;
  /** Where it comes in from above, and where it goes on below. */
  ups: number[];
  downs: number[];
  /** Counted from the top of the tray. */
  level: number;
};

/** Would q run down on top of p, if p were laid above it? */
const onTop = (p: Lane, q: Lane): boolean => p.downs.some((x) => q.ups.some((up) => Math.abs(up - x) < 2.5));

/** How often two leads cross when p is laid above q. Lying on top of each other is far worse than crossing. */
const crossings = (p: Lane, q: Lane): number => {
  let n = onTop(p, q) ? 1000 : 0;
  for (const x of p.downs) if (x > q.l && x < q.r) n++;
  for (const x of q.ups) if (x > p.l && x < p.r) n++;
  return n;
};

/** Leads that no order could keep from lying on top of another. */
export const clashes = (order: Lane[]): Lane[] => order.filter((p, i) => order.some((q, k) => k > i && onTop(p, q)));

/** Puts the lanes in order from the top down, then drops each as high as it will go. */
export function putInOrder(lanes: Lane[], pitch: number): Lane[] {
  const facing = lanes.filter((x) => x.ups.length === 1 && x.downs.length < 2).sort((a, b) => a.ups[0] - b.ups[0] || a.lead.localeCompare(b.lead));
  const goal = (x: Lane): number => x.downs[0] ?? 0;
  const tidy = new Set(risingRun(facing.map(goal)).map((i) => facing[i]));
  const order = [
    ...facing.filter((x) => tidy.has(x) && goal(x) < x.ups[0]),
    ...facing.filter((x) => tidy.has(x) && goal(x) >= x.ups[0]).reverse(),
  ];
  const rest = lanes.filter((x) => !tidy.has(x)).sort((a, b) => b.ups.length - a.ups.length || a.l - b.l || a.r - b.r || a.lead.localeCompare(b.lead));
  for (const q of rest) {
    let cost = order.reduce((sum, p) => sum + crossings(q, p), 0);
    let best = { cost, i: 0 };
    order.forEach((p, i) => {
      cost += crossings(p, q) - crossings(q, p);
      if (cost < best.cost || (cost === best.cost && !q.ups.length)) best = { cost, i: i + 1 };
    });
    order.splice(best.i, 0, q);
  }
  order.forEach((q, i) => {
    q.level = 0;
    for (let j = 0; j < i; j++) { const p = order[j]; if (p.level >= q.level && p.l < q.r + pitch && q.l < p.r + pitch) q.level = p.level + 1; }
  });
  return order;
}

/** The longest run of numbers that never goes down, as positions in the list. */
export function risingRun(list: number[]): number[] {
  const tails: number[] = [];
  const before: number[] = [];
  list.forEach((x, i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (list[tails[mid]] <= x) lo = mid + 1; else hi = mid; }
    before[i] = lo ? tails[lo - 1] : -1;
    tails[lo] = i;
  });
  const out: number[] = [];
  for (let i = tails.at(-1) ?? -1; i >= 0; i = before[i]) out.push(i);
  return out.reverse();
}
