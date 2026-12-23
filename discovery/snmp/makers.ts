// Who made it and what it is, from the parts list when there is one and otherwise from how it describes itself.
import { makerPart, PARTS } from './oids.ts';
import type { Device } from './session.ts';
import { asNumber, asText } from './values.ts';
import { walk, walkAll } from './walk.ts';

/** By the number each maker was given for SNMP. Checked against IANA's list of private enterprise numbers. */
const MAKERS: Record<string, string> = {
  2: 'IBM', 311: 'Microsoft', 9: 'Cisco', 11: 'HP', 43: '3Com', 45: 'Nortel', 171: 'D-Link', 207: 'Allied Telesis', 232: 'HPE', 236: 'Samsung', 253: 'Xerox', 318: 'APC', 343: 'Intel', 367: 'Ricoh',
  368: 'Axis', 476: 'Vertiv', 534: 'Eaton', 641: 'Lexmark', 674: 'Dell', 789: 'NetApp', 850: 'Tripp Lite', 890: 'Zyxel', 1248: 'Epson', 1347: 'Kyocera', 1588: 'Brocade', 1602: 'Canon', 1916: 'Extreme Networks', 1991: 'Ruckus',
  2001: 'OKI', 2011: 'Huawei', 2435: 'Brother', 2636: 'Juniper', 3375: 'F5', 3808: 'CyberPower', 4526: 'Netgear', 5624: 'Enterasys', 6027: 'Dell', 6486: 'Alcatel-Lucent',
  6574: 'Synology', 6876: 'VMware', 8691: 'Moxa', 8741: 'SonicWall', 10876: 'Supermicro', 11863: 'TP-Link', 12356: 'Fortinet', 14179: 'Cisco', 14823: 'Aruba', 14988: 'MikroTik', 17163: 'Riverbed', 18334: 'Konica Minolta', 21067: 'Sophos', 2604: 'Sophos',
  24681: 'QNAP', 25053: 'Ruckus', 25461: 'Palo Alto Networks', 25506: 'H3C', 29671: 'Meraki', 30065: 'Arista', 3097: 'WatchGuard', 39165: 'Hikvision', 40310: 'Cumulus', 41112: 'Ubiquiti', 47196: 'Aruba', 55062: 'QNAP',
};
/** Anything of theirs with several ports is worth asking about them. */
const NETWORK = new Set([
  'Cisco', 'HP', '3Com', 'Nortel', 'D-Link', 'Allied Telesis', 'Dell', 'Zyxel', 'Brocade', 'Extreme Networks', 'Ruckus', 'Huawei', 'Juniper', 'F5', 'Netgear', 'Enterasys', 'Alcatel-Lucent',
  'Moxa', 'SonicWall', 'TP-Link', 'Fortinet', 'Aruba', 'MikroTik', 'Sophos', 'Palo Alto Networks', 'H3C', 'Meraki', 'Arista', 'WatchGuard', 'Cumulus', 'Ubiquiti', 'Netgate', 'Deciso',
]);
/** Broadcom, whose software runs switches of many brands. */
const SWITCH_SOFTWARE = '4413';

const makerNumber = (objectId: string): string => makerPart(objectId).split('.')[0];

/** Names in the description beat the number: Aruba, HP and Ubiquiti gear often carries someone else's. */
const BY_WORDS: [RegExp, string][] = [
  [/\baruba\b/i, 'Aruba'], [/\bubiquiti|edgeswitch|edgeos|unifi|\b(uap|u[67])-|^(us[- ]\d|usw|udm|ucg)/i, 'Ubiquiti'], [/routeros|mikrotik/i, 'MikroTik'], [/\bh3c\b/i, 'H3C'], [/procurve|\bhpe?\b|hewlett/i, 'HP'],
  [/\bcisco\b/i, 'Cisco'], [/netgear/i, 'Netgear'], [/tp-link|jetstream|omada/i, 'TP-Link'], [/juniper|junos/i, 'Juniper'], [/fortinet|fortigate/i, 'Fortinet'], [/\bdell\b|powerconnect/i, 'Dell'], [/d-link/i, 'D-Link'], [/zyxel/i, 'Zyxel'],
  [/synology/i, 'Synology'], [/qnap/i, 'QNAP'], [/pfsense/i, 'Netgate'], [/opnsense/i, 'Deciso'],
];
export const makerOf = (objectId: string, about: string): string => BY_WORDS.find(([re]) => re.test(about))?.[1] ?? MAKERS[makerNumber(objectId)] ?? '';
export const makesNetworkGear = (objectId: string, about: string): boolean =>
  NETWORK.has(makerOf(objectId, about)) || makerNumber(objectId) === SWITCH_SOFTWARE || /switch|router|firewall|gateway|vyos|openwrt/i.test(about);

