// Step 4 of a scan: asks every device what it is called, in every language devices speak.
//
// Where the network has a way to ask everyone at once, we use it. We also ask each device directly, because a firewall
// on this computer often throws away answers to the first kind of question.
import { intToIp, reservedIn } from '../../shared/addresses.ts';
import { count } from '../../shared/words.ts';
import { getPage } from '../net/http.ts';
import type { Adapter } from '../net/interfaces.ts';
import type { Speed } from '../net/sweep.ts';
import type { System } from '../net/system.ts';
import { checkStopped, crew, pacer, pause } from '../net/timing.ts';
import { type Mailbox, type MailboxOptions, openMailbox } from '../net/udp.ts';
import { type Clue, isEmpty } from './clues.ts';
import { reverseLookups } from './dns.ts';
import { MIKROTIK_QUESTION, UBIQUITI_QUESTIONS, readMikrotik, readUbiquiti } from './gear.ts';
import { mdnsNotes, mdnsQuestions } from './mdns.ts';
import { NETBIOS_QUESTION, readNetbios } from './netbios.ts';
import { readDescription, readUpnp, upnpQuestion } from './upnp.ts';
import { readWsd, readWsdDetails, wsdDetailsRequest, wsdQuestions } from './wsd.ts';

/** Questions a second: altogether, and to any one device, so small ones can keep up. */
const PACE = { gentle: { all: 60, each: 10 }, normal: { all: 600, each: 30 } };
const FIRST_WAIT = 1500; // answers to everyone's question are spread over a second on purpose
const LAST_WAIT = 1500;
const FETCHES = 8;
const PAGES_PER_DEVICE = 3;
const PAGE_WAIT = 3000;
const MOST_CLUES = 200; // from one device

export type NamesOptions = {
  system: System;
  /** Addresses that answered. */
  live: Iterable<string>;
  /** Is this one of the addresses we were asked to look at? */
  wanted(ip: string): boolean;
  /** This computer's own networks among them. */
  adapters: Adapter[];
  /** Their routers. */
  gateways: string[];
  speed: Speed;
  signal?: AbortSignal;
  /** As soon as something is known. The same clue may come twice. */
  onClue(clue: Clue): void;
  onProgress(progress: number, note: string): void;
};
export type Names = { clues: Clue[]; /** Addresses that were silent before but answered now. */ late: string[] };

type Language = {
  port: number;
  /** How to reach everyone at once, and how many routers that may cross. */
  everyone: 'mdns' | 'ssdp' | 'broadcast' | '';
  ttl?: number;
  questions(to: string): Buffer[];
  read(from: string, data: Buffer): void;
};

