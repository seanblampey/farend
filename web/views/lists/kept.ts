import { useCallback, useState } from 'react';

const kept = new Map<string, unknown>();

/** Like useState, but still there after a trip to another page, so looking at something in the rack doesn't lose a search. */
export function useKept<T>(key: string, first: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => (kept.get(key) as T | undefined) ?? first);
  const set = useCallback((v: T) => { kept.set(key, v); setValue(v); }, [key]);
  return [value, set];
}
