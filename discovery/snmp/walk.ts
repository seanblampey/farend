// Reads whole columns of a device's tables. Real devices loop, stop early and answer out of order, so nothing is trusted:
// every walk has a limit, ends when it goes round in circles, and keeps what it got before anything went wrong.
import { type Device, SnmpProblem, type Value } from './session.ts';

/** Values by row: what is left of the address after the column's own. */
export type Column = Map<string, Value>;

export async function walk(device: Device, column: string, most = 16_384): Promise<Column> {
  const out: Column = new Map();
  const seen = new Set<string>();
  const inside = `${column}.`;
  let at = column;
  while (seen.size < most && !device.done) {
    let cells;
    try { cells = await device.after(at); } catch (e) {
      if (e instanceof SnmpProblem && e.trouble !== 'stopped') return out;
      throw e;
    }
    if (!cells.length) return out;
    for (const { oid, value } of cells) {
      if (!oid.startsWith(inside) || seen.has(oid)) return out;
      seen.add(oid);
      if (value !== null) out.set(oid.slice(inside.length), value);
      at = oid;
    }
  }
  return out;
}

/** Several columns of one table, one after another so a slow device isn't swamped. */
export async function walkAll<K extends string>(device: Device, columns: Record<K, string>, most?: number): Promise<Record<K, Column>> {
  const out = {} as Record<K, Column>;
  for (const key of Object.keys(columns) as K[]) out[key] = await walk(device, columns[key], most);
  return out;
}
