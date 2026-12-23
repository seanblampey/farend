// Where things live in SNMP. Checked against the public MIB files (RFC 1213, 2863, 4188, 4363, 3621, 6933, IEEE 802.1AB
// and 802.1AX, and the makers' own files as collected by the LibreNMS project).
const MIB2 = '1.3.6.1.2.1';
const MAKER = '1.3.6.1.4.1';

export const SYSTEM = {
  about: `${MIB2}.1.1.0`, objectId: `${MIB2}.1.2.0`, name: `${MIB2}.1.5.0`, services: `${MIB2}.1.7.0`,
};

/** One question that settles what sort of thing it is. */
export const NATURE = {
  bridgeMac: `${MIB2}.17.1.1.0`, bridgePorts: `${MIB2}.17.1.2.0`, forwards: `${MIB2}.4.1.0`,
  hostModel: `${MIB2}.25.3.2.1.3.1`, printerSerial: `${MIB2}.43.5.1.1.17.1`, printerName: `${MIB2}.43.5.1.1.16.1`,
  upsMaker: `${MIB2}.33.1.1.1.0`, upsModel: `${MIB2}.33.1.1.2.0`,
  apcModel: `${MAKER}.318.1.1.1.1.1.1.0`, apcSerial: `${MAKER}.318.1.1.1.1.2.3.0`,
  synologyModel: `${MAKER}.6574.1.5.1.0`, synologySerial: `${MAKER}.6574.1.5.2.0`, qnapModel: `${MAKER}.24681.1.2.12.0`,
};

const IF = `${MIB2}.2.2.1`;
const IFX = `${MIB2}.31.1.1.1`;
/** Asked for in this order, so what matters most comes first. */
export const INTERFACES = {
  type: `${IF}.3`, about: `${IF}.2`, name: `${IFX}.1`, state: `${IF}.8`, enabled: `${IF}.7`, fastSpeed: `${IFX}.15`, speed: `${IF}.5`,
  mac: `${IF}.6`, alias: `${IFX}.18`, errorsIn: `${IF}.14`, errorsOut: `${IF}.20`,
};
/** Rows are higher.lower: which interface sits on top of which. */
export const STACK = `${MIB2}.31.1.2.1.3`;
/** Which group of ports each port has joined. */
export const LAG_GROUP = '1.2.840.10006.300.43.1.2.1.1.13';

const Q = `${MIB2}.17.7.1`;
export const BRIDGE = {
  portToInterface: `${MIB2}.17.1.4.1.2`, learned: `${MIB2}.17.4.3.1.2`,
  learnedByVlan: `${Q}.2.2.1.2`, vlanName: `${Q}.4.3.1.1`, vlanPorts: `${Q}.4.3.1.2`, vlanUntagged: `${Q}.4.3.1.4`, portVlan: `${Q}.4.5.1.1`,
};
export const CISCO = {
  vlanState: `${MAKER}.9.9.46.1.3.1.1.2`, vlanName: `${MAKER}.9.9.46.1.3.1.1.4`, trunking: `${MAKER}.9.9.46.1.6.1.1.14`, portVlan: `${MAKER}.9.9.68.1.2.2.1.2`,
};

const LLDP = '1.0.8802.1.1.2.1';
export const LLDP_LOCAL = { chassis: `${LLDP}.3.2`, idType: `${LLDP}.3.7.1.2`, id: `${LLDP}.3.7.1.3`, about: `${LLDP}.3.7.1.4` };
/** Rows are time.localPort.number. */
export const LLDP_FAR = {
  chassisType: `${LLDP}.4.1.1.4`, chassis: `${LLDP}.4.1.1.5`, portType: `${LLDP}.4.1.1.6`, port: `${LLDP}.4.1.1.7`,
  portAbout: `${LLDP}.4.1.1.8`, name: `${LLDP}.4.1.1.9`, about: `${LLDP}.4.1.1.10`, does: `${LLDP}.4.1.1.12`,
};
/** The address is in the row itself. */
export const LLDP_FAR_ADDRESS = `${LLDP}.4.2.1.3`;

