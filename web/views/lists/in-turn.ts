// Many rows can want something at once. These make them wait their turn, so forty sites don't mean forty requests or one long freeze.

/** Runs only so many at a time. Work that is no longer wanted when its turn comes is skipped. */
export function turns(most: number) {
  let busy = 0;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>, wanted: () => boolean = () => true): Promise<T | null> => {
    if (busy >= most) await new Promise<void>((go) => { waiting.push(go); });
    if (!wanted()) { waiting.shift()?.(); return null; }
    busy++;
    try { return await work(); } finally { busy--; waiting.shift()?.(); }
  };
}
