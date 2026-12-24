// Tells whether this computer is still where it was when a network was last looked at. A laptop gets carried about, and a look
// that nobody asked for must not put a cafe's devices in a site, or call everything at home quiet.
//
// Addresses prove nothing, because half the world uses the same ones. Hardware addresses do: the router's above all, and
// otherwise those of whatever stays put.
import { type TargetPlan, inCidr, planTargets, touchesNetwork } from '../shared/addresses.ts';
import { covering } from '../shared/live/targets.ts';
import type { Host, Vantage } from '../shared/schema.ts';
import { DEVICE_KINDS } from '../shared/words.ts';
import { askNames } from './names/index.ts';
import { gatewayOn, isTunnel } from './net/interfaces.ts';
import { isPrivateMac, sharedBy } from './net/mac.ts';
import { type System, realSystem } from './net/system.ts';
import { checkStopped, pause } from './net/timing.ts';
import { openMailbox } from './net/udp.ts';

type Thing = Pick<Host, 'mac' | 'ips' | 'kind' | 'online' | 'privateMac'>;
/** Who was there, and which addresses had the chance to answer. Every finished scan is one. */
export type Look = { vantage: Pick<Vantage, 'networks' | 'targets'>; hosts: Thing[] };
/** 'unsure' when there is too little to go by, and then a look goes ahead. */
export type Place = 'same' | 'elsewhere' | 'unsure';

const isOn = (t: Thing, { vantage }: Look): boolean => t.ips.some((ip) => vantage.networks.some((n) => inCidr(ip, n.cidr)));
/** Worth going by: a hardware address of its own, on something that isn't carried about, and not this computer. */
const staysPut = (t: Thing, { vantage }: Look): boolean =>
  t.mac !== '' && !t.privateMac && !sharedBy(t.mac) && t.kind !== 'mobile' && t.kind !== 'laptop' && !vantage.networks.some((n) => t.ips.includes(n.ip));
/** What a place can be known by. Beyond a router hardware addresses are missing, or only hearsay from a switch. */
const landmarks = (look: Look): Thing[] => look.hosts.filter((t) => staysPut(t, look) && isOn(t, look));

/** Would this look have found something, had it been there? An address with something else at it has certainly been looked at. */
function wouldFind(look: Look): (t: Thing) => boolean {
  const [asked, taken] = [covering(look.vantage.targets), new Set(look.hosts.flatMap((t) => t.ips))];
  return (t) => t.ips.some((ip) => asked(ip) || taken.has(ip)) || !isOn(t, look);
}

/** Nobody carries the router about, so one that is known settles it, whatever else is on or off. */
function sameRouter(last: Look, now: Look): boolean {
  const known = new Set(last.hosts.filter((t) => staysPut(t, last)).map((t) => t.mac));
  return now.hosts.some((t) => t.online && known.has(t.mac) && now.vantage.networks.some((n) => t.ips.includes(n.gateway)));
}

/** Compares a look with the last one from the place in question. */
export function placeOf(last: Look | null, now: Look): Place {
  const known = last ? landmarks(last) : [];
  if (!last || !known.length) return 'unsure';
  if (sameRouter(last, now)) return 'same';

  const everKnown = new Set(last.hosts.map((t) => t.mac));
  const seen = landmarks(now).filter((t) => t.online);
  const macs = new Set(seen.map((t) => t.mac));
  const here = known.filter((t) => macs.has(t.mac)).length;
  if (!here && !known.some((t) => isOn(t, now))) return 'elsewhere';

  const missing = known.filter((t) => t.online && !macs.has(t.mac)).filter(wouldFind(now)).length;
  const strangers = new Set(seen.filter((t) => !everKnown.has(t.mac)).filter(wouldFind(last)).map((t) => t.mac)).size;
  // Swapping one thing for another, such as a router, makes one stranger and one missing, so that much proves nothing.
  if (here < strangers && here * 2 < missing && strangers + missing > 2) return 'elsewhere';
  return here && here >= missing ? 'same' : 'unsure';
}

/* ------------------------------------------------------------------ before looking */

const MOST_REMEMBERED = 8;
const MOST_ABOUT = 64; // more than enough to tell, however big the network is
const DEAD_PORT = 9; // 'discard': by definition nobody minds what arrives there
const SETTLE = 1000;

/**
 * Where is this computer now, compared with its last look? Scans nothing. At home the router's hardware address settles it without a
 * word being sent. Otherwise it calls the router and a few things it remembers, and asks who else is about, as phones do all day.
 */
export async function placeNow(last: Look | null, targets: string[], signal?: AbortSignal, system: System = realSystem()): Promise<Place> {
  const plan = planTargets(targets, { public: true, own: true });
  if (!last || !landmarks(last).length || plan.problem || !plan.count) return 'unsure';
  try {
    return placeOf(last, await glance(last, plan, system, signal));
  } catch {
    checkStopped(signal);
    return 'unsure'; // whatever is wrong, a proper look has better words for it
  }
}

async function glance(last: Look, plan: TargetPlan, system: System, signal?: AbortSignal): Promise<Look> {
  const [adapters, gateways] = [(await system.adapters(signal)).filter((a) => !isTunnel(a)), await system.gateways(signal)];
  const touched = adapters.filter((a) => touchesNetwork(plan, a.cidr));
  const networks = (touched.length ? touched : adapters).map((a) => ({ adapter: a.name, ip: a.ip, cidr: a.cidr, gateway: gatewayOn(a.cidr, adapters, gateways) }));
  const table = async (asked: string[]): Promise<Look> => ({
    vantage: { networks, targets: asked },
    hosts: (await system.readArp(signal)).map(({ ip, mac }) => ({ mac, ips: [ip], kind: 'other', online: true, privateMac: isPrivateMac(mac) })),
  });

  const first = await table([]);
  if (!networks.length || sameRouter(last, first)) return first;

  // The ones that are normally on day and night have the most to say.
  const remembered = landmarks(last).filter((t) => t.online).sort((a, b) => Number(DEVICE_KINDS[b.kind].steady) - Number(DEVICE_KINDS[a.kind].steady))
    .flatMap((t) => t.ips.filter((ip) => networks.some((n) => inCidr(ip, n.cidr))));
  const asked = [...networks.map((n) => n.gateway).filter(Boolean), ...remembered.slice(0, MOST_REMEMBERED)];
  const box = await openMailbox(system, {});
  // Nothing has to answer this. To deliver it, the computer has to find out who has the address, and that is all we want to know.
  const call = async (ips: Iterable<string>): Promise<void> => { for (const ip of ips) await box?.send(Buffer.alloc(0), ip, DEAD_PORT); };
  try {
    await call(asked);
    const about = new Set<string>();
    // Whoever says hello is noted down here. Saying no to each of them keeps it at that.
    const wanted = (ip: string): boolean => { if (about.size < MOST_ABOUT) about.add(ip); return false; };
    if (touched.length) await askNames({ system, live: [], wanted, adapters: touched, gateways: [], speed: 'gentle', signal, onClue: () => {}, onProgress: () => {} });
    await call(about);
    await pause(SETTLE * system.patience, signal);
    return await table(asked);
  } finally { await box?.close(); }
}
