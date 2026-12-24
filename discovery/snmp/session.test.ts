import snmp from 'net-snmp';
import { afterEach, describe, expect, it } from 'vitest';
import { type Quirks, type SimDevice, type SnmpOptions, type SnmpSim, startSnmp } from '../../test/sim/snmp-switch.ts';
import { des } from './des.ts';
import { type Device, type DeviceOptions, isTrouble, type Login, withDevice } from './session.ts';
import { walk } from './walk.ts';

const NAME = '1.3.6.1.2.1.1.5.0';
const TABLE = '1.3.6.1.2.1.2.2.1.2';
const V2C: Login = { kind: 'community', version: 'v2c', community: 'public' };
const V1: Login = { ...V2C, version: 'v1' };

/** Sixty rows with other things before and after them, so running past the end would show. */
const table: SimDevice = {
  mib: {
    [NAME]: 'Bar switch', '1.3.6.1.2.1.1.2.0': { oid: '1.3.6.1.4.1.9.1.1' },
    ...Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`${TABLE}.${i + 1}`, `Port ${i + 1}`])),
    '1.3.6.1.2.1.2.2.1.3.1': 6,
  },
};

const running: SnmpSim[] = [];
const start = async (device: SimDevice, options?: SnmpOptions): Promise<SnmpSim> => { const sim = await startSnmp(device, options); running.push(sim); return sim; };
afterEach(async () => { await Promise.all(running.splice(0).map((s) => s.stop())); });

const ask = <T>(sim: SnmpSim, login: Login, work: (d: Device) => Promise<T>, options: DeviceOptions = {}): Promise<T> =>
  withDevice(sim.address, login, { port: sim.port, timeout: 150, ...options }, work);
const rowsWith = async (quirks: Quirks, login: Login = V2C, options?: DeviceOptions): Promise<number> => {
  const sim = await start(table, { quirks });
  return (await ask(sim, login, (d) => walk(d, TABLE), options)).size;
};

describe('asking one device', () => {
  it.each([V1, V2C])('reads single values and leaves out what is missing ($version)', async (login) => {
    const sim = await start(table);
    const got = await ask(sim, login, (d) => d.get([NAME, '1.3.6.1.2.1.1.6.0', '1.3.6.1.2.1.1.2.0']));
    expect(got.get(NAME)?.toString()).toBe('Bar switch');
    expect(got.get('1.3.6.1.2.1.1.2.0')).toBe('1.3.6.1.4.1.9.1.1');
    expect(got.size).toBe(2);
  });

  it.each([V1, V2C])('reads a whole column and stops at its end ($version)', async (login) => {
    const sim = await start(table);
    const rows = await ask(sim, login, (d) => walk(d, TABLE));
    expect([...rows.keys()]).toEqual(Array.from({ length: 60 }, (_, i) => String(i + 1)));
    expect(rows.get('60')?.toString()).toBe('Port 60');
    expect(sim.asked.every((q) => q.version === login.version)).toBe(true);
  });

  it('says nothing answered when the community is wrong, or nothing is there', async () => {
    const sim = await start(table);
    await expect(ask(sim, { ...V2C, community: 'wrong' }, (d) => d.get([NAME]), { retries: 0 })).rejects.toSatisfy((e) => isTrouble(e, 'silent'));
    await sim.stop();
    await expect(ask(sim, V2C, (d) => d.get([NAME]), { retries: 0 })).rejects.toSatisfy((e) => isTrouble(e, 'silent'));
  });

  it('stops at once when told to', async () => {
    const sim = await start(table, { quirks: { delay: 100 } });
    const stop = new AbortController();
    const began = Date.now();
    const reading = ask(sim, V1, (d) => walk(d, TABLE), { signal: stop.signal, timeout: 2000 });
    setTimeout(() => stop.abort(), 150);
    await expect(reading).rejects.toMatchObject({ name: 'AbortError' });
    expect(Date.now() - began).toBeLessThan(1000);
  });
});

