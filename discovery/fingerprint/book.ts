// Everything we know about each device, gathered in one place as the steps of a scan add to it.
//
// Switches and consoles often know a device by another of its addresses than we do: a switch announces itself with one
// hardware address and answers with another, and beyond a router we only ever see IP addresses. So a device here goes by
// several keys, and whatever was said under any of them ends up in the same place.
import { isIP } from 'node:net';
import { Host, MAC_RE, type SwitchView } from '../../shared/schema.ts';
import { count } from '../../shared/words.ts';
import { hostKey, makeHost } from '../hosts.ts';
import type { Found } from '../net/group.ts';
import { isGroupMac, sameBlock, sharedBy } from '../net/mac.ts';
import { type Clue, clue, isEmpty } from '../names/clues.ts';
import type { HostHint } from '../switches.ts';
import { type Facts, describe } from './describe.ts';

export type Entry = Pick<Facts, 'mac' | 'ips' | 'rtt' | 'shared' | 'self' | 'wifiVia' | 'told' | 'online' | 'clues'> & {
  /** Every key it has gone by during this scan. */
  keys: Set<string>;
};

export const keyOf = (e: Pick<Entry, 'mac' | 'ips'>): string => hostKey(e.mac, e.ips[0] ?? '');

const blank = (mac: string, ips: string[]): Entry =>
  ({ mac, ips, rtt: null, shared: sharedBy(mac), self: false, wifiVia: '', told: [], online: false, clues: [], keys: new Set() });

export type Book = {
  /** Every device, as things stand. */
  entries(): Entry[];
  /** The same devices, with everything about them worked out. */
  hosts(at: string): Host[];
  /** Adds what switches and consoles said, creating devices we had not seen. */
  hear(hints: HostHint[]): void;
  /** Points each switch at its device, adding any that nobody had noticed. One answer for each switch. */
  seat(views: SwitchView[]): SwitchView[];
};

export type BookOptions = {
  found: Found[];
  clues: Clue[];
  /** IPv6 addresses, by hardware address. */
  ipv6?: Map<string, string[]>;
  /** Did we call this address ourselves? */
  called(ip: string): boolean;
  gateways: string[];
  /** This computer's name, and its own hardware addresses with the IP address that goes with each. */
  machine: string;
  own: Map<string, string>;
  makerOf(e: { mac: string; shared: string }): string;
  onProblem?(problem: unknown): void;
};

