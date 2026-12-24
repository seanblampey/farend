// While two ports are being connected in the rack, choosing one in the panel's list is as good as picking it in the picture.
import { createContext } from 'react';
import type { Jack3D } from '../../three/types.ts';

/** null at any other time. `from` is the port that the cable in the hand starts from. */
export const PickPort = createContext<{ from: Jack3D | null; pick: (port: Jack3D) => void } | null>(null);
