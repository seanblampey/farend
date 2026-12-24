// Things out in the building. One list, for everything that has to tell them from what is in a rack.
import type { Device, DeviceKind } from './schema.ts';

/** They sit at the end of a building's fixed wiring, so on a patch panel they arrive at the back. */
export const OUT_THERE: ReadonlySet<DeviceKind> = new Set<DeviceKind>([
  'access-point', 'camera', 'phone', 'printer', 'computer', 'laptop', 'mobile', 'tv', 'speaker', 'till', 'controller', 'sensor', 'door', 'iot',
]);
/** The same about one device. Something nobody has named the kind of goes by whether it is in a rack. */
export const isOutThere = (d: Pick<Device, 'kind' | 'place'>): boolean => OUT_THERE.has(d.kind) || (d.kind === 'other' && d.place.type === 'room');