export async function askNames(o: NamesOptions): Promise<Names> {
  const { system, signal, adapters } = o;
  const live = new Set(o.live);
  const late = new Set<string>();
  const clues = new Map<string, Clue>();
  const told = new Map<string, number>(); // clues per device
  const notes = mdnsNotes();
  const fetches = crew(FETCHES);
  const fetched = new Map<string, Set<string>>();

  const add = (c: Clue | null): void => {
    if (!c || isEmpty(c) || !live.has(c.ip)) return;
    const key = JSON.stringify(c);
    const soFar = told.get(c.ip) ?? 0;
    if (clues.has(key) || soFar >= MOST_CLUES) return;
    clues.set(key, c);
    told.set(c.ip, soFar + 1);
    o.onClue(c);
  };
  /** Each page once, and only a few from any device. Anyone at all may answer a question to everyone, so strangers get no visit. */
  const fetchOnce = (ip: string, where: string, job: () => Promise<void>): void => {
    if (!live.has(ip)) return;
    const pages = fetched.get(ip) ?? new Set();
    fetched.set(ip, pages);
    if (pages.has(where) || pages.size >= PAGES_PER_DEVICE) return;
    pages.add(where);
    fetches.add(job);
  };

  const mdns: Language = { port: 5353, everyone: 'mdns', ttl: 255, questions: mdnsQuestions, read: notes.read };
  const languages: Language[] = [
    mdns,
    { port: 137, everyone: '', questions: () => [NETBIOS_QUESTION], read: (ip, data) => add(readNetbios(ip, data)) },
    { port: 1900, everyone: 'ssdp', ttl: 2, questions: (to) => [upnpQuestion(to), upnpQuestion(to, 'ssdp:all')], read: (ip, data) => {
      const answer = readUpnp(ip, data);
      if (!answer) return;
      add(answer.clue);
      const { page } = answer;
      if (page) fetchOnce(ip, `${page.port}${page.path}`, async () => {
        const got = await getPage(system, page, { path: page.path, timeout: PAGE_WAIT, signal });
        if (got?.status === 200) add(readDescription(ip, page, got.body));
      });
    } },
    { port: 3702, everyone: 'ssdp', ttl: 1, questions: wsdQuestions, read: (ip, data) => {
      const answer = readWsd(ip, data);
      if (!answer) return;
      add(answer.clue);
      const ask = answer.details;
      if (ask) fetchOnce(ip, `${ask.page.port}${ask.page.path}`, async () => {
        const got = await getPage(system, ask.page, { path: ask.page.path, method: 'POST', type: 'application/soap+xml', body: wsdDetailsRequest(ask.id), timeout: PAGE_WAIT, signal });
        if (got) add(readWsdDetails(ip, got.body));
      });
    } },
    { port: 10_001, everyone: 'broadcast', questions: () => UBIQUITI_QUESTIONS, read: (ip, data) => add(readUbiquiti(ip, data)) },
    { port: 5678, everyone: 'broadcast', questions: () => [MIKROTIK_QUESTION], read: (ip, data) => add(readMikrotik(ip, data)) },
  ];

  const boxes: Mailbox[] = [];
  const open = async (l: Language, how: Omit<MailboxOptions, 'onMail'>): Promise<Mailbox | null> => {
    const box = await openMailbox(system, { ...how, onMail: (from, data) => {
      // Asleep during the sweep, awake now. Anyone who answers is there.
      if (!live.has(from) && o.wanted(from)) { live.add(from); late.add(from); }
      l.read(from, data);
    } });
    if (box) boxes.push(box);
    return box;
  };

  const { all, each } = PACE[o.speed];
  const turn = pacer(Math.min(all, each * Math.max(2, live.size)));
  const rest = (ms: number): Promise<void> => pause(ms * system.patience, signal);
  const mdnsClues = (): void => { for (const c of notes.clues(live)) add(c); };
  let [done, total] = [0, 1];
  const step = (): void => {
    done++;
    o.onProgress(Math.min(1, done / total), `Asked ${count(live.size, 'device', 'devices')} for ${live.size === 1 ? 'its name' : 'their names'}, ${told.size} answered so far`);
  };

  try {
    const direct = new Map<Language, Mailbox>();
    for (const l of languages) { const box = await open(l, l === mdns ? { ttl: l.ttl } : {}); if (box) direct.set(l, box); }
    const askDevice = async (l: Language, ip: string, packets: Buffer[]): Promise<void> => {
      for (const p of packets) { await turn(signal); await direct.get(l)?.send(p, ip, l.port); }
    };

    const everyone: { box: Mailbox; to: string; l: Language }[] = [];
    if (system.groups) for (const a of adapters) for (const l of languages) {
      if (!l.everyone) continue;
      const to = l.everyone === 'broadcast' ? reservedIn(a.cidr).map(intToIp)[1] ?? '' : system.groups[l.everyone];
      const box = to && await open(l, { address: a.ip, ttl: l.ttl });
      if (box) everyone.push({ box, to, l });
      // Some devices answer to the whole network instead of to whoever asked.
      if (l === mdns) await open(l, { port: system.port('', l.port, 'udp'), join: to, address: a.ip });
      if (l.port === 5678) await open(l, { port: system.port('', l.port, 'udp') });
    }
    const askEveryone = async (which: Language[]): Promise<void> => {
      for (const e of everyone) if (which.includes(e.l)) for (const q of e.l.questions(e.l.everyone === 'mdns' ? '' : e.to)) { await turn(signal); await e.box.send(q, e.to, e.l.port); }
    };

    const first = [...live];
    // One question to each device in turn, rather than many to one.
    const letters = languages.flatMap((l) => Array.from({ length: l.questions('').length }, (_, n) => first.map((ip) => ({ l, ip, n }))).flat());
    total = letters.length + first.length;

    await askEveryone(languages);
    const lookups = reverseLookups({ system, ips: first, gateways: o.gateways, signal, onDone: step }).then((list) => list.forEach(add));
    lookups.catch(() => {}); // looked at below, once the questions are out
    for (const { l, ip, n } of letters) { await askDevice(l, ip, [l.questions(ip)[n]]); step(); }
    await rest(FIRST_WAIT);
    mdnsClues();

    // Wi-Fi loses things. Ask again where nothing came back, and ask for whatever was left out of the first answers.
    await askEveryone([mdns]);
    for (const f of notes.followUps()) if (live.has(f.ip)) await askDevice(mdns, f.ip, f.packets);
    for (const l of languages.slice(0, 4)) for (const ip of first) if (!told.has(ip)) await askDevice(l, ip, l.questions(ip).slice(0, 1));
    await rest(LAST_WAIT);
    await lookups;
    await fetches.finish();
    mdnsClues();
    checkStopped(signal);
    return { clues: [...clues.values()], late: [...late] };
  } finally {
    await Promise.all(boxes.map((b) => b.close()));
    await fetches.finish();
  }
}
