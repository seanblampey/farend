// Writes down small things nobody asked for, such as when someone was last here. When that can't be done, on a full disk for example,
// people can still look at their racks and save a copy of them.
import type { Db } from './db.ts';
import { asRefusal } from './problems.ts';

/** Says whether it could be written down. Never inside `db.tx()`: there a change that fails has to undo the rest. */
export type Jot = (...what: Parameters<Db['run']>) => boolean;

export function createJot(db: Db, log: (line: string) => void): Jot {
  /** What went wrong last time. Every look is another try, so the same trouble is only mentioned once. */
  let trouble = '';
  return (...what) => {
    try {
      db.run(...what);
      trouble = '';
      return true;
    } catch (e) {
      const why = asRefusal(e)?.message ?? String(e);
      if (why !== trouble) log(`Who was here, or what was used, could not be noted: ${why}`);
      trouble = why;
      return false;
    }
  };
}
