import { describe, expect, it } from 'vitest';
import { createPasswords } from './passwords.ts';

const real = createPasswords();
const quick = createPasswords({ N: 2, r: 1, p: 1 });

describe('passwords', () => {
  it('stores a slow hash with its own salt, never the password', async () => {
    const [a, b] = [await real.hash('correct horse battery'), await real.hash('correct horse battery')];
    expect(a).toMatch(/^scrypt\$32768\$8\$3\$[\w-]{22}\$[\w-]{43}$/);
    expect(b).not.toBe(a);
    expect(await real.matches('correct horse battery', a)).toBe(true);
    expect(await real.matches('correct horse batterY', a)).toBe(false);
    expect(await real.matches('correct horse battery', null)).toBe(false);
  });

  it('takes just as long when there is nobody with that email address', async () => {
    const stored = await real.hash('correct horse battery');
    const time = async (against: string | null): Promise<number> => { const from = performance.now(); await real.matches('a wrong password', against); return performance.now() - from; };
    const known: number[] = [];
    const unknown: number[] = [];
    for (let i = 0; i < 7; i++) { known.push(await time(stored)); unknown.push(await time(null)); }
    const middle = (list: number[]): number => list.sort((a, b) => a - b)[3];
    expect(middle(known)).toBeGreaterThan(20); // slow enough to be worth something
    expect(middle(unknown) / middle(known)).toBeGreaterThan(0.6);
    expect(middle(unknown) / middle(known)).toBeLessThan(1.7);
  });

  it('treats the two ways of typing an accented letter as the same', async () => {
    expect(await quick.matches('café latte please', await quick.hash('café latte please'))).toBe(true);
  });

  it('still reads hashes made with less work, and says they should be made again', async () => {
    const old = await quick.hash('correct horse battery');
    expect(await real.matches('correct horse battery', old)).toBe(true);
    expect([real.isDated(old), real.isDated(await real.hash('x')), quick.isDated(old)]).toEqual([true, false, false]);
  });

  it('turns people away instead of piling up work without end', async () => {
    const tries = await Promise.allSettled(Array.from({ length: 30 }, async () => real.matches('x', null)));
    const refused = tries.filter((t) => t.status === 'rejected');
    expect(refused).toHaveLength(10);
    expect(refused[0].reason).toMatchObject({ status: 503, kind: 'busy' });
    expect(await real.matches('x', null)).toBe(false); // and carries on afterwards
  });

  it('never makes people it knows wait behind strangers', async () => {
    const some = createPasswords({ N: 2 ** 13, r: 8, p: 1 });
    let done = 0;
    const strangers = Array.from({ length: 20 }, () => some.matches('x', null).then(() => { done++; }));
    expect(await some.matches('x', null, true)).toBe(false);
    expect(done).toBeLessThan(10);
    await Promise.all(strangers);
  });

  it('never turns away a new password, however busy it is', async () => {
    const tries = Promise.allSettled(Array.from({ length: 30 }, () => quick.matches('x', null, true)));
    expect(await quick.hash('correct horse battery')).toMatch(/^scrypt/);
    expect((await tries).filter((t) => t.status === 'rejected')).toHaveLength(10);
  });
});
