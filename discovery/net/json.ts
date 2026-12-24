// Whether some JSON from somebody else can be opened at all. Being small to send doesn't make it small in memory: a list of empty
// objects takes up twenty times its size, so 45 MB of those fills everything that Farend may use.
import { getHeapStatistics } from 'node:v8';

const { heap_size_limit: ROOM } = getHeapStatistics();
/** Each thing takes 20 to 180 bytes, and a few of these can be open at once. The biggest network that Farend takes in comes to about 2 million. */
const MOST_THINGS = Math.min(5_000_000, ROOM / 800);
/** Two bytes for each of these while it is text, and as much again for the words that are read out of it. */
const MOST_BYTES = ROOM / 8;
/** Up to here it doesn't matter what it is made of. */
const SMALL = 1024 * 1024;
const [COMMA, LIST, OBJECT] = Buffer.from(',[{');

/** Counts without opening it: each thing but the first has a comma or an opening bracket before it. Those inside words count too, which does no harm. */
export function canOpen(raw: Buffer): boolean {
  if (raw.length <= SMALL) return true;
  if (raw.length > MOST_BYTES) return false;
  let things = 0;
  for (let i = 0; i < raw.length; i++) {
    const byte = raw[i];
    if ((byte === COMMA || byte === LIST || byte === OBJECT) && ++things > MOST_THINGS) return false;
  }
  return true;
}
