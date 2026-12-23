// Finding things on the map by name, by what they are, or by the room they are in.
import { DEVICE_KINDS } from '../../../shared/words.ts';
import type { Thing, Wiring } from './plan/wiring.ts';

const plain = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ’']/g, '').toLowerCase();

/** Everything that matches every word typed, the closest first: names that start with it, then names that have it, then kinds and rooms. */
export function matching(w: Wiring, text: string): Thing[] {
  const wanted = plain(text).split(/\s+/).filter(Boolean);
  if (!wanted.length) return [];
  const rooms = new Map(w.rooms.map((r) => [r.id, r.name]));
  const found: { t: Thing; rank: number }[] = [];
  for (const t of w.things.values()) {
    const name = plain(t.name);
    const about = plain(`${t.kind === 'internet' ? 'internet' : t.device ? DEVICE_KINDS[t.device.kind].one : 'place'} ${rooms.get(t.room) ?? ''}`);
    const ranks = wanted.map((x) => (name.startsWith(x) ? 0 : name.includes(` ${x}`) ? 1 : name.includes(x) ? 2 : about.startsWith(x) || about.includes(` ${x}`) ? 3 : 9));
    const rank = Math.max(...ranks);
    if (rank < 9) found.push({ t, rank: rank * 10 + ranks[0] });
  }
  return found.sort((a, b) => a.rank - b.rank || a.t.name.localeCompare(b.t.name, undefined, { numeric: true })).map((x) => x.t);
}
