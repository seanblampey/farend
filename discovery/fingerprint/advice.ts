// What to tell people once a scan is over. Each piece is plain, useful, and only said when it is true.
import { inCidr, ipToInt, intToIp, sizeOf } from '../../shared/addresses.ts';
import type { Advice, Host } from '../../shared/schema.ts';
import { count, listOf } from '../../shared/words.ts';
import type { Grouped } from '../net/group.ts';
import { isSelfAssigned } from '../net/interfaces.ts';
import type { Swept } from '../net/sweep.ts';
import type { System } from '../net/system.ts';

export type Scene = {
  platform: string;
  inside: System['inside'];
  /** Every address this computer has. */
  addresses: string[];
  /** The networks it is on that were looked at. */
  networks: { cidr: string; ip: string; gateway: string; tunnel: boolean }[];
  /** What was asked for: '10.20.0.0/24'. */
  targets: string[];
  /** Only this computer's own loopback addresses were asked for. */
  loopback: boolean;
  /** So many addresses that it took a while. */
  big: boolean;
  asked: Swept['asked'];
  pingMissing: boolean;
  standIns: Grouped['standIns'];
  shared?: Grouped['shared'];
  turnedAway: number;
  hosts: Host[];
  /** Keys of the hosts that are this computer. */
  own: Set<string>;
  /** Switches that told us about their ports. */
  asking: number;
  /** What went wrong while asking them, in plain sentences. */
  problems: string[];
};

const MOST_TEXT = 600;

/** Places that have a small network of their own, with nothing on it that people care about. */
const BOXES: Record<Exclude<System['inside'], ''>, [id: string, title: string, text: string]> = {
  container: ['inside-docker', 'Farend can only see inside Docker', 'It is running in a container with a small network of its own, so most of what is around this computer is out of sight. Start it with host networking (network_mode: host in the compose file, or --network host). On a Mac or a Windows PC, run Farend without Docker instead.'],
  wsl: ['inside-wsl', 'Farend can only see inside WSL', 'It is running in the Linux part of a Windows computer, which has a small network of its own, so most of what is around this computer is out of sight. Run Farend in Windows itself instead. Or, on Windows 11, set networkingMode=mirrored under [wsl2] in the .wslconfig file and restart WSL.'],
};
/** Both hand out addresses from here, and hardly anyone else does. */
const BOX_ADDRESSES = '172.16.0.0/12';

const called = (h: Host): string => h.name || h.ips[0] || h.mac;

/** As many whole sentences as fit. */
function fit(sentences: string[]): string {
  let text = '';
  for (const [i, s] of sentences.entries()) {
    const next = text ? `${text} ${s}` : s.slice(0, MOST_TEXT - 40);
    const left = sentences.length - i;
    if (next.length > MOST_TEXT - 40) return `${text} There ${left === 1 ? 'is 1 more' : `are ${left} more`} like this.`;
    text = next;
  }
  return text;
}

function nobodyThere(s: Scene): Advice {
  const where = listOf(s.targets);
  const near = s.asked.near > 0;
  const mac = s.platform === 'darwin' ? ' On a Mac, also open System Settings, then Privacy & Security, then Local Network, and allow the app that started Farend.' : '';
  return {
    id: 'nobody-answered', tone: 'warning', title: near ? 'Nobody else answered' : 'Nobody answered',
    text: near
      ? `Farend called every address in ${where} and heard nothing. Check that this computer is connected to the network you mean. Guest networks and some Wi-Fi keep devices apart, so try a cable or the main Wi-Fi.${mac}`
      : `Farend called every address in ${where} and heard nothing. That network is reached through a ${s.asked.tunnel ? 'VPN' : 'router'}, which may not be letting this computer in. Scan from a computer on that network, or leave an on-site helper there.`,
  };
}

/** The smaller networks everything turned up in: '10.70.0.0/24'. */
const usedParts = (hosts: Host[]): string[] => [...new Set(hosts.flatMap((h) => h.ips.map(ipToInt)).filter((n) => n != null).map((n) => n - (n % 256)))].sort((a, b) => a - b).map((n) => `${intToIp(n)}/24`);