describe('devices that misbehave', () => {
  it('gives up a walk that goes round in circles, keeping every row once', async () => {
    expect(await rowsWith({ loopAt: TABLE })).toBe(60);
    expect(await rowsWith({ loopAt: TABLE }, V1)).toBe(60);
  });
  it('asks smaller questions when big ones are ignored or refused', async () => {
    expect(await rowsWith({ bulk: 'ignored' })).toBe(60);
    expect(await rowsWith({ bulk: 'error' })).toBe(60);
  });
  it('copes with answers cut short, lost packets and slow devices', async () => {
    expect(await rowsWith({ rows: 7 })).toBe(60);
    expect(await rowsWith({ lose: 1 })).toBe(60);
    expect(await rowsWith({ delay: 60 })).toBe(60);
  });
  it('ignores rubbish and booby-trapped packets without crashing or hanging', async () => {
    const sim = await start(table, { quirks: { hostile: true } });
    const rows = await ask(sim, V2C, (d) => walk(d, TABLE));
    expect(rows.size).toBe(60);
    // A trap on every fifth answer: single questions one after another are sure to hit some.
    for (let i = 0; i < 12; i++) await ask(sim, V2C, (d) => d.get([NAME]), { retries: 0 }).catch((e) => expect(isTrouble(e, 'silent')).toBe(true));
  });
  it('copes with every odd way of saying there is nothing more', async () => {
    const LAST = '1.3.6.1.2.1.2.2.1.3';
    for (const end of ['silence', 'error', 'repeat'] as const) for (const login of [V1, V2C]) {
      const sim = await start(table, { quirks: { end } });
      expect((await ask(sim, login, (d) => walk(d, LAST))).size, `${end}, ${login.version}`).toBe(1);
    }
  });
  it('moves on from a table it will not talk about, and reads the next one', async () => {
    const sim = await start(table, { quirks: { deafAt: '1.0.8802' } });
    const [deaf, fine] = await ask(sim, V2C, async (d) => [await walk(d, '1.0.8802.1.1.2.1.4.1.1.5'), await walk(d, TABLE)]);
    expect([deaf.size, fine.size]).toEqual([0, 60]);
  });
  it('keeps what it has, and stops asking, when the device goes away part-way', async () => {
    const sim = await start(table, { quirks: { diesAfter: 2, rows: 10 } });
    const [rows, questions] = await ask(sim, V2C, async (d) => {
      const got = await walk(d, TABLE);
      const before = sim.asked.length;
      for (let i = 0; i < 30; i++) await walk(d, `1.3.6.1.2.1.31.1.1.1.${i}`);
      return [got.size, sim.asked.length - before];
    });
    expect(rows).toBe(20);
    expect(questions).toBe(0);
  });
  it('will not spend longer on one device than it was given', async () => {
    const began = Date.now();
    expect(await rowsWith({ delay: 40 }, V1, { patience: 400 })).toBeGreaterThan(3);
    expect(Date.now() - began).toBeLessThan(1500);
  });
});

describe('devices that send far too much', () => {
  it('keeps the start of a long value, and none of the packet it came in', async () => {
    const ABOUT = '1.3.6.1.2.1.1.1.0';
    const sim = await start({ mib: { ...table.mib, [ABOUT]: Buffer.alloc(40_000, 65), [`${TABLE}.1`]: Buffer.alloc(40_000, 66) } }, { quirks: { rows: 1 } });
    const [one, rows] = await ask(sim, V2C, async (d) => [(await d.get([ABOUT])).get(ABOUT), await walk(d, TABLE)] as const);
    for (const [value, letter] of [[one, 'A'], [rows.get('1'), 'B']] as const) {
      expect(value).toBeInstanceOf(Buffer);
      const { length, buffer } = value as Buffer;
      expect(length).toBeGreaterThan(1024);
      expect(Math.max(length, buffer.byteLength)).toBeLessThanOrEqual(Math.max(Buffer.poolSize, 4096));
      expect((value as Buffer).toString()).toBe(letter.repeat(length));
    }
    expect(rows.size).toBe(60);
  });
  it('ends at a row with a longer address than there can be', async () => {
    const sim = await start({ mib: { [`${TABLE}.1`]: 'Port 1', [`${TABLE}.2.${'111.'.repeat(5000)}1`]: 'Port 2', [`${TABLE}.3`]: 'Port 3' } });
    expect([...(await ask(sim, V2C, (d) => walk(d, TABLE))).keys()]).toEqual(['1']);
  });
  it.each([V1, V2C])('stops listening to one with more to say than the biggest switch ($version)', async (login) => {
    const sim = await start({ mib: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`${TABLE}.${i + 1}`, Buffer.alloc(40_000, 65)])) }, { quirks: { rows: 1 } });
    const [rows, done, tooMuch, after] = await ask(sim, login, async (d) => {
      const got = (await walk(d, TABLE)).size;
      const before = sim.asked.length;
      await walk(d, `${TABLE}.900`);
      return [got, d.done, d.tooMuch, sim.asked.length - before];
    });
    expect(rows).toBeGreaterThan(100);
    expect(rows).toBeLessThan(700); // 28 MB
    expect([done, tooMuch, after]).toEqual([true, true, 0]);
  });
});

