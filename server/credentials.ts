// Saved logins for asking switches what is plugged in. They go in, they are used, and they never come back out.
import type { UnifiLogin } from '../discovery/unifi/index.ts';
import { newId } from '../shared/make.ts';
import { isForSite, type Credential, type NewCredential } from '../shared/schema.ts';
import type { Db } from './db.ts';
import type { Jot } from './jot.ts';
import { Refusal, badRequest, notFound } from './problems.ts';
import type { Safe } from './safe.ts';

type Row = Credential & { secret: Uint8Array; certificate: string };
/** A login for a console remembers what the console showed, so that nothing else can take its place. */
type Login = Exclude<NewCredential, { type: 'unifi' }> | UnifiLogin;
const PUBLIC_PARTS = 'id, name, type, site_id AS siteId, hint, created_at AS createdAt, last_used_at AS lastUsedAt';

export type Credentials = ReturnType<typeof createCredentials>;

export function createCredentials({ db, jot, safe, now }: { db: Db; jot: Jot; safe: Safe; now: () => number }) {
  const iso = (): string => new Date(now()).toISOString();
  // Someone may paste an address with a name and password in front of it, so anything up to an '@' is left off.
  const hintFor = (c: NewCredential): string => (c.type === 'unifi' ? c.address.replace(/^.*@/, '') : c.type === 'snmp-v3' ? `user ${c.user}` : '');
  const find = (id: string): Row => {
    const row = db.get<Row>(`SELECT ${PUBLIC_PARTS}, secret, certificate FROM credentials WHERE id = ?`, id);
    if (!row) throw notFound('That saved login isn’t here any more. Choose another one.');
    return row;
  };
  const findFor = (siteId: string, id: string): Row => {
    const row = find(id);
    if (!isForSite(row, siteId)) throw badRequest(`The saved login “${row.name}” belongs to another site, so it can’t be used here. Choose another one.`);
    return row;
  };
  const unlock = (row: Row, afresh = false): Login => {
    const text = safe.open(row.id, row.secret);
    if (text === null) throw new Refusal(409, 'locked', `Farend can’t read the saved login “${row.name}” any more, because its key file has changed. Remove it and add it again.`);
    jot('UPDATE credentials SET last_used_at = ? WHERE id = ?', iso(), row.id);
    const login = JSON.parse(text) as NewCredential;
    if (login.type !== 'unifi') return login;
    return { ...login, certificate: afresh ? '' : row.certificate, onCertificate: (certificate) => { jot('UPDATE credentials SET certificate = ? WHERE id = ?', certificate, row.id); } };
  };

  return {
    list: (): Credential[] => db.all(`SELECT ${PUBLIC_PARTS} FROM credentials ORDER BY name COLLATE NOCASE`),
    add({ siteId = null, ...c }: NewCredential): Credential {
      const made: Credential = { id: newId('login'), name: c.name, type: c.type, siteId, hint: hintFor(c), createdAt: iso(), lastUsedAt: null };
      db.run('INSERT INTO credentials (id, name, type, site_id, hint, secret, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', made.id, made.name, made.type, siteId, made.hint, safe.lock(made.id, JSON.stringify(c)), made.createdAt);
      return made;
    },
    remove(id: string): void {
      if (db.run('DELETE FROM credentials WHERE id = ?', id) === 0) throw notFound('That saved login has already been removed.');
    },
    /** Which of them are still here and may be used at this site. */
    known: (siteId: string, ids: string[]): string[] => ids.filter((id) => {
      const login = db.get<Pick<Credential, 'siteId'>>('SELECT site_id AS siteId FROM credentials WHERE id = ?', id);
      return login && isForSite(login, siteId);
    }),
    /** For a scan of one site. */
    use: (siteId: string, ids: string[]): Login[] => ids.map((id) => findFor(siteId, id)).map((row) => unlock(row)),
    /** For scans nobody is watching: skips any that have been removed, belong to another site or can't be read, so the rest of the scan still happens. */
    useWhatIsLeft: (siteId: string, ids: string[]): Login[] => ids.flatMap((id) => {
      try { return [unlock(findFor(siteId, id))]; } catch (e) { if (e instanceof Refusal) return []; throw e; }
    }),
    /** To try one on an address somebody chose, whichever site it is for. `afresh` when an admin knows why its console has another certificate now. */
    toTry: (id: string, afresh = false): Login => unlock(find(id), afresh),
  };
}