export function adviseOn(s: Scene): Advice[] {
  const out: Advice[] = [];
  const say = (tone: Advice['tone'], id: string, title: string, text: string): void => { out.push({ id, tone, title, text }); };
  const others = s.hosts.filter((h) => h.online && !s.own.has(h.key));
  const boxedIn = s.inside !== '' && s.addresses.length > 0 && s.addresses.every((ip) => inCidr(ip, BOX_ADDRESSES));
  const where = listOf(s.targets);

  if (s.loopback) {
    say('info', 'this-computer', 'These addresses are this computer itself', 'Addresses that start with 127 never leave the computer. To see other devices, choose one of the networks it is connected to.');
    return out;
  }
  if (boxedIn && s.inside) {
    say('warning', ...BOXES[s.inside]);
  } else if (!others.length) {
    out.push(nobodyThere(s));
  } else if (others.length === 1 && s.networks.some((n) => !n.tunnel && n.gateway && sizeOf(n.cidr) > 2 && others[0].ips.includes(n.gateway))) {
    say('tip', 'only-the-router', 'Only the router answered', 'Guest networks and some Wi-Fi keep devices apart, so they can’t see each other. If there should be more here, connect this computer with a cable or to the main Wi-Fi, then scan again.');
  }

  if (s.problems.length) say('warning', 'could-not-ask', 'Some equipment couldn’t be asked', fit(s.problems));
  const made = s.networks.find((n) => isSelfAssigned(n.cidr))?.ip ?? (s.addresses.every(isSelfAssigned) ? s.addresses[0] : undefined);
  const wide = s.networks.find((n) => !n.tunnel && !n.gateway && !isSelfAssigned(n.cidr) && sizeOf(n.cidr) > 2);
  if (made) {
    say('warning', 'made-up-address', 'Nothing is handing out addresses', `This computer made up its own address, ${made}, because no router gave it one. Check that the router is on and the cable to it is in, then scan again. Until then only devices that did the same can be seen.`);
  } else if (wide && !boxedIn) {
    say('info', 'no-router', 'No router that this computer knows of', `This computer has no way out through ${wide.cidr}, so Farend can’t tell which device there is the router. That is normal for a network kept separate, such as one only for cameras. If you expected a way out, check the cable to the router.`);
  }

  if (!s.asking && !s.problems.length) {
    const switches = others.filter((h) => h.kind === 'switch');
    const unifi = others.some((h) => h.maker === 'Ubiquiti' && ['switch', 'router', 'firewall', 'access-point'].includes(h.kind));
    const one = switches.length === 1;
    const end = 'then scan again to see what is on the end of each cable.';
    if (switches.length) {
      const how = `${unifi ? 'Add a key from your UniFi console, or turn' : 'Turn'} on SNMP in ${one ? 'its' : 'their'} settings, ${end}`;
      say('tip', 'ask-the-switches', one ? 'This switch can tell you more' : 'These switches can tell you more', `Farend found ${listOf(switches.map(called))}, but ${one ? 'it wouldn’t' : 'none of them would'} say what is plugged in. ${how}`);
    } else if (unifi) {
      say('tip', 'ask-unifi', 'Your UniFi console can tell you more', `It knows which port everything is plugged into. Add a key from it, ${end}`);
    } else if (others.length >= 4 && s.asked.near && !boxedIn) {
      say('info', 'no-switch', 'No switch showed itself', 'Simple switches can’t be seen on a network, so Farend can’t tell what is plugged into them. Add yours to the rack by hand and match each cable as you trace it.');
    }
  }

  for (const [i, x] of s.standIns.slice(0, 4).entries()) {
    if (x.unused) say('info', `answers-for-others-${i + 1}`, 'Something answers for addresses nobody is using', `${x.ip} answered for ${count(x.count, 'other address', 'other addresses')} that showed no sign of life, so they were left out. Some routers do this on purpose and call it proxy ARP. A device that ignores every kind of call could be hidden among them.`);
    else say('info', `many-addresses-${i + 1}`, 'One device has a great many addresses', `The device at ${x.ip} answers at ${count(x.count, 'address', 'addresses')}. Only the first 64 are listed with it.`);
  }
  const [lent, unclear] = [true, false].map((sure) => (s.shared ?? []).filter((x) => x.sure === sure).map((x) => `${listOf(x.ips, 4)} all answered with ${x.mac}.`));
  if (lent.length) say('info', 'shared-hardware', 'Some devices share a hardware address', fit(['A Wi-Fi extender lends its own hardware address to everything connected through it, and an Apple TV does the same for Macs that are asleep. Each device is listed by itself, but its real hardware address can’t be seen from here, so one that gets a new IP address will look like a new device.', ...lent]));
  if (unclear.length) say('info', 'one-or-several', 'One device with several addresses, or several devices?', fit(['Farend lists everything that answers with the same hardware address as one device, which is right for a server that has several IP addresses. A Wi-Fi extender looks the same from here, because it lends its own hardware address to everything connected through it.', ...unclear]));
  if (s.turnedAway) say('info', 'turned-away', 'A firewall answered for everybody', `Something on the way to ${where} turned down calls to ${count(s.turnedAway, 'address', 'addresses')} itself, whether or not a device is there, so those were left out. Only devices that answered in some other way are listed.`);

  const away = s.asked.far + s.asked.tunnel;
  if (away && others.length && !boxedIn) {
    const via = s.asked.far ? 'router' : 'VPN';
    say('info', 'from-a-distance', 'Hardware addresses can’t be seen from here', `${s.asked.near ? 'Part of this scan' : where} is reached through a ${via}. That hides hardware addresses, and devices that ignore every call. For the full picture, scan from a computer on that network, or leave an on-site helper there.`);
  }
  if (s.pingMissing && away) say('info', 'no-ping', 'This computer isn’t able to ping', 'Farend knocked on a few common doors instead. Devices beyond the router that keep those closed may be missing.');

  const shy = others.filter((h) => h.privateMac);
  if (shy.length >= 5 && shy.length >= 0.3 * others.length) {
    say('info', 'made-up-hardware', 'Some phones may show up as new one day', `${shy.length} of the ${others.length} devices here use a made-up hardware address, as phones and laptops do for privacy. Most keep the same one on each network. One that changes it will look like a new device.`);
  }
  const parts = usedParts(others);
  if (s.big && parts.length && parts.length <= 8 && parts.length * 254 * 4 < s.asked.near + away) {
    say('tip', 'smaller-next-time', 'A smaller scan would be much quicker', `Everything that answered is in ${listOf(parts, 8)}. Scan just ${parts.length === 1 ? 'that' : 'those'} next time.`);
  }
  return out.map((a) => ({ ...a, title: a.title.slice(0, 160), text: a.text.slice(0, MOST_TEXT) }));
}
