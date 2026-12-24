// Gives someone a new password without signing in, for when nobody is left who can do it in Settings. It has to be run on the
// computer Farend is on, by someone who can already read everything Farend keeps.
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { makePassphrase } from '../shared/passphrase.ts';
import { StartProblem } from './config.ts';
import { inWords, openDb } from './db.ts';
import { createPasswords, type Passwords } from './passwords.ts';
import type { UserRow } from './sessions.ts';

const named = (u: Pick<UserRow, 'name' | 'email'>): string => `${u.name}, ${u.email}`;

/** Returns what to tell the person who ran it. Throws StartProblem when it can't be done. */
export async function resetPassword(dataDir: string, address: string, passwords: Passwords = createPasswords()): Promise<string> {
  try { return await giveNew(dataDir, address, passwords); } catch (e) { throw inWords(e, dataDir); }
}

async function giveNew(dataDir: string, address: string, passwords: Passwords): Promise<string> {
  // Looking first, because opening it would make a new, empty one in whatever folder this was run from.
  if (!statSync(join(dataDir, 'farend.db'), { throwIfNoEntry: false })) throw new StartProblem(`There is nothing saved in ${dataDir}. Run this in the folder you start Farend from, or set FAREND_DATA to the folder it keeps its data in.`);
  const db = openDb(dataDir);
  try {
    const email = address.trim().toLowerCase();
    const user = db.get<UserRow>('SELECT * FROM users WHERE email = ?', email);
    if (!user) {
      const admins = db.all<UserRow>("SELECT * FROM users WHERE role = 'admin' ORDER BY name COLLATE NOCASE");
      if (!admins.length) throw new StartProblem('Nobody has an account yet. Start Farend and open it to make the first one.');
      const who = admins.length === 1 ? `The admin is ${named(admins[0])}.` : `The admins are:\n${admins.map((u) => `  ${named(u)}`).join('\n')}`;
      throw new StartProblem(`${email ? `Nobody signs in with ${email}.` : 'Say whose password, by adding their email address.'} ${who}`);
    }
    const password = makePassphrase();
    const hash = await passwords.hash(password);
    db.tx(() => {
      db.run('UPDATE users SET password = ? WHERE id = ?', hash, user.id);
      db.run('DELETE FROM sessions WHERE user_id = ?', user.id);
    });
    return ['', `${user.name} has a new password, and is signed out everywhere.`, '', `  Email:     ${user.email}`, `  Password:  ${password}`, '', 'Start Farend and sign in with it. You can change it in Settings.', ''].join('\n');
  } finally { db.close(); }
}
