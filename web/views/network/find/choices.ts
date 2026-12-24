// What the scan form starts with: what was scanned last time or, the first time, the scanner's best guess.
import { MOST_ADDRESSES, samePlace, sizeOf, type TargetPlan } from '../../../../shared/addresses.ts';
import type { Credential, NetworkChoice, ScanRequest, SiteLive } from '../../../../shared/schema.ts';
import { count, listOf } from '../../../../shared/words.ts';

export type Choices = {
  /** Networks ticked, as they are written in the list. */
  ticked: string[];
  /** Anywhere else, as typed. */
  typed: string;
  gentle: boolean;
  services: boolean;
  logins: string[];
};
type Away = { machine: string; cidr: string };

const MOST_LOGINS = 32; // what one scan can carry

export function startWith(networks: NetworkChoice[], logins: Credential[], live: SiteLive): Choices {
  const { lastScan, watch } = live;
  const before = watch.request;
  const isNewLogin = (c: Credential): boolean => !lastScan || Date.parse(c.createdAt) > Date.parse(lastScan.startedAt);
  const places = awayFrom(networks, live) ? [] : lastScan?.vantage.targets ?? before?.targets;
  const listed = (place: string): NetworkChoice | undefined => networks.find((n) => samePlace(n.cidr, place));
  return {
    ticked: places ? places.flatMap((p) => listed(p)?.cidr ?? []) : networks.filter((n) => n.suggested && !isTooBig(n)).map((n) => n.cidr),
    typed: (places ?? []).filter((p) => !listed(p)).join(', '),
    gentle: before?.speed === 'gentle',
    services: before?.services ?? true,
    logins: logins.filter((c) => !before || before.credentialIds.includes(c.id) || isNewLogin(c)).slice(0, MOST_LOGINS).map((c) => c.id),
  };
}

/**
 * Where the last scan looked from, when this computer isn't there now. A laptop gets carried between places and a helper runs
 * somewhere else entirely, and either way "scan this network" would put the wrong network in this site.
 */
export function awayFrom(networks: NetworkChoice[], live: SiteLive): Away | null {
  const { machine = '', networks: was = [] } = live.lastScan?.vantage ?? {};
  if (!networks.length || !was.length || was.some((w) => networks.some((n) => samePlace(n.cidr, w.cidr)))) return null;
  return { machine, cidr: was[0].cidr };
}

export const requestFor = (c: Choices, plan: TargetPlan): ScanRequest => ({ targets: plan.targets, speed: c.gentle ? 'gentle' : 'normal', services: c.services, credentialIds: c.logins });

export const isTooBig = (n: NetworkChoice): boolean => sizeOf(n.cidr) > MOST_ADDRESSES;
/** Made by programs on this computer, for their own use. */
export const isTucked = (n: NetworkChoice): boolean => n.type === 'virtual';
const isSelfAssigned = (n: NetworkChoice): boolean => n.cidr.startsWith('169.254.');

const TYPE_WORDS: Record<NetworkChoice['type'], string> = { wired: 'Wired', wifi: 'Wi-Fi', vpn: 'VPN', virtual: 'Virtual', other: '' };
/** 'Wired, 10.20.0.0/24' */
export const networkName = (n: NetworkChoice): string => `${TYPE_WORDS[n.type] || n.adapter}, ${n.cidr}`;

/** What else helps someone pick: how big it is and, when two look alike, which adapter it is on. */
export function networkHint(n: NetworkChoice, all: NetworkChoice[]): string {
  const size = `${count(sizeOf(n.cidr), 'address', 'addresses')}${all.some((x) => x !== n && x.type === n.type) && TYPE_WORDS[n.type] ? `, through ${n.adapter}` : ''}`;
  if (isTooBig(n)) return `${size}, which is too many for one scan. Type a smaller range below.`;
  if (isSelfAssigned(n)) return 'Nothing is handing out addresses here, so there may be little to find.';
  return size;
}

/** 'Wired, 10.20.0.0/24 and 10.30.0.5', for when the form is closed. */
export const placeWords = (targets: string[], networks: NetworkChoice[]): string => {
  const names = targets.map((t) => { const n = networks.find((x) => samePlace(x.cidr, t)); return n ? networkName(n) : t; });
  return names.length > 1 ? listOf(targets) : names.join('');
};

/** Anything about the last choice that isn't the usual, so a closed form hides no surprises. */
export function optionWords(c: Choices): string {
  return [
    c.gentle && 'Going gently.',
    !c.services && 'Not looking for open doors.',
    c.logins.length > 0 && `Asking switches with ${count(c.logins.length, 'saved login')}.`,
  ].filter(Boolean).join(' ');
}
