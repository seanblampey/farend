// The first, cheap question: does anything answer SNMP here, and to which login? Most things never will, so it has to be quick.
import type { NewCredential } from '../../shared/schema.ts';
import { type Greeting, greet, type Nature, readNature } from './read.ts';
import { type DeviceOptions, isTrouble, type Login, SnmpProblem, withDevice } from './session.ts';

export type Door = {
  login: Login;
  /** What people called the saved login, or '' for 'public', which is tried everywhere. */
  saved: string;
};

const PUBLIC = 'public';

/** Every way in worth trying, best first. Nothing is ever guessed beyond 'public'. */
export function doorsFor(credentials: NewCredential[], alsoPublic = true): Door[] {
  const doors = credentials.flatMap((c): Door[] => {
    if (c.type === 'snmp-community') return (['v2c', 'v1'] as const).map((version) => ({ saved: c.name, login: { kind: 'community', version, community: c.community } }));
    if (c.type !== 'snmp-v3') return [];
    const login = { kind: 'v3', user: c.user, auth: c.authProtocol, authKey: c.authKey, priv: c.authProtocol === 'none' ? 'none' : c.privProtocol, privKey: c.privKey } as const;
    // Short signatures give too little to make a 256 bit key from, and makers stretch it in two ways.
    const stretched = login.priv === 'aes256' && (login.auth === 'md5' || login.auth === 'sha');
    return [{ saved: c.name, login }, ...(stretched ? [{ saved: c.name, login: { ...login, priv: 'aes256-blumenthal' as const } }] : [])];
  });
  if (!alsoPublic || credentials.some((c) => c.type === 'snmp-community' && c.community === PUBLIC)) return doors;
  return [...doors, ...(['v2c', 'v1'] as const).map((version): Door => ({ saved: '', login: { kind: 'community', version, community: PUBLIC } }))];
}

export type Answer = { door: Door; hello: Greeting; nature: Nature };
export type Knocked = {
  answer: Answer | null;
  /** Saved logins it heard and turned away. Only version 3 says so. */
  refused: string[];
};

/** Tries every login at once, then once more with version 1 added for old gear and in case the first try was lost. */
export async function knock(address: string, doors: Door[], timeouts: [first: number, second: number], options: Pick<DeviceOptions, 'port' | 'signal'> = {}): Promise<Knocked> {
  const refused = new Set<Door>();
  const old = (d: Door): boolean => d.login.kind === 'community' && d.login.version === 'v1';
  for (const [round, timeout] of timeouts.entries()) {
    const now = doors.filter((d) => !refused.has(d) && (round > 0 || !old(d)));
    const answers = await Promise.all(now.map(async (door): Promise<Answer | null> => {
      try {
        return await withDevice(address, door.login, { ...options, timeout, retries: 0 }, async (device) => {
          const hello = await greet(device);
          // Some things answer anybody with empty hands. That is no answer.
          if (!hello.about && !hello.objectId && !hello.name) return null;
          return { door, hello, nature: await patiently(() => readNature(device)) };
        });
      } catch (e) {
        if (!(e instanceof SnmpProblem)) throw e;
        if (isTrouble(e, 'refused')) refused.add(door);
        return null;
      }
    }));
    const best = answers.find((a) => a !== null);
    if (best) return { answer: best, refused: [] };
  }
  return { answer: null, refused: [...new Set([...refused].map((d) => d.saved))] };
}

/** One lost packet should not lose a device that has just answered. */
const patiently = <T>(ask: () => Promise<T>): Promise<T> => ask().catch((e: unknown) => { if (isTrouble(e, 'silent')) return ask(); throw e; });
