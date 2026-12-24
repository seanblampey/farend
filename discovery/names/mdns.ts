// mDNS, which Apple calls Bonjour: devices calling out what they are and what they offer.
// Answers arrive in pieces, from the device itself or passed on by a router, so everything is noted down first and
// matched up at the end.
import type { Service } from '../../shared/schema.ts';
import { type Clue, clue, pageLink } from './clues.ts';
import { bringsOthers, meaningOf } from './mdns-types.ts';
import { type Question, askDns, readRecords, reverseName } from './records.ts';

const ALL_TYPES = '_services._dns-sd._udp.local';
/** Worth asking for by name, because plenty of devices never answer 'what do you have?'. */
const COMMON = [
  '_device-info._tcp', '_workstation._tcp', '_http._tcp', '_ipp._tcp', '_printer._tcp', '_googlecast._tcp', '_airplay._tcp', '_raop._tcp',
  '_hap._tcp', '_smb._tcp', '_ssh._tcp', '_sonos._tcp', '_companion-link._tcp', '_esphomelib._tcp', '_shelly._tcp', '_axis-video._tcp',
];
const PER_PACKET = 8;
const PER_SENDER = 64;
const MOST_INSTANCES = 4000;
const NAMES_EACH = 8;

const ptr = (types: string[]): Question[] => types.map((t) => ({ name: `${t}.local`, type: 'PTR' }));

/** The first questions, for one device or, without an address, for everyone at once. */
export function mdnsQuestions(ip = ''): Buffer[] {
  const opening: Question[] = [{ name: ALL_TYPES, type: 'PTR' }];
  if (ip) opening.push({ name: reverseName(ip), type: 'PTR' });
  return [askDns(opening), ...pack(ptr(COMMON))];
}
function pack(questions: Question[]): Buffer[] {
  const out: Buffer[] = [];
  for (let i = 0; i < questions.length; i += PER_PACKET) out.push(askDns(questions.slice(i, i + PER_PACKET)));
  return out;
}

type Instance = { label: string; type: string; senders: Set<string>; target: string; port: number; text: Map<string, string> | null };
type Sender = { types: Set<string>; instances: Set<string>; /** Addresses it vouched for. */ addresses: Set<string>; asked: Set<string> };

const lower = (s: string): string => s.toLowerCase().replace(/\.$/, '');

export type MdnsNotes = {
  read(from: string, data: Buffer): void;
  /** What is still missing, and who to ask for it. */
  followUps(): { ip: string; packets: Buffer[] }[];
  /** What we know so far about these addresses. */
  clues(live: Set<string>): Clue[];
};

