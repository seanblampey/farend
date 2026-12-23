// Saved logins for asking switches what is plugged in. They go in, they are used, and they never come back out.
import { newId } from '../shared/make.ts';
import type { Credential, NewCredential } from '../shared/schema.ts';
import type { Db } from './db.ts';
import { Refusal, notFound } from './problems.ts';
import type { Safe } from './safe.ts';

type Row = Credential & { secret: Uint8Array };
const PUBLIC_PARTS = 'id, name, type, hint, created_at AS createdAt, last_used_at AS lastUsedAt';

export type Credentials = ReturnType<typeof createCredentials>;

export function createCredentials({ db, safe, now }: { db: Db; safe: Safe; now: () => number }) {
  const iso = (): string => new Date(now()).toISOString();
  // Someone may paste an address with a name and password in front of it, so anything up to an '@' is left off.
  const hintFor = (c: NewCredential): string => (c.type === 'unifi' ? c.address.replace(/^.*@/, '') : c.type === 'snmp-v3' ? `user ${c.user}` : '');
  const find = (id: string): Row => {
    const row = db.get<Row>(`SELECT ${PUBLIC_PARTS}, secret FROM credentials WHERE id = ?`, id);
    if (!row) throw notFound('That saved login isn’t here any more. Choose another one.');
    return row;
  };
  const unlock = (row: Row): NewCredential => {
    const text = safe.open(row.id, row.secret);
    if (text === null) throw new Refusal(409, 'locked', `Farend can’t read the saved login “${row.name}” any more, because its key file has changed. Remove it and add it again.`);
    db.run('UPDATE credentials SET last_used_at = ? WHERE id = ?', iso(), row.id);
    return JSON.parse(text) as NewCredential;
  };

  return {
    list: (): Credential[] => db.all(`SELECT ${PUBLIC_PARTS} FROM credentials ORDER BY name COLLATE NOCASE`),
    add(c: NewCredential): Credential {
      const made: Credential = { id: newId('login'), name: c.name, type: c.type, hint: hintFor(c), createdAt: iso(), lastUsedAt: null };
      db.run('INSERT INTO credentials (id, name, type, hint, secret, created_at) VALUES (?, ?, ?, ?, ?, ?)', made.id, made.name, made.type, made.hint, safe.lock(made.id, JSON.stringify(c)), made.createdAt);
      return made;
    },
    remove(id: string): void {
      if (db.run('DELETE FROM credentials WHERE id = ?', id) === 0) throw notFound('That saved login has already been removed.');
    },
    use: (id: string): NewCredential => unlock(find(id)),
    /** For scans nobody is watching: skips any that have been removed or can't be read, so the rest of the scan still happens. */
    useWhatIsLeft: (ids: string[]): NewCredential[] => ids.flatMap((id) => { try { return [unlock(find(id))]; } catch { return []; } }),
  };
}
