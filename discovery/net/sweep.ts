// Step 2 of a scan: calls every address and notes who is there.
//
// On a network this computer is on, a stray datagram to a dead port makes the operating system ask "who has this
// address?" for us. Every device has to answer that to use the network at all, so it finds the ones that ignore ping.
// Beyond a router there is no such trick, so there we ping, then knock on a few common doors.
import { count } from '../../shared/words.ts';
import { type TargetPlan, addressesIn, intToIp, inCidr, maskBits, reservedIn } from './addresses.ts';
import { A_FEW, type Answer, type Sign, isProven } from './group.ts';
import { type Adapter, isTunnel } from './interfaces.ts';
import type { System } from './system.ts';
import { knock } from './tcp.ts';
import { eachLimit, pacer, pause } from './timing.ts';
import { openMailbox } from './udp.ts';

export type Speed = 'gentle' | 'normal';
const WINDOWS = process.platform === 'win32';
const PACE = {
  gentle: { nudges: 60, pings: 8, knocks: 6, timeout: 1500 },
  // Every silent address sits in the computer's table of neighbours for a few seconds. Linux has room for about 1,000 and
  // Windows for 256, shared with everything else the computer is doing, so go slowly enough never to fill it.
  // Each ping is a program of its own, which Windows is slow to start.
  normal: { nudges: WINDOWS ? 80 : 200, pings: WINDOWS ? 32 : 64, knocks: 48, timeout: 1000 },
};

const DEAD_PORT = 9; // 'discard': by definition nobody minds what arrives there
const DOORS = [443, 80, 22, 445];
const LOOK_EVERY = 400; // ms between looks at the table while calling
const SETTLE = 700;
const LAST_CHANCE = 1500; // a sleeping phone can take more than a second to answer
const ONCE_IS_ENOUGH = 4096; // above this, calling everyone twice takes too long
const MOST_PER_DEVICE = 1024;
const SOCKETS = 8;

export type SweepOptions = {
  system: System;
  plan: TargetPlan;
  adapters: Adapter[];
  speed: Speed;
  signal?: AbortSignal;
  /** Once for each address, as soon as something is known to be there. Not for ones the computer only remembers. */
  onAnswer(answer: Answer): void;
  onProgress(progress: number, note: string): void;
};
export type Swept = {
  answers: Map<string, Answer>;
  /** How many addresses were on this computer's own networks, beyond a router, and beyond a tunnel such as a VPN. */
  asked: { near: number; far: number; tunnel: number };
  pingMissing: boolean;
};