const CDP = `${MAKER}.9.9.23.1.2.1.1`;
/** Rows are interface.number. */
export const CDP_FAR = { address: `${CDP}.4`, version: `${CDP}.5`, id: `${CDP}.6`, port: `${CDP}.7`, platform: `${CDP}.8`, does: `${CDP}.9` };

const ENTITY = `${MIB2}.47.1.1.1.1`;
export const PARTS = {
  about: `${ENTITY}.2`, inside: `${ENTITY}.4`, class: `${ENTITY}.5`, name: `${ENTITY}.7`, firmware: `${ENTITY}.9`, software: `${ENTITY}.10`,
  serial: `${ENTITY}.11`, maker: `${ENTITY}.12`, model: `${ENTITY}.13`,
};
/** Which interface a part is: rows are part.0, values are ifIndex addresses. */
export const PART_TO_INTERFACE = `${MIB2}.47.1.3.2.1.2`;

/** Which interface has an IP address: rows are the address itself. */
export const IP_TO_INTERFACE = `${MIB2}.4.20.1.2`;
/** Hardware addresses by IP address. The newer table also has IPv6. */
export const ARP = { old: `${MIB2}.4.22.1.2`, new: `${MIB2}.4.35.1.4` };

/** Rows are group.port. */
export const POE = { state: `${MIB2}.105.1.1.1.6`, class: `${MIB2}.105.1.1.1.10` };
/** Which part of a Cisco switch each PoE row is about. */
export const CISCO_POE_PART = `${MAKER}.9.9.402.1.2.1.11`;

/** Makers keep the watts in tables of their own. `limit` is the most the port may give, when there is one. */
export type WattsTable = { watts: string; limit?: string; perWatt: number; rows: 'group.port' | 'port' | 'interface' };
const fastpath = (at: string): WattsTable => ({ watts: `${MAKER}.${at}.15.1.1.1.2`, limit: `${MAKER}.${at}.15.1.1.1.1`, perWatt: 1000, rows: 'group.port' });
/** By the start of what the device calls itself (sysObjectID without 1.3.6.1.4.1). The longest match wins, and its tables are tried in order. */
export const WATTS: Record<string, WattsTable[]> = {
  // CISCO-POWER-ETHERNET-EXT-MIB, and CISCOSB-POE-MIB for the small business range
  '9': [{ watts: `${MAKER}.9.9.402.1.2.1.9`, limit: `${MAKER}.9.9.402.1.2.1.6`, perWatt: 1000, rows: 'group.port' }],
  '9.6.1': [{ watts: `${MAKER}.9.6.1.101.108.1.1.5`, limit: `${MAKER}.9.6.1.101.108.1.1.6`, perWatt: 1000, rows: 'group.port' }],
  // HP-ICF-POE-MIB and ARUBAWIRED-POE-MIB
  '11': [{ watts: `${MAKER}.11.2.14.11.1.9.1.1.1.8`, perWatt: 1000, rows: 'group.port' }],
  '47196': [{ watts: `${MAKER}.47196.4.1.1.3.8.1.1.1.7`, perWatt: 1000, rows: 'group.port' }],
  // One Broadcom table under several makers' numbers. All Netgear gear gives the same number, whichever of its two tables it has.
  '4526': [fastpath('4526.10'), fastpath('4526.11')], '674': [fastpath('674.10895.5000.2.6132.1.1')],
  // TPLINK-POWER-OVER-ETHERNET-MIB and MIKROTIK-MIB count in tenths of a watt
  '11863': [{ watts: `${MAKER}.11863.6.56.1.1.2.1.1.7`, limit: `${MAKER}.11863.6.56.1.1.2.1.1.4`, perWatt: 10, rows: 'port' }],
  '14988': [{ watts: `${MAKER}.14988.1.1.15.1.1.6`, perWatt: 10, rows: 'interface' }],
};
/** Many brands use Broadcom's own table without saying so. */
export const USUAL_WATTS: WattsTable[] = [fastpath('4413.1.1')];

/** The maker's part of what a device calls itself: '1.3.6.1.4.1.9.1.1208' gives '9.1.1208'. */
export const makerPart = (objectId: string): string => (objectId.startsWith(`${MAKER}.`) ? objectId.slice(MAKER.length + 1) : '');
