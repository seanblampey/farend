// Puts one of the copies in data/copies back in the place of the database, for when it is damaged or something went badly wrong in it.
// What was there is never thrown away: it is kept beside it, and can be put back the same way.
import { chownSync, closeSync, copyFileSync, existsSync, fsyncSync, openSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { dayOf } from '../shared/make.ts';
import { StartProblem } from './config.ts';
import { CHANGES, COMPANIONS, dateOf, listCopies, type Copy } from './copies.ts';
import { inWords, isDamage, isInUse, openFile, peek } from './db.ts';

const sizeOf = (file: string): number => statSync(file, { throwIfNoEntry: false })?.size ?? 0;
const inPlainSize = (bytes: number): string => (bytes < 1_000_000 ? `${Math.ceil(bytes / 1000)} kB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

function listed(copies: Copy[]): string {
  const width = Math.max(...copies.map((c) => c.name.length));
  return copies.map(({ name, file }) => `  ${name.padEnd(width)}  ${name.includes('replaced') ? 'taken out by --restore' : 'made'} on ${dateOf(name)}, ${inPlainSize(sizeOf(file))}`).join('\n');
}

/** Without a name it says which copies there are. Returns what to tell the person who ran it. Throws StartProblem when it can't be done. */
export function restore(dataDir: string, asked: string): string {
  try { return goBack(dataDir, asked); } catch (e) { throw inWords(e, dataDir); }
}

function goBack(dataDir: string, asked: string): string {
  const copies = listCopies(dataDir);
  if (!copies.length) throw new StartProblem(`There are no copies of the database in ${dataDir}. Farend makes the first one a minute after it starts. If this isn’t the right folder, run this in the one you start Farend from, or set FAREND_DATA to the folder it keeps its data in.`);
  if (!asked) return ['', `Copies of the database in ${dataDir}, newest first:`, '', listed(copies), '', `To go back to one, stop Farend, then start it once with --restore and the name, such as --restore ${copies[0].name}`, 'What is there now is kept too.', ''].join('\n');
  const name = basename(asked).replace(/^farend-|\.db$/g, '');
  const copy = copies.find((c) => c.name === name);
  if (!copy) throw new StartProblem(`There is no copy called “${asked}”. These are the ones there are:\n\n${listed(copies)}`);

  checkStopped(join(dataDir, 'farend.db'));
  const next = join(dataDir, 'farend.db.part');
  const clear = (): void => { for (const end of ['', ...COMPANIONS]) rmSync(next + end, { force: true }); };
  clear();
  try {
    prepare(copy, next);
    const kept = swap(dataDir, next);
    return ['', `The copy from ${dateOf(copy.name)} is back in place.`, '', ...(kept ? [`What was there before is kept as farend-${kept}.db. To go back to that, use --restore ${kept}`, ''] : []), 'Start Farend again. Everyone has to sign in again, with the password they had on that day. Anyone you have removed since then can too, so look at the list of people in Settings.', ''].join('\n');
  } finally { clear(); }
}

/** Only looks, so what is there stays as it is. If it can't be read, that may be why we are here, unless a running Farend is the reason. */
function checkStopped(live: string): void {
  if (!sizeOf(live)) return;
  const added = COMPANIONS.filter((end) => !existsSync(live + end));
  try { peek(live, 'SELECT 1 FROM sqlite_schema LIMIT 1'); } catch (e) { if (isInUse(e)) throw e; }
  for (const end of added) rmSync(live + end, { force: true });
}

/** Makes the new database out of the copy and checks it, before anything that is there is touched. */
function prepare(copy: Copy, next: string): void {
  // One that was taken out after a crash may have its latest changes in a second file.
  for (const end of ['', ...CHANGES]) if (existsSync(copy.file + end)) copyFileSync(copy.file + end, next + end);
  try {
    const db = openFile(next);
    db.run('DELETE FROM sessions'); // whoever has been signed out or removed since that day stays signed out
    db.close();
  } catch (e) {
    throw isDamage(e) ? new StartProblem('That copy is damaged. Choose another one.') : e;
  }
  const file = openSync(next, 'r+');
  try { fsyncSync(file); } finally { closeSync(file); }
  // Run with sudo, some versions of Node leave it belonging to root, and then Farend couldn't open it.
  const { uid, gid } = statSync(dirname(next));
  if (process.getuid?.() === 0) chownSync(next, uid, gid);
}

/** Takes out what is there and puts the new one in. Returns the name to go back with, or '' when there was no database to keep. */
function swap(dataDir: string, next: string): string {
  const live = join(dataDir, 'farend.db');
  const hadOne = sizeOf(live) > 0;
  const day = `${dayOf(Date.now())}-replaced`;
  let kept = day;
  const isTaken = (): boolean => ['', ...CHANGES].some((end) => existsSync(join(dataDir, `farend-${kept}.db${end}`)));
  for (let n = 2; isTaken(); n++) kept = `${day}-${n}`;
  const moved: [string, string][] = [];
  const move = (from: string, to: string): void => { renameSync(from, to); moved.unshift([to, from]); };
  try {
    // After a crash the latest changes are in a second file. They go along with the old one, or they would be played into the new one.
    for (const end of ['', ...CHANGES]) if (sizeOf(live + end)) move(live + end, join(dataDir, `farend-${kept}.db${end}`));
    for (const end of COMPANIONS) rmSync(live + end, { force: true });
    move(next, live);
  } catch (e) {
    for (const [from, to] of moved) renameSync(from, to);
    throw e;
  }
  return hadOne ? kept : '';
}
