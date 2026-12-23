// Shares blocks out between side by side stacks, in order, so the whole thing comes out about the shape of a screen.
import { riserWidth } from './field.ts';
import type { Block } from './parts.ts';

export type Packing = {
  gap: number;
  gutter: number;
  pitch: number;
  /** Width to height to aim for. */
  aspect: number;
  /** Height already taken above the stacks, and the least width that is used anyway. */
  above?: number;
  least?: number;
  /** No more stacks than this. */
  most?: number;
  /** Rather side by side than one above the other, when either would fit. */
  low?: boolean;
  /** The keys that were in each stack last time. */
  keep?: string[][];
};

export const heightOf = (stack: Block[], gap: number): number => stack.reduce((sum, b) => sum + b.h + gap, -gap);

export function pack(blocks: Block[], p: Packing): Block[][] {
  if (blocks.length < 2 || p.most === 1) return blocks.length ? [blocks] : [];
  const cost = (stacks: Block[][]): number => {
    const width = stacks.reduce((sum, stack) => sum + riserWidth(new Set(stack.flatMap((b) => b.docks.map((d) => d.lead))).size, p.pitch) + Math.max(...stack.map((b) => b.w)) + p.gutter, -p.gutter);
    const high = Math.max(...stacks.map((x) => heightOf(x, p.gap)));
    return Math.max(Math.max(width, p.least ?? 0) / p.aspect, (p.above ?? 0) + high) + (p.low ? high / 5 : 0);
  };
  const tallest = Math.max(...blocks.map((b) => b.h));
  const total = heightOf(blocks, p.gap);
  let best: { stacks: Block[][]; cost: number } | null = null;
  const most = Math.min(p.most ?? 60, fill(blocks, tallest, p.gap).length);
  for (let n = 1; n <= most; n++) {
    let [lo, hi] = [tallest, total];
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fill(blocks, mid, p.gap).length <= n) hi = mid; else lo = mid; }
    const stacks = fill(blocks, fill(blocks, lo, p.gap).length <= n ? lo : hi, p.gap);
    const c = cost(stacks);
    if (!best || c < best.cost - 0.5) best = { stacks, cost: c };
  }
  const chosen = best as { stacks: Block[][]; cost: number };
  const kept = p.keep && asBefore(blocks, p.keep);
  // A small change is not worth moving everything for.
  return kept && kept.length <= most && cost(kept) < chosen.cost * 1.3 + 60 ? kept : chosen.stacks;
}

/** Goes down to the next stack whenever this one is full. */
function fill(blocks: Block[], limit: number, gap: number): Block[][] {
  const stacks: Block[][] = [];
  let h = Infinity;
  /** What everything in this stack hangs from. Something with no leads into it can go with anything. */
  let from: string | undefined | null = null;
  for (const b of blocks) {
    if (h + gap + b.h > limit || (from !== null && b.docks.length && b.from !== from)) { stacks.push([b]); h = b.h; from = null; } else { stacks[stacks.length - 1].push(b); h += gap + b.h; }
    if (b.docks.length) from = b.from;
  }
  return stacks;
}

/** Everything back in the stack it was in, with anything new beside its neighbour. null when the order has changed too much for that. */
function asBefore(blocks: Block[], keep: string[][]): Block[][] | null {
  const was = new Map(keep.flatMap((keys, i) => keys.map((k) => [k, i] as const)));
  const stacks: Block[][] = keep.map(() => []);
  let last = Math.max(0, was.get(blocks.find((b) => was.has(b.key))?.key ?? '') ?? 0);
  for (const b of blocks) {
    const i = was.get(b.key) ?? last;
    if (i < last || (b.docks.length && stacks[i].some((x) => x.docks.length && x.from !== b.from))) return null;
    stacks[i].push(b);
    last = i;
  }
  return stacks.filter((x) => x.length);
}
