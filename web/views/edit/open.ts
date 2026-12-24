// Opens an edit window from anywhere: `openEditor({ type: 'device', id })`. The windows themselves are in Editors.tsx.
import { create } from 'zustand';
import type { CableEnd, DeviceKind, Place } from '../../../shared/schema.ts';

export type Edit =
  /** Add equipment. `hostKey` starts from something found on the network. */
  | { type: 'device-new'; place?: Place; hostKey?: string; kind?: DeviceKind }
  | { type: 'device'; id: string }
  | { type: 'port'; deviceId: string; portId: string }
  | { type: 'cable-new'; from?: CableEnd; to?: CableEnd }
  | { type: 'cable'; id: string }
  | { type: 'rack-new' }
  /** `size` starts at how tall it is, for a rack that turns out to be too small. */
  | { type: 'rack'; id: string; size?: boolean }
  | { type: 'rooms' }
  /** The site's own name, code, address and notes. */
  | { type: 'site' }
  /** Bring in devices and cables from a spreadsheet. `about` is what somebody is most likely to have in it. */
  | { type: 'import'; about?: 'cables' | 'devices' };

const store = create<{ open: Edit | null }>()(() => ({ open: null }));
export const openEditor = (open: Edit): void => store.setState({ open });
export const closeEditor = (): void => store.setState({ open: null });
export const useEditor = (): Edit | null => store((s) => s.open);
