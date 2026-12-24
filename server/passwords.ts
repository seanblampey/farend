// Passwords are never kept, only a slow one-way hash of them.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Refusal } from './problems.ts';

/** How much work one check takes. Uses 128 × N × r bytes of memory: 32 MB as set here. At most two go on at once, which a small computer can spare. */
export type Cost = { N: number; r: number; p: number };
const NORMAL: Cost = { N: 2 ** 15, r: 8, p: 3 };
const LENGTH = 32;

export type Passwords = {
  /** Always gets its turn, because only people we know get as far as setting a password. */
  hash: (password: string) => Promise<string>;
  /** Takes just as long when there is nobody to check against, so an attacker can't learn who has an account. Refuses when too many are waiting. */
  matches: (password: string, stored: string | null, isKnown?: boolean) => Promise<boolean>;
  /** True when a stored hash was made with less work than we use now. */
  isDated: (stored: string) => boolean;
};

const stretch = (password: string, salt: Buffer, { N, r, p }: Cost): Promise<Buffer> => new Promise((resolve, reject) => {
  // The same accented letter can be typed in more than one way; this makes them equal.
  scrypt(password.normalize('NFKC'), salt, LENGTH, { N, r, p, maxmem: 256 * r * (N + p + 2) }, (error, key) => (error ? reject(error) : resolve(key)));
});

const write = (salt: Buffer, key: Buffer, { N, r, p }: Cost): string => ['scrypt', N, r, p, salt.toString('base64url'), key.toString('base64url')].join('$');
function read(stored: string): { cost: Cost; salt: Buffer; key: Buffer } {
  const [, N, r, p, salt, key] = stored.split('$');
  return { cost: { N: Number(N), r: Number(r), p: Number(p) }, salt: Buffer.from(salt, 'base64url'), key: Buffer.from(key, 'base64url') };
}

/** Each needs so much memory that only one is worked on at a time. A flood of sign-ins waits its turn instead of filling a Raspberry Pi. */
function createQueue() {
  let turn: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  return {
    isFull: (): boolean => waiting >= 20,
    add: <T>(work: () => Promise<T>): Promise<T> => {
      waiting++;
      const mine = turn.then(work).finally(() => { waiting--; });
      turn = mine.catch(() => {});
      return mine;
    },
  };
}

export function createPasswords(cost: Cost = NORMAL): Passwords {
  const [strangers, known] = [createQueue(), createQueue()]; // so a crowd at the door never keeps people we know waiting
  const nobody = write(randomBytes(16), randomBytes(LENGTH), cost);
  return {
    hash: (password) => known.add(async () => {
      const salt = randomBytes(16);
      return write(salt, await stretch(password, salt, cost), cost);
    }),
    matches: async (password, stored, isKnown = false) => {
      const queue = isKnown ? known : strangers;
      if (queue.isFull()) throw new Refusal(503, 'busy', 'Farend is busy checking other sign-ins. Try again in a moment.', { wait: 5 });
      return queue.add(async () => {
        const was = read(stored ?? nobody);
        return timingSafeEqual(await stretch(password, was.salt, was.cost), was.key) && stored !== null;
      });
    },
    isDated: (stored) => { const was = read(stored).cost; return was.N * was.r * was.p < cost.N * cost.r * cost.p; },
  };
}