describe('version 3', () => {
  const user = (auth: 'none' | 'md5' | 'sha' | 'sha256' | 'sha512', priv: 'none' | 'des' | 'aes' | 'aes256' | 'aes256-blumenthal' = 'none'): Extract<Login, { kind: 'v3' }> =>
    ({ kind: 'v3', user: 'monitor', auth, authKey: auth === 'none' ? '' : 'sample-auth-key', priv, privKey: priv === 'none' ? '' : 'sample-priv-key' });
  const name = (d: Device): Promise<string | undefined> => d.get([NAME]).then((m) => m.get(NAME)?.toString());

  it.each([
    user('none'), user('md5'), user('sha'), user('sha256'), user('sha512'),
    user('md5', 'des'), user('sha', 'des'), user('sha', 'aes'), user('sha256', 'aes'), user('sha512', 'aes'),
    user('sha', 'aes256'), user('sha', 'aes256-blumenthal'), user('sha256', 'aes256'), user('sha512', 'aes256'),
  ])('signs with $auth and scrambles with $priv', async (login) => {
    const sim = await start(table, { users: [login], communities: [] });
    expect(await ask(sim, login, name, { timeout: 600 })).toBe('Bar switch');
    expect((await ask(sim, login, (d) => walk(d, TABLE), { timeout: 600 })).size).toBe(60);
  });

  it('says the login was refused, rather than that nothing is there', async () => {
    const good = user('sha256', 'aes');
    const sim = await start(table, { users: [good] });
    for (const bad of [{ ...good, user: 'somebody' }, { ...good, authKey: 'not-the-auth-key' }, { ...good, privKey: 'not-the-priv-key' }, user('none')]) {
      const e: unknown = await ask(sim, bad, name, { timeout: 300, retries: 0 }).catch((x: unknown) => x);
      expect(isTrouble(e, 'refused')).toBe(true);
      expect(JSON.stringify(e) + String((e as Error).stack)).not.toContain('sample-');
    }
  });

  // From the standards themselves, because both ends of the tests above use the same package.
  it('makes the keys RFC 3414 says it should', () => {
    const engine = Buffer.from('000000000000000000000002', 'hex');
    const key = (auth: string): string => snmp.Authentication.passwordToKey(snmp.AuthProtocols[auth], 'maplesyrup', engine).toString('hex');
    expect(key('md5')).toBe('526f5eed9fcce26f8964c2930787d82b');
    expect(key('sha')).toBe('6695febc9288e36282235fc7151f128497b38f3f');
  });
  it('scrambles with DES as FIPS 81 says it should', () => {
    const [key, iv] = [Buffer.from('0123456789abcdef', 'hex'), Buffer.from('1234567890abcdef', 'hex')];
    const words = Buffer.from('Now is the time for all ');
    const scrambled = des('encrypt', key, iv, words);
    expect(scrambled.toString('hex')).toBe('e5c7cdde872bf27c43e934008c389c0f683788499a7c05f6');
    expect(des('decrypt', key, iv, scrambled)).toEqual(words);
  });
});
