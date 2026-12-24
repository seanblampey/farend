// For tests only: how much memory something takes up once everything that was thrown away is gone.
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

setFlagsFromString('--expose-gc');
const throwOut = runInNewContext('gc') as () => void;
const inUse = (): number => { throwOut(); throwOut(); return process.memoryUsage().heapUsed; };

export function bytesKept(make: () => unknown): number {
  const before = inUse();
  const made = make();
  const kept = inUse() - before;
  return made === undefined ? 0 : kept; // which also keeps it in use until here
}
