// Damaged and invented packets for testing everything that reads bytes from a network. The same ones every time.

/** A small repeatable source of chance, so a failure can be seen again. */
export function dice(seed: number): (below: number) => number {
  let s = seed >>> 0;
  return (below) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

/** Good packets cut short at every length, then damaged at random, then pure noise. */
export function* damaged(good: Buffer[], seed = 7, rounds = 3000): Generator<Buffer> {
  const roll = dice(seed);
  for (const g of good) for (let n = 0; n <= Math.min(g.length, 600); n++) yield g.subarray(0, n);
  for (let i = 0; i < rounds; i++) {
    const copy = Buffer.from(good[roll(good.length)]);
    for (let n = 1 + roll(6); n > 0 && copy.length; n--) copy[roll(copy.length)] = [0, 0xff, 0xc0, roll(256)][roll(4)];
    yield roll(3) ? copy : Buffer.concat([copy, copy.subarray(roll(copy.length + 1))]);
  }
  for (let i = 0; i < rounds; i++) yield Buffer.from(Array.from({ length: roll(200) }, () => roll(256)));
}