export function mdnsNotes(): MdnsNotes {
  const senders = new Map<string, Sender>();
  const instances = new Map<string, Instance>();
  const addresses = new Map<string, Set<string>>();
  const names = new Map<string, string[]>(); // as written, for each address

  const sender = (ip: string): Sender => {
    let s = senders.get(ip);
    if (!s) senders.set(ip, s = { types: new Set(), instances: new Set(), addresses: new Set(), asked: new Set(COMMON) });
    return s;
  };
  const noteAddress = (from: string, name: string, ip: string): void => {
    const key = lower(name);
    const vouched = sender(from).addresses;
    if (vouched.size < PER_SENDER * 8) vouched.add(ip);
    if (!addresses.has(key) && addresses.size < MOST_INSTANCES) addresses.set(key, new Set());
    const known = addresses.get(key);
    if (known && known.size < 8) known.add(ip);
    if (!known?.has(ip) || !key.endsWith('.local')) return;
    // Only a few are kept, so what a device calls itself goes in front of what others call it.
    const had = names.get(ip) ?? [];
    names.set(ip, [...new Set(from === ip ? [name, ...had] : [...had, name])].slice(0, NAMES_EACH));
  };
  const instance = (from: string, name: string): Instance | null => {
    const m = /^(.+)\.(_[a-z0-9-]+\._(?:tcp|udp))\.local$/i.exec(name.replace(/\.$/, ''));
    if (!m) return null;
    const key = lower(name);
    const mine = sender(from).instances;
    if (!instances.has(key)) {
      if (mine.size >= PER_SENDER || instances.size >= MOST_INSTANCES) return null;
      instances.set(key, { label: m[1], type: m[2].toLowerCase(), senders: new Set(), target: '', port: 0, text: null });
    }
    mine.add(key);
    const i = instances.get(key)!;
    if (i.senders.size < 8) i.senders.add(from);
    return i;
  };

  /** Which device an instance lives on, or '' when it is somewhere we are not looking. */
  const homeOf = (i: Instance, live: Set<string>): string => {
    const known = i.target ? addresses.get(lower(i.target)) : undefined;
    if (known?.size) return [...i.senders].find((s) => known.has(s) && live.has(s)) ?? [...known].find((ip) => live.has(ip)) ?? '';
    // Nobody said where it is, so it is on whoever told us, unless that is a router passing on other devices' answers.
    const only = i.senders.size === 1 ? [...i.senders][0] : '';
    const others = [...(senders.get(only)?.addresses ?? [])].filter((ip) => ip !== only).length;
    return live.has(only) && others < 2 ? only : '';
  };

  return {
    read(from, data) {
      for (const r of readRecords(data)) {
        if (r.type === 'A') { noteAddress(from, r.name, r.ip); continue; }
        if (r.type === 'SRV') { const i = instance(from, r.name); if (i) { i.target = r.to; i.port = r.port; } continue; }
        if (r.type === 'TXT') { const i = instance(from, r.name); if (i) i.text = r.text; continue; }
        const reversed = /^(\d+)\.(\d+)\.(\d+)\.(\d+)\.in-addr\.arpa$/i.exec(lower(r.name));
        if (reversed) noteAddress(from, r.to, reversed.slice(1).reverse().join('.'));
        else if (lower(r.name) === ALL_TYPES) {
          const type = lower(r.to).replace(/\.local$/, '');
          if (/^_[a-z0-9-]+\._(tcp|udp)$/.test(type) && sender(from).types.size < PER_SENDER) sender(from).types.add(type);
        } else instance(from, r.to);
      }
    },

    followUps() {
      const out: { ip: string; packets: Buffer[] }[] = [];
      for (const [ip, s] of senders) {
        const types = [...s.types].filter((t) => !s.asked.has(t)).slice(0, 24);
        for (const t of types) s.asked.add(t);
        const gaps: Question[] = [];
        for (const key of s.instances) {
          const i = instances.get(key)!;
          if (s.asked.has(key) || i.label.includes('.') || gaps.length > 24) continue; // a dot inside a name can't be asked for
          s.asked.add(key);
          const name = `${i.label}.${i.type}.local`;
          if (!i.target) gaps.push({ name, type: 'SRV' });
          if (!i.text) gaps.push({ name, type: 'TXT' });
          if (i.target && !addresses.has(lower(i.target))) gaps.push({ name: i.target, type: 'A' });
        }
        const packets = pack([...ptr(types), ...gaps]);
        if (packets.length) out.push({ ip, packets });
      }
      return out;
    },

    clues(live) {
      const out: Clue[] = [];
      const found = [...instances.values()].map((i) => ({ ...i, text: i.text ?? new Map<string, string>(), ip: homeOf(i, live) })).filter((i) => i.ip);
      const forOthers = new Set(found.filter((i) => bringsOthers(i.type, i.text)).map((i) => i.ip));
      for (const { ip, type, label, text, port } of found) {
        const meaning = meaningOf(type, label, text, forOthers.has(ip));
        if (!meaning) continue;
        const { service, page, ...rest } = meaning;
        const services: Service[] = service && port ? [{ port, proto: type.endsWith('_udp') ? 'udp' : 'tcp', name: service, detail: '' }] : [];
        out.push(clue(ip, 'mdns', { ...rest, services, link: page && port ? pageLink(ip, port, page.secure, page.path) : '' }));
      }
      for (const [ip, list] of names) if (live.has(ip)) for (const name of list) out.push(clue(ip, 'mdns', { name: name.replace(/\.local\.?$/i, '') }));
      return out;
    },
  };
}
