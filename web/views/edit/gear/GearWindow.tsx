// STUB: being built. Windows for equipment, racks, rooms and the site itself.
import type { Edit } from '../open.ts';

export type GearEdit = Extract<Edit, { type: 'device-new' | 'device' | 'rack-new' | 'rack' | 'rooms' | 'site' }>;
export function GearWindow(_: { edit: GearEdit; onClose: () => void }) { return null; }
