// The record of the site that is open: the server's copy, with my own changes laid on top until the server has them.
// The server numbers everyone's changes, so a page that takes them in that order always ends up with the same record.
import { OpError, applyOps } from '../../shared/ops.ts';
import type { Op, Site } from '../../shared/schema.ts';
import { same } from './same.ts';

/** One change made on this page. */
export type Mine = {
  readonly id: string;
  readonly ops: Op[];
  /** What takes it back, and the record right after it. Both are worked out again when somebody else's change turns out to have come first. */
  undo: Op[];
  after: Site;
  /** The number the server gave it. null until it answers. */
  version: number | null;
  /** False when it doesn't go with what the server has by now. Then it isn't shown, and the server will say what is wrong. */
  fits: boolean;
};
export type OpenRecord = ReturnType<typeof openRecord>;

export function openRecord(first: Site) {
  let base = first;
  /** The newest version anybody has told us about. */
  let newest = first.version;
  let mine: Mine[] = [];
  /** Other people's changes that got here before the one they come after. */
  const early = new Map<number, Op[]>();
  /** Set when the copy underneath can't be relied on, until there is a fresh one. */
  let isDoubtful = false;

  /** Puts mine back on top of the server's copy. */
  const lay = (): void => {
    let under = base;
    for (const c of mine) {
      const done = attempt(under, c.ops, c.after.updatedAt);
      c.fits = !!done;
      if (done) { c.after = under = done.site; c.undo = done.undo; }
    }
  };
  /** Takes in whatever comes next, as far as it goes without a gap. */
  const advance = (): void => {
    let isOnTop = true; // whether mine still lie on the copy as it is now
    while (!isDoubtful) {
      const version = base.version + 1;
      const c = mine.find((m) => m.version === version);
      const ops = c?.ops ?? early.get(version);
      if (!ops) break;
      if (c?.fits && c === mine[0] && isOnTop) base = c.after;
      else {
        isOnTop = false;
        const done = attempt(base, ops);
        if (done) base = done.site; else isDoubtful = true;
        if (done && c) { c.after = done.site; c.undo = done.undo; }
      }
      early.delete(version);
      mine = mine.filter((m) => m !== c);
    }
    if (!isOnTop) lay();
  };
  const number = (c: Mine, version: number): void => {
    c.version = version;
    if (version > base.version) return advance();
    mine = mine.filter((m) => m !== c); // the copy underneath already has it
    lay();
  };

  return {
    /** What to show. It is the same object for as long as nothing really changes. */
    site: (): Site => mine.findLast((m) => m.fits)?.after ?? base,
    newest: (): number => newest,
    /** Whether the server has something that isn't here. */
    isBehind: (): boolean => isDoubtful || newest > base.version,

    /** Makes a change here. An OpError says why it can't be made. */
    add(id: string, ops: Op[]): Mine {
      const done = applyOps(mine.findLast((m) => m.fits)?.after ?? base, ops);
      const c: Mine = { id, ops, undo: done.undo, after: done.site, version: null, fits: true };
      mine = [...mine, c];
      return c;
    },
    /** The server has one of mine, as this version. */
    saved(id: string, version: number): void {
      newest = Math.max(newest, version);
      const c = mine.find((m) => m.id === id);
      if (c) number(c, version); // otherwise its own echo was quicker than the answer
    },
    /** The server won't have one of mine. */
    drop(id: string): void {
      mine = mine.filter((m) => m.id !== id);
      lay();
    },
    /** A change as the server tells it to everybody. It may be one of mine. */
    hear(version: number, ops: Op[], id: string): void {
      newest = Math.max(newest, version);
      const c = mine.find((m) => m.id === id);
      if (c) number(c, version);
      else if (version > base.version) { early.set(version, ops); advance(); }
    },
    /** A whole copy of the site. `knew` is what newest() said when it was asked for. */
    take(copy: Site, knew: number): void {
      // Older than what we knew when we asked: the server has gone back, such as to a backup, and what it has now is what counts.
      const wentBack = copy.version < knew;
      if (copy.version < base.version && !wentBack) return; // it was long on its way, and this page has moved on
      if (wentBack) { early.clear(); mine = mine.filter((m) => m.version === null); }
      newest = wentBack ? copy.version : Math.max(newest, copy.version);
      if (isDoubtful || !same({ ...copy, updatedAt: '' }, { ...base, updatedAt: '' })) base = copy;
      for (const v of [...early.keys()]) if (v <= base.version) early.delete(v);
      mine = mine.filter((m) => m.version === null || m.version > base.version);
      lay();
      isDoubtful = wentBack; // changes made since may have looked old while they arrived, so it takes one more look
      advance();
    },
  };
}

/** null when it doesn't fit. */
function attempt(site: Site, ops: Op[], at?: string): ReturnType<typeof applyOps> | null {
  try { return applyOps(site, ops, at); } catch (e) { if (e instanceof OpError) return null; throw e; }
}