export function openBook({ found, clues, ipv6, called, gateways, machine, own, makerOf, onProblem }: BookOptions): Book {
  const all = new Set<Entry>();
  const byMac = new Map<string, Entry>();
  const byIp = new Map<string, Entry>();
  const byKey = new Map<string, Entry>();

  /** Makes sure the device can be found by everything it goes by. */
  const file = (e: Entry): void => {
    all.add(e);
    if (e.mac) byMac.set(e.mac, e);
    for (const ip of e.ips) byIp.set(ip, e);
    for (const key of [keyOf(e), ...e.ips.map((ip) => hostKey('', ip)), ...e.keys]) { e.keys.add(key); byKey.set(key, e); }
  };
  /** Two entries turned out to be one device. */
  const join = (into: Entry, gone: Entry): void => {
    all.delete(gone);
    into.ips.push(...gone.ips.filter((ip) => !into.ips.includes(ip)));
    into.clues.push(...gone.clues);
    into.told.push(...gone.told);
    into.rtt ??= gone.rtt;
    into.online ||= gone.online;
    into.self ||= gone.self;
    into.wifiVia ||= gone.wifiVia;
    for (const key of gone.keys) into.keys.add(key);
    file(into);
  };
  const learnMac = (e: Entry, mac: string): void => {
    e.mac = mac;
    e.shared = sharedBy(mac);
    if (own.has(mac)) e.self = true;
    file(e);
  };

  const cluesFor = Map.groupBy(clues, (c) => c.ip);
  for (const f of found) {
    const e: Entry = { ...blank(f.mac, [...f.ips, ...ipv6?.get(f.mac) ?? []]), rtt: f.rtt, shared: f.shared, self: f.self, online: true, clues: f.ips.flatMap((ip) => cluesFor.get(ip) ?? []) };
    // Beyond a router only the device itself can tell us its hardware address.
    const told = e.mac ? '' : e.clues.find((c) => c.mac)?.mac ?? '';
    const twin = byMac.get(told);
    if (twin) join(twin, e); else { file(e); if (told) learnMac(e, told); }
  }

  const place = (h: HostHint, mac: string, ip: string): Entry => {
    const [here, there] = [byMac.get(mac), byIp.get(ip)];
    if (here && there && here !== there && !there.mac) join(here, there);
    if (here) return here;
    // Something else is known to be at that address. A device's own hardware addresses are nearly alike, so if these are, and
    // it is there now, it is one device. If not, it is somebody who used to have the address, or claims one it doesn't have.
    if (there && (!mac || !there.mac || (h.online && sameBlock(mac, there.mac)))) {
      if (mac && !there.mac) learnMac(there, mac);
      return there;
    }
    const e = blank(mac, own.has(mac) ? [own.get(mac)!] : []);
    e.self = own.has(mac);
    return e;
  };

  return {
    entries: () => [...all],
    hosts: (at) => [...all].map((e) => {
      // One device that can't be described must not cost us the rest.
      try {
        return Host.parse(describe({ ...e, maker: makerOf(e), gateway: e.ips.some((ip) => gateways.includes(ip)), machine: e.self ? machine : '' }, at));
      } catch (problem) {
        onProblem?.(problem);
        return makeHost({ mac: e.mac, ips: e.ips.slice(0, 64), online: e.online }, at);
      }
    }),
    hear(hints) {
      for (const h of hints) {
        const mac = MAC_RE.test(h.mac) && !isGroupMac(h.mac) && h.mac !== '00:00:00:00:00:00' ? h.mac : '';
        const ip = isIP(h.ip) ? h.ip : '';
        if (!mac && !ip) continue;
        const e = place(h, mac, ip);
        // An address we called ourselves without an answer is out of date. One we never called is news.
        if (ip && !byIp.has(ip) && !e.ips.includes(ip) && (!e.ips.length || (h.online && !called(ip)))) e.ips.push(ip);
        if (mac) { e.keys.add(hostKey(mac, '')); if (!byMac.has(mac)) byMac.set(mac, e); }
        const said = clue(ip || e.ips[0] || '', h.source, { name: h.name, maker: h.maker, model: h.model, system: h.system });
        if (!isEmpty(said)) e.clues.push(said);
        if (h.kind || h.because) e.told.push({ kind: h.kind, because: h.because || 'A switch or console says so' });
        e.wifiVia = h.wifiVia || e.wifiVia;
        e.online ||= h.online;
        file(e);
      }
      // Only now does every access point have its last key.
      for (const e of all) { const at = byKey.get(e.wifiVia); e.wifiVia = at && at !== e ? keyOf(at) : ''; }
    },
    seat(views) {
      const seats = new Map<Entry, SwitchView>();
      for (const v of views) {
        let e = byKey.get(v.hostKey);
        if (!e) {
          const mac = v.hostKey.replaceAll('-', ':');
          const ip = /^ip-(\d+-){3}\d+$/.test(v.hostKey) ? v.hostKey.slice(3).replaceAll('-', '.') : '';
          if (!MAC_RE.test(mac) && !ip) continue;
          e = { ...blank(ip ? '' : mac, ip ? [ip] : []), online: true, told: [{ kind: 'switch', because: `It told us about its ${count(v.ports.length, 'port')}` }] };
          e.clues.push(clue(ip, v.source, { name: v.name, maker: v.maker, model: v.model }));
          file(e);
        }
        const had = seats.get(e);
        // Heard from the same switch in two ways: keep whichever knows more about what is plugged in.
        if (!had || learned(v) > learned(had)) seats.set(e, { ...v, hostKey: keyOf(e) });
      }
      return [...seats.values()];
    },
  };
}

const learned = (v: SwitchView): number => v.ports.reduce((n, p) => n + 1 + 10 * p.macs.length, 0);
