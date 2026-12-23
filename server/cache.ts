// Keeps the documents used lately in memory, so opening a site again or searching every site doesn't re-read them all.

export type Cache<T> = {
  get: (key: string) => T | undefined;
  set: (key: string, value: T, size: number) => void;
  drop: (key: string) => void;
};

/** `room` is the most it holds, counted in characters of saved JSON. The one used longest ago makes way first. */
export function createCache<T>(room: number): Cache<T> {
  const held = new Map<string, { value: T; size: number }>();
  let used = 0;
  const drop = (key: string): void => {
    used -= held.get(key)?.size ?? 0;
    held.delete(key);
  };
  return {
    get: (key) => {
      const hit = held.get(key);
      if (!hit) return undefined;
      held.delete(key);
      held.set(key, hit); // now the most recently used
      return hit.value;
    },
    set: (key, value, size) => {
      drop(key);
      held.set(key, { value, size });
      used += size;
      for (const oldest of held.keys()) { if (used <= room || oldest === key) break; drop(oldest); }
    },
    drop,
  };
}
