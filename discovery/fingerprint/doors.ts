// Step 5 of a scan: which common doors are open, and what is behind them.
//
// This is a short, careful list. Printers' raw ports get a connection and nothing else, industrial ports are never
// touched, and nothing here ever tries to log in. See 'Gentle' in docs/DESIGN.md.
import { count } from '../../shared/words.ts';
import { type Clue, clue } from '../names/clues.ts';
import type { Speed } from '../net/sweep.ts';
import type { System } from '../net/system.ts';
import { knock, overhear } from '../net/tcp.ts';
import { eachLimit, pacer } from '../net/timing.ts';
import { lookAtPage } from './web.ts';

type Look = 'page' | 'greeting' | 'nothing';
/** The port, what people use it for, and whether to look inside. */
const DOORS: [port: number, name: string, look: Look][] = [
  [80, 'Web page', 'page'], [443, 'Web page', 'page'], [8080, 'Web page', 'page'], [8443, 'Web page', 'page'],
  [22, 'Remote login', 'greeting'], [23, 'Remote login, without a lock', 'nothing'],
  [445, 'File sharing', 'nothing'], [548, 'File sharing', 'nothing'], [3389, 'Remote desktop', 'nothing'], [5900, 'Screen sharing', 'nothing'],
  [515, 'Printing', 'nothing'], [631, 'Printing', 'nothing'], [9100, 'Printing', 'nothing'],
  [554, 'Camera video', 'nothing'], [5060, 'Calls', 'nothing'], [8008, 'Casting', 'nothing'], [8009, 'Casting', 'nothing'],
  [5000, 'Web page', 'page'], [5001, 'Web page', 'page'], [8006, 'Virtual machines (Proxmox)', 'page'], [8123, 'Home Assistant', 'page'], [32_400, 'Plex', 'page'],
  [1883, 'Messages between smart devices', 'nothing'], [8291, 'MikroTik setup', 'nothing'], [62_078, 'Phone sync', 'nothing'],
];
const PAGES_FIRST = [443, 8443, 5001, 8006, 80, 8080, 5000, 8123, 32_400]; // which page to offer people, best first

/** Some of their equipment stops when it is asked too much, so only its web page is tried, one door at a time. */
const MACHINERY = /rockwell|allen.?bradley|siemens|schneider|omron|beckhoff|phoenix contact|wago|yokogawa|\babb\b|mitsubishi electric|emerson|keyence|b&r|pilz|festo|danfoss|johnson controls|honeywell|carel|delta electronics|advantech|moxa/i;

const PACE = {
  gentle: { hosts: 6, doors: 1, perSecond: 30 },
  normal: { hosts: 48, doors: 5, perSecond: 600 },
};
const NEAR = 800;
const FAR = 1600;

export type DoorOptions = {
  system: System;
  hosts: { ip: string; maker: string; near: boolean }[];
  speed: Speed;
  signal?: AbortSignal;
  onClue(clue: Clue): void;
  onProgress(progress: number, note: string): void;
};

/** The operating system behind a remote login greeting, or ''. */
export function systemFromGreeting(line: string): string {
  const known: [RegExp, string][] = [
    [/raspbian/i, 'Raspberry Pi OS'], [/ubuntu/i, 'Ubuntu Linux'], [/debian/i, 'Debian Linux'], [/for_windows/i, 'Windows'], [/freebsd/i, 'FreeBSD'],
    [/rosssh/i, 'RouterOS'], [/cisco/i, 'Cisco IOS'], [/mpssh/i, 'HP iLO'], [/huawei/i, 'Huawei VRP'], [/dropbear/i, 'Small Linux'],
  ];
  return line.startsWith('SSH-') ? known.find(([r]) => r.test(line))?.[1] ?? '' : '';
}

export async function tryDoors(o: DoorOptions): Promise<Clue[]> {
  const { system, signal, hosts } = o;
  const pace = PACE[o.speed];
  const turn = pacer(pace.perSecond);
  const out: Clue[] = [];
  let [done, open] = [0, 0];

  await eachLimit(hosts, pace.hosts, signal, async ({ ip, maker, near }) => {
    const careful = MACHINERY.test(maker);
    const doors = careful ? DOORS.slice(0, 2) : DOORS;
    const found: typeof DOORS = [];
    await eachLimit(doors, careful ? 1 : pace.doors, signal, async (door) => {
      await turn(signal);
      if (await knock(system, ip, door[0], near ? NEAR : FAR, signal) === 'open') found.push(door);
    });
    // Some firewalls say yes to every door on behalf of everyone. That tells us nothing.
    const believable = found.length < doors.length * 0.8 || careful;
    const clues: Clue[] = [];
    if (believable) for (const [port, name, look] of found.sort((a, b) => a[0] - b[0])) {
      const service = { port, proto: 'tcp' as const, name, detail: '' };
      if (look === 'page') {
        const behind = await lookAtPage(system, ip, port, signal);
        clues.push(behind ? { ...behind.clue, link: behind.works ? behind.clue.link : '', services: [{ ...behind.clue.services[0], name }] } : clue(ip, 'web', { services: [service] }));
      } else {
        const line = look === 'greeting' ? await overhear(system, ip, port, NEAR * 2, signal) : '';
        clues.push(clue(ip, 'web', { services: [{ ...service, detail: line.replace(/^SSH-[\d.]+-/, '') }], said: [line], system: systemFromGreeting(line) }));
      }
    }
    // One link per device, to the page people most likely want.
    const best = PAGES_FIRST.map((p) => clues.find((c) => c.link && c.services[0].port === p)).find((c) => c);
    for (const c of clues) { if (c !== best) c.link = ''; out.push(c); o.onClue(c); }
    done++;
    if (found.length && believable) open++;
    o.onProgress(done / hosts.length, `Looked at ${count(done, 'device', 'devices')}, ${open} with something open`);
  });
  return out;
}
