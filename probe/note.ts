// What the helper knows its own network by. It is kept in a small file beside the helper, because computers get restarted, and a
// laptop is often somewhere else by then.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Look } from '../discovery/place.ts';
import { Host, Vantage } from '../shared/schema.ts';

/** All that is written down. Names and the rest are nobody else's business. */
const Kept = z.object({
  vantage: Vantage.pick({ networks: true, targets: true }),
  hosts: z.array(Host.pick({ mac: true, ips: true, kind: true, online: true, privateMac: true })),
});
/** The most to remember of what is off. Whatever is on is always remembered. */
const MOST_QUIET = 1000;

export type Note = {
  /** The last look that Farend took, or null before the first. */
  last: Look | null;
  /** Where that is written down, or '' if it isn't. */
  file: string;
  /** Another place that a glance can't tell from this one. One look at it is enough. */
  away: Look | null;
  keep: (look: Look) => void;
};

/** Started with another token, or anything else that is different, it gets a new note: somebody has sat down and changed something. */
export function openNote(folder: string, startedWith: string[]): Note {
  const id = createHash('sha256').update(JSON.stringify(startedWith)).digest('hex').slice(0, 8);
  const file = join(folder, `farend-probe-${id}.json`);
  const last = folder ? read(file) : null;
  const note: Note = {
    last, file: last ? file : '', away: null,
    keep({ vantage, hosts }) {
      const here = hosts.filter((h) => h.mac && !h.privateMac);
      const macs = new Set(here.map((h) => h.mac));
      // Things that are off count again once they are back, or a quiet night would be all that is left to go by.
      const quiet = (note.last?.hosts ?? []).filter((h) => !macs.has(h.mac)).slice(0, MOST_QUIET).map((h) => ({ ...h, online: false }));
      note.last = Kept.parse({ vantage, hosts: [...here, ...quiet] });
      note.file = folder && write(file, note.last) ? file : '';
    },
  };
  return note;
}

function read(file: string): Look | null {
  try { return Kept.parse(JSON.parse(readFileSync(file, 'utf8'))); } catch { return null; }
}

function write(file: string, look: Look): boolean {
  try { writeFileSync(file, JSON.stringify(look), { mode: 0o600 }); return true; } catch { return false; }
}
