import { createSocket } from 'node:dgram';
import { type AddressInfo, type Server, createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import { planTargets } from '../../shared/addresses.ts';
import type { ArpEntry } from './arp.ts';
import type { Answer } from './group.ts';
import type { Adapter } from './interfaces.ts';
import { paceOf, sweep } from './sweep.ts';
import type { System } from './system.ts';
import { pause } from './timing.ts';

const mac = (n: number): string => `00:00:5e:00:53:${n.toString(16).padStart(2, '0')}`;
const eth: Adapter = { name: 'eth0', ip: '127.0.1.14', cidr: '127.0.1.0/28', mac: mac(14), type: 'wired' };
const entry = (n: number, m = mac(n)): ArpEntry => ({ ip: `127.0.1.${n}`, mac: m, adapter: 'eth0' });

/** A pretend computer. Nothing is listening on these addresses, so a knock is always refused unless told otherwise. */
function pretend(p: Partial<System> = {}): System {
  return {
    machine: 'sbc-vm1', inside: '', home: '127.0.0.1', patience: 0.02, groups: null,
    adapters: async () => [eth], gateways: async () => [], readArp: async () => [], readIpv6: async () => [],
    ping: async () => async () => null, maker: () => '', resolversFor: () => [], port: () => 1, ...p,
  };
}
const go = async (system: System, targets = ['127.0.1.0/28'], extra: object = {}): Promise<{ answers: Map<string, Answer>; seen: string[]; result: Awaited<ReturnType<typeof sweep>> }> => {
  const seen: string[] = [];
  const result = await sweep({ system, plan: planTargets(targets), adapters: await system.adapters(), speed: 'normal', onAnswer: (a) => seen.push(a.ip), onProgress: () => {}, ...extra });
  return { answers: result.answers, seen, result };
};
const signs = (answers: Map<string, Answer>): Record<string, string[]> => Object.fromEntries([...answers].map(([ip, a]) => [ip.split('.')[3], [...a.signs].sort()]));

describe('calling every address on a network this computer is on', () => {
  it('nudges each address with an empty datagram to a dead port, and finds devices that ignore ping', async () => {
    const heard: number[] = [];
    const listeners = await Promise.all([1, 5].map(async (n) => {
      const s = createSocket('udp4');
      s.on('message', (d) => { heard.push(d.length); });
      await new Promise<void>((ok) => { s.bind(0, `127.0.1.${n}`, ok); });
      return s;
    }));
    const nudged = new Map<string, number>();
    const system = pretend({
      port: (ip, port, proto) => {
        if (proto === 'tcp') return 1;
        expect(port).toBe(9);
        nudged.set(ip, (nudged.get(ip) ?? 0) + 1);
        return listeners.find((s) => s.address().address === ip)?.address().port ?? 1;
      },
      readArp: async () => (nudged.size > 5 ? [entry(1), entry(5)] : []), // nothing is known until the calling starts
      ping: async () => async (ip, _wait, _signal, onTtl) => { if (ip !== '127.0.1.1') return null; onTtl?.(128); return 3; },
    });
    const { answers, seen } = await go(system);
    for (const s of listeners) s.close();
    expect(heard).toEqual([0, 0]);
    expect([...nudged.keys()].map((ip) => Number(ip.split('.')[3])).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]); // not ourselves, nor the two reserved addresses
    expect(Math.max(...nudged.values())).toBeLessThanOrEqual(2);
    expect(signs(answers)).toEqual({ 1: ['arp', 'ping'], 5: ['arp'], 14: ['self'] });
    expect(answers.get('127.0.1.1')).toMatchObject({ mac: mac(1), rtt: 3, ttl: 128 });
    expect(answers.get('127.0.1.14')?.mac).toBe(mac(14));
    expect(seen.sort()).toEqual(['127.0.1.1', '127.0.1.14', '127.0.1.5']); // each one once
  });
  it('only pings addresses that turned up, not the whole network', async () => {
    const pinged: string[] = [];
    await go(pretend({ readArp: async () => [entry(1), entry(5)], ping: async () => async (ip) => { pinged.push(ip); return 1; } }));
    expect(pinged.sort()).toEqual(['127.0.1.1', '127.0.1.5']);
  });
  it('asks for proof of devices the computer already remembered', async () => {
    // Both were in the table before the scan began, so neither is proof. A refused knock is.
    const { answers } = await go(pretend({ readArp: async () => [entry(1), entry(5)], ping: async () => async (ip) => (ip === '127.0.1.1' ? 2 : null) }));
    expect(signs(answers)).toMatchObject({ 1: ['ping', 'remembered'], 5: ['refused', 'remembered'] });
  });
  it('falls back to ping and knocking when the hardware address table can’t be read', async () => {
    const { answers } = await go(pretend({ ping: async () => async (ip) => (ip === '127.0.1.3' ? 5 : null) }), ['127.0.1.2-4']);
    expect(signs(answers)).toEqual({ 2: ['refused'], 3: ['ping'], 4: ['refused'] });
  });
  it('shares one pace between scans, because the computer has one table of neighbours for all of them', async () => {
    const at: number[] = [];
    const network = (ip: string, cidr: string): System => pretend({
      adapters: async () => [{ ...eth, ip, cidr }], port: (_ip, port) => { if (port === 9) at.push(performance.now()); return 1; },
    });
    await Promise.all([go(network('127.0.1.14', '127.0.1.0/26'), ['127.0.1.0/26']), go(network('127.0.3.14', '127.0.3.0/26'), ['127.0.3.0/26'])]);
    expect(at).toHaveLength(4 * 61); // twice each, on both
    expect(at.length / ((at.at(-1)! - at[0]) / 1000)).toBeLessThan(230); // calls a second. One scan alone makes 200
  });
});

