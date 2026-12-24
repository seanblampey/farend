// What the columns of a sheet can hold.

/** Both ends of a cable, and the patch panel between them in a sheet that says what is on each side of one. */
export type EndOf = 'from' | 'via' | 'to';
export type Thing = 'device' | 'port' | 'place' | 'ip' | 'mac';
/** In a sheet with one cable on each row. */
export type CableColumn = `${EndOf}.${Thing}` | 'label' | 'kind' | 'color' | 'length' | 'unit' | 'speed' | 'watts' | 'vlan' | 'status' | 'flag' | 'notes';
export type DeviceFact = 'name' | 'kind' | 'maker' | 'model' | 'place' | 'room' | 'rack' | 'u' | 'ip' | 'mac' | 'hostname' | 'serial' | 'asset' | 'firmware' | 'link' | 'status' | 'flag' | 'notes';
/** In a sheet with one device on each row. */
export type DeviceColumn = `device.${DeviceFact}`;
export type Column = CableColumn | DeviceColumn;
export type About = 'cables' | 'devices';

/** Which columns hold each thing, counting from 0. */
export type Columns = Map<Column, number[]>;
/** Only places and notes are ever spread over several columns, such as 'Room' and 'Outlet'. */
export const canSpread = (column: Column): boolean => /(^|\.)(place|notes)$/.test(column);
export function put(columns: Columns, column: Column, i: number): void {
  const at = columns.get(column);
  if (!at) columns.set(column, [i]); else if (canSpread(column)) at.push(i);
}

/** What somebody has said about each column, from left to right: null for one that isn't used, and undefined where nobody has said anything. */
export type Said = (Column | null | undefined)[];
/** What somebody has said goes in first, so that nothing that is worked out can take its place. */
export function startWith(said: Said): Columns {
  const columns: Columns = new Map();
  said.forEach((column, i) => { if (column) put(columns, column, i); });
  return columns;
}

const ENDS: EndOf[] = ['from', 'via', 'to'];
export const CABLE_COLUMNS: CableColumn[] = [
  ...ENDS.flatMap((end) => (['device', 'port', 'place', 'ip', 'mac'] as const).map((thing): CableColumn => `${end}.${thing}`)),
  'label', 'kind', 'color', 'length', 'unit', 'speed', 'watts', 'vlan', 'status', 'flag', 'notes',
];
export const DEVICE_COLUMNS: DeviceColumn[] = (['name', 'kind', 'maker', 'model', 'place', 'room', 'rack', 'u', 'ip', 'mac', 'hostname', 'serial', 'asset', 'firmware', 'link', 'status', 'flag', 'notes'] as const)
  .map((fact): DeviceColumn => `device.${fact}`);
export const isAbout = (about: About, column: Column): boolean => column.startsWith('device.') === (about === 'devices');

/** Enough to say what is on both ends of a cable. */
export const hasBothEnds = (c: Columns): boolean => c.has('from.device') && (c.has('to.device') || (c.has('to.place') && c.has('from.port')));
/** Enough to tell one device from another. */
export const hasNames = (c: Columns): boolean => (['name', 'hostname', 'asset', 'mac', 'ip', 'serial'] as const).some((fact) => c.has(`device.${fact}`));