export async function sweep(o: SweepOptions): Promise<Swept> {
  const { system, signal, adapters } = o;
  const pace = PACE[o.speed];
  const rest = (ms: number): Promise<void> => pause(ms * system.patience, signal);
  const answers = new Map<string, Answer>();
  const told = new Set<string>();
  const near = new Set<string>();
  const far: string[] = [];
  const asked = { near: 0, far: 0, tunnel: 0 };

  const tell = (a: Answer): void => { if (!told.has(a.ip)) { told.add(a.ip); o.onAnswer(a); } };
  const see = (ip: string, sign: Sign, extra: Partial<Answer> = {}): void => {
    const a: Answer = answers.get(ip) ?? { ip, mac: '', rtt: null, signs: new Set() };
    answers.set(ip, Object.assign(a, extra));
    a.signs.add(sign);
    if (sign !== 'remembered') tell(a);
  };

  const reserved = new Set(adapters.flatMap((a) => reservedIn(a.cidr)));
  const own = new Map(adapters.map((a) => [a.ip, a]));
  // Sorting 65,000 addresses into networks: work out each network's edges once.
  const networks = [...adapters].sort((a, b) => maskBits(b.cidr) - maskBits(a.cidr));
  for (const n of addressesIn(o.plan)) {
    const ip = intToIp(n);
    const me = own.get(ip);
    if (me) { see(ip, 'self', { mac: me.mac }); continue; }
    if (reserved.has(n)) continue;
    const via = networks.find((a) => inCidr(ip, a.cidr));
    if (via && !isTunnel(via)) { near.add(ip); asked.near++; continue; }
    far.push(ip);
    if (via) asked.tunnel++; else asked.far++;
  }

  // Calls count once each, then again for the ping and knock that follow.
  const total = Math.max(1, near.size * 2 + far.length * 2);
  let done = 0;
  const step = (n = 1): void => {
    done += n;
    o.onProgress(Math.min(1, done / total), `Calling ${count(near.size + far.length, 'address', 'addresses')}, ${told.size} answered so far`);
  };

  const ping = near.size + far.length ? await system.ping() : null;
  const pingAll = async (list: string[]): Promise<void> => {
    if (ping) await eachLimit(list, pace.pings, signal, async (ip) => {
      const rtt = await ping(ip, pace.timeout, signal);
      if (rtt != null) see(ip, 'ping', { rtt });
    });
  };
  const knockAll = async (list: string[]): Promise<void> => {
    // A few doors each when there are not many. Thousands of silent addresses only get the likeliest, or none at all.
    const doors = list.length <= 1024 ? DOORS : list.length <= 8192 ? [443, 445] : [];
    await eachLimit(list, pace.knocks, signal, async (ip) => {
      const heard = await Promise.all(doors.map((port) => knock(system, ip, port, pace.timeout, signal)));
      // Some firewalls open every door themselves, on behalf of addresses nobody has. That proves no more than a refusal.
      const all = doors.length > 2 && heard.every((h) => h === 'open');
      if (heard.includes('open') && !all) see(ip, 'open');
      else if (heard.some((h) => h !== 'silent')) see(ip, 'refused');
      step();
    });
  };

  /** Finds everything on our own networks. False when this computer keeps no table we can read. */
  const callNeighbours = async (): Promise<boolean> => {
    const table = (): Promise<{ ip: string; mac: string }[]> => system.readArp(signal).catch(() => []);
    const before = new Set((await table()).map((e) => e.ip));
    let readable = before.size > 0;
    const look = async (): Promise<void> => {
      for (const e of await table()) {
        readable = true;
        if (near.has(e.ip)) see(e.ip, before.has(e.ip) ? 'remembered' : 'arp', { mac: e.mac });
      }
    };
    // Linux keeps each datagram until its address answers or 3 s have passed, and one socket can only hold about 200.
    const boxes = (await Promise.all(Array.from({ length: SOCKETS }, () => openMailbox(system, {})))).filter((b) => b != null);
    if (!boxes.length) return false;
    let next = 0;
    try {
      const turn = pacer(pace.nudges);
      const nudge = async (list: string[], worth: number): Promise<void> => {
        let looked = performance.now();
        for (const ip of list) {
          await turn(signal);
          await boxes[next++ % boxes.length].send(Buffer.alloc(0), ip, DEAD_PORT);
          step(worth);
          if (performance.now() - looked < LOOK_EVERY) continue;
          await look();
          looked = performance.now();
        }
      };
      const twice = near.size <= ONCE_IS_ENOUGH;
      await nudge([...near], twice ? 1 : 1.5);
      await rest(SETTLE);
      await look();
      if (twice) await nudge([...near].filter((ip) => !answers.has(ip)), 0.5);
      await rest(LAST_CHANCE);
      await look();
    } finally { await Promise.all(boxes.map((b) => b.close())); }
    return readable;
  };

  if (near.size) {
    if (await callNeighbours()) {
      const crowds = Map.groupBy([...answers.values()].filter((a) => near.has(a.ip)), (a) => a.mac);
      // One device answering for thousands of addresses is a router speaking for them. No need to try every one.
      const found = [...crowds.values()].flatMap((group) => group.slice(0, MOST_PER_DEVICE));
      await pingAll(found.map((a) => a.ip));
      await knockAll(found.filter((a) => !isProven(a) && (!a.signs.has('arp') || crowds.get(a.mac)!.length > A_FEW)).map((a) => a.ip));
      done = Math.max(done, near.size * 2);
      step(0);
    } else far.push(...near);
  }
  if (far.length) {
    await pingAll(far);
    done = Math.max(done, total - far.length);
    await knockAll(far.filter((ip) => !answers.has(ip)));
  }
  done = total;
  step(0);
  return { answers, asked, pingMissing: !ping && near.size + far.length > 0 };
}