describe('calling addresses beyond a router', () => {
  it('pings, then knocks on a few common doors of the ones that stay silent', async () => {
    const knocked = new Set<number>();
    const { answers, result } = await go(pretend({
      adapters: async () => [{ ...eth, ip: '127.0.9.1', cidr: '127.0.9.0/24' }],
      readArp: async () => { throw new Error('there is no table to read for far networks'); },
      ping: async () => async (ip) => (ip === '127.0.1.3' ? 5 : null),
      port: (_ip, port, proto) => { expect(proto).toBe('tcp'); knocked.add(port); return 1; },
    }), ['127.0.1.2-4']);
    expect(signs(answers)).toEqual({ 2: ['refused'], 3: ['ping'], 4: ['refused'] });
    expect([...knocked].sort((a, b) => a - b)).toEqual([22, 80, 443, 445]);
    expect(result.asked).toEqual({ near: 0, far: 3, tunnel: 0 });
  });
  it('waits long enough on Windows to hear that a door is shut, which takes 2 seconds there', () => {
    for (const speed of ['gentle', 'normal'] as const) {
      expect(paceOf(speed, 'win32').knockWait).toBeGreaterThan(2100);
      expect(paceOf(speed, 'win32').pingWait).toBe(paceOf(speed, 'linux').pingWait); // an answer to a ping is no slower
    }
  });
  it('is not fooled by a firewall that opens every door itself', async () => {
    const doors = new Map<string, Server>();
    for (const ip of ['127.0.1.2', '127.0.1.3']) {
      const s = createServer((c) => c.destroy());
      await new Promise<void>((ok) => { s.listen(0, ip, ok); });
      doors.set(ip, s);
    }
    const open = (ip: string): number => (doors.get(ip)!.address() as AddressInfo).port;
    const { answers } = await go(pretend({ adapters: async () => [], port: (ip, port) => (ip === '127.0.1.2' || port === 443 ? open(ip) : 1) }), ['127.0.1.2-3']);
    for (const s of doors.values()) s.close();
    expect(signs(answers)).toEqual({ 2: ['refused'], 3: ['open'] }); // one page is a device; every door at once proves no more than a refusal
  });
  it('treats a tunnel the same way, because it carries no hardware addresses', async () => {
    const { result } = await go(pretend({ adapters: async () => [{ ...eth, name: 'wg0', mac: '', type: 'vpn' }] }), ['127.0.1.2-4']);
    expect(result.asked).toEqual({ near: 0, far: 0, tunnel: 3 });
  });
  it('says when this computer can’t ping', async () => {
    expect((await go(pretend({ ping: async () => null }), ['127.0.1.2-3'])).result.pingMissing).toBe(true);
  });
});

describe('stopping', () => {
  it('stops within moments, whatever it is doing', async () => {
    for (const adapters of [[eth], []]) {
      const stop = new AbortController();
      setTimeout(() => stop.abort(), 60);
      const at = performance.now();
      const slow = pretend({ patience: 1, adapters: async () => adapters, ping: async () => (_ip, _ms, signal) => new Promise((ok) => { signal?.addEventListener('abort', () => ok(null), { once: true }); }) });
      await expect(go(slow, undefined, { signal: stop.signal })).rejects.toMatchObject({ name: 'AbortError' });
      expect(performance.now() - at).toBeLessThan(700);
    }
  });
  it('keeps saying how far it has got, also through a long wait for pings', async () => {
    for (const adapters of [[eth], []]) { // on this computer's own network, and beyond a router
      const heard: [part: number, note: string][] = [];
      const during: number[] = [];
      const slow = async (): Promise<null> => { during.push(heard.at(-1)?.[0] ?? -1); await pause(2); return null; };
      await go(pretend({ adapters: async () => adapters, readArp: async () => Array.from({ length: 13 }, (_, i) => entry(i + 1)), ping: async () => slow }), undefined, { speed: 'gentle', onProgress: (p: number, note: string) => heard.push([p, note]) });
      expect(heard[0]).toEqual([0, adapters.length ? 'Calling 13 addresses, 1 answered so far' : 'Calling 14 addresses, 0 answered so far']);
      expect(during).toHaveLength(adapters.length ? 13 : 14);
      expect(during.at(-1)).toBeGreaterThan(during[0]);
    }
  });
  it('reports how far it has got', async () => {
    const parts: number[] = [];
    await go(pretend({ readArp: async () => [entry(1)] }), undefined, { onProgress: (p: number, note: string) => { parts.push(p); expect(note.length).toBeLessThan(200); } });
    expect(parts.every((p, i) => p >= 0 && p <= 1 && (i === 0 || p >= parts[i - 1]))).toBe(true);
    expect(parts.at(-1)).toBeGreaterThan(0.9);
  });
});
