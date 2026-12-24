// Who has answered so far, which addresses are one device, and what each of them has said.
// Tells whoever is watching about each device as it turns up, and again when there is a better name for it.
import { DEVICE_KINDS } from '../../shared/words.ts';
import type { Host } from '../../shared/schema.ts';
import { hostKey, makeHost } from '../hosts.ts';
import { type Answer, type Found, type Grouped, groupAnswers, isHere } from '../net/group.ts';
import { sharedBy } from '../net/mac.ts';
import type { System } from '../net/system.ts';
import { bestName } from '../names/choose.ts';
import type { Clue } from '../names/clues.ts';
import { identify, labelFor } from './describe.ts';

export type OnFound = (found: { key: string; label: string; total: number }) => void;
type Someone = Pick<Found, 'mac' | 'ips' | 'self' | 'shared'>;

export type Roster = {
  /** By address. */
  answers: Map<string, Answer>;
  clues: Clue[];
  /** An address answered during the sweep. */
  see(a: Answer): void;
  hear(c: Clue): void;
  /** Works out again which addresses are one device, now that there is more to go on. */
  regroup(gateways: string[], farAsked: number): Grouped;
  /** The best name for a device so far, or ''. */
  nameOf(d: Someone): string;
  makerOf(d: Pick<Someone, 'mac' | 'shared'>): string;
  /** Tells people about a host the switches knew. `keys` are all the names it has gone by. */
  introduce(h: Host, keys: Iterable<string>, total: number): void;
};

export const kindWord = (k: Host['kind']): string => DEVICE_KINDS[k].one;

export function openRoster(system: Pick<System, 'maker' | 'machine'>, onFound: OnFound = () => {}): Roster {
  const answers = new Map<string, Answer>();
  const clues: Clue[] = [];
  const said = new Map<string, Clue[]>();
  const labels = new Map<string, string>();
  let seats = new Map<string, Found>();
  let counted: number | null = null; // devices there is no doubt about

  const makerOf: Roster['makerOf'] = (d) => (d.mac && !d.shared ? system.maker(d.mac) : ''); // routers that share an address share a made-up one
  const saidBy = (d: Pick<Someone, 'ips'>): Clue[] => d.ips.flatMap((ip) => said.get(ip) ?? []);
  const about = (d: Someone): Pick<Host, 'name' | 'maker' | 'model'> => {
    const { maker, model, names } = identify(saidBy(d), makerOf(d));
    return { maker, model, name: d.self ? system.machine.split('.')[0] : bestName(names, model) };
  };
  const tell = (key: string, label: string, total: number): void => {
    if (labels.get(key) === label) return;
    labels.set(key, label);
    onFound({ key, label, total });
  };
  const announce = (d: Someone): void => {
    const host = makeHost({ mac: d.mac, ips: d.ips, ...about(d) }, '');
    tell(host.key, labelFor(host, kindWord), Math.max(1, counted ?? labels.size + Number(!labels.has(host.key))));
  };

  return {
    answers, clues, makerOf, nameOf: (d) => about(d).name,
    see(a) {
      answers.set(a.ip, a);
      // One hardware address can answer for a crowd, and a lone refusal may come from a firewall. Regrouping sorts those out.
      const weak = !isHere(a) || (a.signs.has('refused') && a.signs.size === 1);
      if (weak || labels.has(hostKey(a.mac, a.ip))) return;
      announce({ mac: a.mac, ips: [a.ip], self: a.signs.has('self'), shared: sharedBy(a.mac) });
    },
    hear(c) {
      clues.push(c);
      said.set(c.ip, [...said.get(c.ip) ?? [], c]);
      // A name server talks about devices. Everyone else speaks for themselves, which proves they are there.
      if (c.source !== 'dns') answers.get(c.ip)?.signs.add('spoke');
      const d = seats.get(c.ip);
      if (d) announce(d);
    },
    regroup(gateways, farAsked) {
      const grouped = groupAnswers(answers.values(), gateways, farAsked);
      const sure = grouped.devices.filter((d) => !d.doubtful);
      seats = new Map(grouped.devices.flatMap((d) => d.ips.map((ip) => [ip, d])));
      counted = sure.length;
      for (const d of sure) announce(d);
      return grouped;
    },
    introduce(h, keys, total) {
      tell([...keys].find((k) => labels.has(k)) ?? h.key, labelFor(h, kindWord), total);
    },
  };
}
