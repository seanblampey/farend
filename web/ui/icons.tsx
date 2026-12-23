// Pictures for each kind of device. Drawn to match Lucide (24 grid, 2px round strokes) where Lucide has nothing for our trade.
import {
  BatteryCharging, Blocks, Camera, Computer, Cpu, DoorOpen, HardDrive, Laptop, PanelTop, Phone, Plug, Printer, Router, Server, ShieldCheck, Smartphone, Speaker,
  Square, Store, Thermometer, Tv, Video, Wifi, Globe, type LucideProps,
} from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import type { DeviceKind } from '../../shared/schema.ts';
import { DEVICE_KINDS } from '../../shared/words.ts';

const draw = (paths: ReactNode) => function Icon({ size = 24, strokeWidth = 2, color: _color, ...p }: LucideProps) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>{paths}</svg>;
};

export const JackIcon = draw(<><path d="M4 9h3V5h10v4h3v11H4z" /><path d="M8 16v4M12 16v4M16 16v4" /></>);
export const SwitchIcon = draw(<><rect x="2" y="7" width="20" height="10" rx="1.500" /><path d="M6 11v2M9.500 11v2M13 11v2M17 11h1.500M17 13h1.500" /></>);
export const PanelIcon = draw(<><rect x="2" y="8" width="20" height="8" rx="1" /><path d="M6 11h1.500v2H6zM11.200 11h1.500v2h-1.500zM16.500 11H18v2h-1.500z" /></>);
export const RackIcon = draw(<><path d="M5 3v18M19 3v18M3 21h4M17 21h4M5 3h14" /><path d="M5 7.500h14M5 11.500h14M5 15.500h14" /></>);
export const CableIcon = draw(<><path d="M4 4h4v5H4zM16 15h4v5h-4z" /><path d="M6 9v5a4 4 0 0 0 4 4 4 4 0 0 0 4-4v-3a4 4 0 0 1 4-4 0 0 0 0 1 0 0v8" /></>);
export const TidyIcon = draw(<><rect x="2" y="9" width="20" height="6" rx="1" /><path d="M7 9v6M12 9v6M17 9v6" /></>);

const ICONS: Record<DeviceKind, ComponentType<LucideProps>> = {
  modem: Globe, router: Router, firewall: ShieldCheck, switch: SwitchIcon, 'patch-panel': PanelIcon, 'access-point': Wifi,
  server: Server, storage: HardDrive, recorder: Video, ups: BatteryCharging, pdu: Plug, camera: Camera, phone: Phone, printer: Printer,
  computer: Computer, laptop: Laptop, mobile: Smartphone, tv: Tv, speaker: Speaker, till: Store, controller: Cpu, sensor: Thermometer, door: DoorOpen,
  iot: Blocks, 'cable-manager': TidyIcon, shelf: PanelTop, blank: Square, other: Square,
};

export function DeviceIcon({ kind, size = 18, label = false }: { kind: DeviceKind; size?: number; label?: boolean }) {
  const Icon = ICONS[kind];
  return <><Icon size={size} strokeWidth={1.800} aria-hidden="true" />{label && <span className="only-read-aloud">{DEVICE_KINDS[kind].one}</span>}</>;
}
