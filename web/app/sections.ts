// The parts of a site, in the order of the tabs, with the name and picture each one goes by everywhere.
import { History, List, Map as MapIcon, QrCode, Radar } from 'lucide-react';
import type { ReactNode } from 'react';
import { CableIcon, RackIcon } from '../ui/index.ts';
import type { Section } from './where.ts';

export type Picture = (p: { size?: number }) => ReactNode;

export const SECTIONS: { id: Section; name: string; Icon: Picture }[] = [
  { id: 'rack', name: 'Racks', Icon: RackIcon },
  { id: 'map', name: 'Map', Icon: MapIcon },
  { id: 'devices', name: 'Devices', Icon: List },
  { id: 'cables', name: 'Cables', Icon: CableIcon },
  { id: 'network', name: 'Network', Icon: Radar },
  { id: 'history', name: 'History', Icon: History },
  { id: 'share', name: 'Share and print', Icon: QrCode },
];
