// Step 2 of a scan: calls every address and notes who is there.
//
// On a network this computer is on, a nudge finds every device, even the ones that ignore ping. See ./nudge.ts.
// Beyond a router there is no such trick, so there we ping, then knock on a few common doors.
import { type TargetPlan, addressesIn, intToIp, inCidr, maskBits, reservedIn } from '../../shared/addresses.ts';
import { count } from '../../shared/words.ts';
import { A_FEW, type Answer, type Sign, isProven } from './group.ts';
import { type Adapter, isTunnel } from './interfaces.ts';
import { openNudger } from './nudge.ts';
import type { System } from './system.ts';
import { knock } from './tcp.ts';
import { eachLimit, pause } from './timing.ts';

export type Speed = 'gentle' | 'normal';
/** How many pings and knocks go on at once, and how long each may take, in ms. */
export function paceOf(speed: Speed, platform: string = process.platform): { pings: number; pingWait: number; knocks: number; knockWait: number } {
  const windows = platform === 'win32';
  const wait = speed === 'gentle' ? 1500 : 1000;
  return {
    pings: speed === 'gentle' ? 8 : windows ? 32 : 64, pingWait: wait, // each ping is a program of its own, which Windows is slow to start
    knocks: speed === 'gentle' ? 6 : 48, knockWait: windows ? 2500 : wait, // Windows tries a door that was shut on it twice more, and only says so after 2 s
  };
}

const DOORS = [443, 80, 22, 445];
const LOOK_EVERY = 400; // ms between looks at the table while calling
const SETTLE = 700;
const LAST_CHANCE = 1500; // a sleeping phone can take more than a second to answer
const ONCE_IS_ENOUGH = 4096; // above this, calling everyone twice takes too long
const MOST_PER_DEVICE = 1024;
const MOST_KNOCKED = 8192; // above this, waiting at every silent door takes too long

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
  const pace = paceOf(o.speed);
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

  const all = near.size + far.length;
  let bar = 0; // how far we have got, up to 1
  const say = (): void => o.onProgress(Math.min(1, bar), `Calling ${count(all, 'address', 'addresses')}, ${told.size} answered so far`);
  /** Moves the bar on to `until` in so many steps. */
  const towards = (until: number, steps: number): (() => void) => {
    const size = Math.max(0, until - bar) / Math.max(1, steps);
    return () => { bar += size; say(); };
  };
  say();

  const ping = all ? await system.ping() : null;
  const pingAll = async (list: string[], until: number): Promise<void> => {
    const step = towards(until, list.length);
    if (ping) await eachLimit(list, pace.pings, signal, async (ip) => {
      let ttl: number | undefined;
      const rtt = await ping(ip, pace.pingWait, signal, (n) => { ttl = n; });
      if (rtt != null) see(ip, 'ping', { rtt, ttl });
      step();
    });
  };
  const knockAll = async (list: string[], until: number): Promise<void> => {
    // A few doors each when there are not many. Thousands of silent addresses only get the likeliest, or none at all.
    const doors = list.length <= 1024 ? DOORS : list.length <= MOST_KNOCKED ? [443, 445] : [];
    const step = towards(until, list.length);
    await eachLimit(list, pace.knocks, signal, async (ip) => {
      const heard = await Promise.all(doors.map((port) => knock(system, ip, port, pace.knockWait, signal)));
      // Some firewalls open every door themselves, on behalf of addresses nobody has. That proves no more than a refusal.
      const everyDoor = doors.length > 2 && heard.every((h) => h === 'open');
      if (heard.includes('open') && !everyDoor) see(ip, 'open');
      else if (heard.some((h) => h !== 'silent')) see(ip, 'refused');
      step();
    });
  };

  /** Finds everything on our own networks. False when this computer keeps no table we can read. */
  const callNeighbours = async (until: number): Promise<boolean> => {
    const table = (): Promise<{ ip: string; mac: string }[]> => system.readArp(signal).catch(() => []);
    const before = new Set((await table()).map((e) => e.ip));
    let readable = before.size > 0;
    const look = async (): Promise<void> => {
      for (const e of await table()) {
        readable = true;
        if (near.has(e.ip)) see(e.ip, before.has(e.ip) ? 'remembered' : 'arp', { mac: e.mac });
      }
    };
    const nudger = await openNudger(system, o.speed, signal);
    if (!nudger) return false;
    try {
      const nudgeAll = async (list: string[], upTo: number): Promise<void> => {
        const step = towards(upTo, list.length);
        let looked = performance.now();
        for (const ip of list) {
          await nudger.nudge(ip);
          step();
          if (performance.now() - looked < LOOK_EVERY) continue;
          await look();
          looked = performance.now();
        }
      };
      const twice = near.size <= ONCE_IS_ENOUGH;
      await nudgeAll([...near], twice ? until * 0.7 : until);
      await rest(SETTLE);
      await look();
      if (twice) await nudgeAll([...near].filter((ip) => !answers.has(ip)), until);
      await rest(LAST_CHANCE);
      await look();
    } finally { await nudger.close(); }
    return readable;
  };

  if (near.size) {
    const share = near.size / all;
    if (await callNeighbours(share * 0.75)) {
      const crowds = Map.groupBy([...answers.values()].filter((a) => near.has(a.ip)), (a) => a.mac);
      // One device answering for thousands of addresses is a router speaking for them. No need to try every one.
      const found = [...crowds.values()].flatMap((group) => group.slice(0, MOST_PER_DEVICE));
      await pingAll(found.map((a) => a.ip), share * 0.9);
      await knockAll(found.filter((a) => !isProven(a) && (!a.signs.has('arp') || crowds.get(a.mac)!.length > A_FEW)).map((a) => a.ip), share);
    } else far.push(...near);
  }
  if (far.length) {
    await pingAll(far, bar + (1 - bar) * (far.length > MOST_KNOCKED ? 0.95 : 0.5));
    await knockAll(far.filter((ip) => !answers.has(ip)), 1);
  }
  bar = 1;
  say();
  return { answers, asked, pingMissing: !ping && all > 0 };
}
