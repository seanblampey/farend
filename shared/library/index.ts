// All built-in equipment, and ways to find the right one.
// Every model was checked against its maker's own specifications: see each entry's `source`.
import type { DeviceKind, Template } from '../schema.ts';
import { ARUBA, ARUBA_CODES } from './aruba.ts';
import { CISCO, CISCO_CODES } from './cisco.ts';
import { DELL, DELL_CODES } from './dell.ts';
import { DLINK } from './dlink.ts';
import { FORTINET, FORTINET_CODES } from './fortinet.ts';
import { GENERIC } from './generic.ts';
import { JUNIPER, JUNIPER_CODES } from './juniper.ts';
import { finder } from './match.ts';
import { MERAKI, MERAKI_CODES } from './meraki.ts';
import { MIKROTIK, MIKROTIK_CODES } from './mikrotik.ts';
import { NBN } from './nbn.ts';
import { NETGEAR, NETGEAR_CODES } from './netgear.ts';
import { POWER, POWER_CODES } from './power.ts';
import { QNAP, QNAP_CODES } from './qnap.ts';
import { RECORDERS, RECORDER_CODES } from './recorders.ts';
import { RUCKUS, RUCKUS_CODES } from './ruckus.ts';
import { SERVERS } from './servers.ts';
import { SONICWALL, SONICWALL_CODES } from './sonicwall.ts';
import { SOPHOS, SOPHOS_CODES } from './sophos.ts';
import { SYNOLOGY } from './synology.ts';
import { TPLINK, TPLINK_CODES } from './tplink.ts';
import { UBIQUITI_GATEWAYS, UBIQUITI_GATEWAY_CODES } from './ubiquiti-gateways.ts';
import { UBIQUITI_OTHER, UBIQUITI_OTHER_CODES } from './ubiquiti-other.ts';
import { UBIQUITI_SWITCHES, UBIQUITI_SWITCH_CODES } from './ubiquiti-switches.ts';
import { UBIQUITI_WIFI, UBIQUITI_WIFI_CODES } from './ubiquiti-wifi.ts';
import { WATCHGUARD, WATCHGUARD_CODES } from './watchguard.ts';
import { YEALINK, YEALINK_CODES } from './yealink.ts';

const MODELS: Template[] = [
  ...UBIQUITI_GATEWAYS, ...UBIQUITI_SWITCHES, ...UBIQUITI_WIFI, ...UBIQUITI_OTHER,
  ...WATCHGUARD, ...FORTINET, ...SOPHOS, ...SONICWALL, ...MERAKI, ...CISCO,
  ...ARUBA, ...JUNIPER, ...RUCKUS, ...NETGEAR, ...TPLINK, ...MIKROTIK, ...DLINK, ...DELL,
  ...SYNOLOGY, ...QNAP, ...SERVERS, ...POWER, ...RECORDERS, ...YEALINK, ...NBN,
];

export const LIBRARY: Template[] = [...GENERIC, ...MODELS];

const find = finder(MODELS, {
  ...UBIQUITI_GATEWAY_CODES, ...UBIQUITI_SWITCH_CODES, ...UBIQUITI_WIFI_CODES, ...UBIQUITI_OTHER_CODES,
  ...WATCHGUARD_CODES, ...FORTINET_CODES, ...SOPHOS_CODES, ...SONICWALL_CODES, ...MERAKI_CODES, ...CISCO_CODES,
  ...ARUBA_CODES, ...JUNIPER_CODES, ...RUCKUS_CODES, ...NETGEAR_CODES, ...TPLINK_CODES, ...MIKROTIK_CODES, ...DELL_CODES,
  ...QNAP_CODES, ...POWER_CODES, ...RECORDER_CODES, ...YEALINK_CODES,
});

/** The best match for what a device calls itself, or null. Handles codes such as 'US-8-60W' and names with the maker in front. */
export function findModel(maker: string, model: string): Template | null { return find(maker, model); }

/** How many ports to draw when nobody has said, for kinds where the size most often found isn't the smallest. */
const USUAL: Partial<Record<DeviceKind, number>> = { switch: 8, modem: 5 };
/** For people to pick. The number of ports does not say that something stands on the floor, fits a 10-inch rack or takes fibre. */
const NEVER_A_GUESS = new Set(['gen-server-tower', 'gen-panel-12', 'gen-panel-fiber']);
const NETWORK = new Set(['rj45', 'sfp', 'qsfp', 'fiber']);
const networkPorts = (t: Template): number => t.groups.reduce((sum, g) => sum + (NETWORK.has(g.kind) ? g.count : 0), 0);
const givesPower = (t: Template): boolean => t.kind === 'switch' && t.groups.some((g) => g.poe !== 'none');

/** Something sensible to draw when the exact model is unknown. `ports` is how many network ports it says it has. */
export function standIn(kind: DeviceKind, ports = 0): Template {
  const wanted = ports || USUAL[kind] || 0;
  // One that is big enough, or the biggest there is. Then one that does not claim PoE, as nobody said it has any. Then the closest size.
  const short = (t: Template) => Math.max(0, wanted - networkPorts(t));
  const [best] = GENERIC.filter((t) => t.kind === kind && !NEVER_A_GUESS.has(t.id))
    .sort((a, b) => short(a) - short(b) || Number(givesPower(a)) - Number(givesPower(b)) || networkPorts(a) - networkPorts(b));
  // A phone or tablet has no sockets. One that is said to have some is on an adapter, and that has to be drawn with somewhere to plug in.
  return best && !(kind === 'mobile' && ports) ? best : (GENERIC.find((t) => t.id === 'gen-other') as Template);
}