/** Descriptions we know how to read. The first bracket is the model, the second what it runs. */
const DESCRIPTIONS: RegExp[] = [
  /^Cisco IOS.*?,\s*([^,]+?) Software\b.*?Version\s+([^,\s]+)/i, // 'Cisco IOS Software, C2960X Software (C2960X-UNIVERSALK9-M), Version 15.2(2)E7, RELEASE...'
  /^Cisco NX-OS\S*\s+([^,\s]+),.*?Version\s+([^,\s]+)/i,
  /^Cisco (Adaptive Security Appliance) Version\s+(\S+)/i,
  /^(?:HPE?|ProCurve|Aruba|Hewlett\S*)\s+(?:\S+\s+)??(J[A-Z]?\d+[A-Z]?\s+.*?)(?:\s+Switch)?,\s*revision\s+([^,\s]+)/i, // 'HP J9772A 2530-48G-PoEP Switch, revision YA.16.02.0012, ROM ...'
  /^Aruba\s+(\S+)\s+([A-Z]{2}\.\d\S+)$/i,
  /^Juniper Networks, Inc\.\s+(\S+).*?JUNOS\s+([^\s,#]+)/i,
  /^ExtremeXOS \(([^)]+)\) version (\S+)/i,
  /^RouterOS\s+(\S+)()/i,
  /^(EdgeOS|VMware ESXi)\s+v?(\S+)/i,
  /^((?:UAP|U[67]|E7)[-\s]?\S+)\s+v?(\d+\.[\d.]+)/i,
  /^\s*;\s*(AXIS [^;]+);[^;]*;\s*([^;\s]+)/i,
  /^(?:NETGEAR\s+)?((?:GS|XS|M\d|S\d{3})\S+)(?:[^,]*,\s*(\d+(?:\.\d+)+))?/i, // 'GS724Tv4 ProSafe 24-port Gigabit Ethernet Smart Switch, 6.3.1.4, B1.0.0.4'
  /^(?:Dell(?:\s+EMC)?\s+Networking\s+)?([^,;]{2,60}),\s*v?(\d+(?:\.\d+)+[^,\s]*)/i, // 'USW-24-PoE, 7.1.26, Linux 4.4.153', and many others
];

export type Details = { maker: string; model: string; serial: string; firmware: string };

/** Failing everything else, a short description will do as the model. */
export function fromWords(about: string): { model: string; firmware: string } {
  const m = DESCRIPTIONS.map((re) => re.exec(about)).find(Boolean);
  if (m) return { model: m[1].trim(), firmware: m[2] ?? '' };
  return { model: about.length <= 60 && !/^linux\b/i.test(about) ? about.split(/[,;]/)[0].trim() : '', firmware: '' };
}

const CHASSIS = 3;

export async function readDetails(device: Device, objectId: string, about: string): Promise<Details & { sfpParts: Set<string> }> {
  const classes = await walk(device, PARTS.class, 8192);
  const words = fromWords(about);
  if (!classes.size) return { maker: makerOf(objectId, about), ...words, serial: '', sfpParts: new Set() };
  const c = await walkAll(device, { about: PARTS.about, inside: PARTS.inside, firmware: PARTS.firmware, software: PARTS.software, serial: PARTS.serial, maker: PARTS.maker, model: PARTS.model }, 8192);
  const units = [...classes].filter(([, v]) => asNumber(v) === CHASSIS).map(([row]) => row);
  const each = (column: Map<string, unknown>): string[] => [...new Set(units.map((row) => asText(column.get(row) as never, 120)).filter((x) => x && !/^(n\/?a|none|unknown|0+)$/i.test(x)))];
  // A socket is an SFP when it, what holds it, or what is fitted in it says so.
  const sfpParts = new Set<string>();
  const sfp = (row: string | undefined): boolean => row !== undefined && /\bq?sfp|xfp|gbic|transceiver|1000base-?[slz]x|10gbase-?[sle]/i.test(asText(c.about.get(row)));
  for (const [row, holder] of c.inside) {
    if (sfp(row) || sfp(String(holder))) { sfpParts.add(row); if (sfp(row)) sfpParts.add(String(holder)); }
  }
  return {
    maker: makerOf(objectId, about) || each(c.maker)[0] || '',
    model: (each(c.model).join(' and ') || words.model).slice(0, 160),
    serial: each(c.serial).join(', ').slice(0, 120),
    firmware: (each(c.software)[0] || words.firmware || each(c.firmware)[0] || '').slice(0, 200),
    sfpParts,
  };
}
