// Shows whatever is selected, on any page of a site. With nothing selected it says how the site is doing.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Target } from '../../../shared/live.ts';
import { lookup, portName } from '../../../shared/lookup.ts';
import type { Site, SiteLive } from '../../../shared/schema.ts';
import { useSelectionInAddress, useSite } from '../../app/site.tsx';
import { sameTarget, type Section } from '../../app/where.ts';
import { useWide } from '../../app/wide.ts';
import { opensOver } from '../../ui/index.ts';
import { CableCard } from './CableCard.tsx';
import { FrameContext } from './Card.tsx';
import { DeviceCard } from './DeviceCard.tsx';
import { HostCard } from './HostCard.tsx';
import s from './panel.module.css';
import { PortCard } from './PortCard.tsx';
import { RackCard } from './RackCard.tsx';
import type { SheetSize } from './SidePanel.tsx';
import { SiteCard } from './SiteCard.tsx';

/** What to call something in a few words, e.g. for 'Back to Core switch'. */
export function targetName(site: Site, live: SiteLive, t: Target): string {
  const l = lookup(site);
  if (t.type === 'device') return l.device.get(t.id)?.name ?? 'the device';
  if (t.type === 'port') return `${l.device.get(t.deviceId)?.name ?? 'the device'} port ${portName(site, t.deviceId, t.portId)}`;
  if (t.type === 'cable') { const c = l.cable.get(t.id); return c?.label ? `cable ${c.label}` : 'the cable'; }
  if (t.type === 'rack') return l.rack.get(t.id)?.name ?? 'the rack';
  if (t.type === 'host') return live.hosts.find((h) => h.key === t.key)?.name || 'what was found';
  return 'the site';
}

type InspectorProps = {
  section: Section;
  size: SheetSize;
  onSize: (s: SheetSize) => void;
  /** Moves the 3D view to something. Only on the rack page. */
  zoomTo?: (t: Target) => void;
};
export function Inspector({ section, size, onSize, zoomTo }: InspectorProps) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const selected = useSite((x) => x.selected);
  const select = useSite((x) => x.select);
  const [trail, setTrail] = useState<Target[]>([]);
  const before = useRef<Target | null>(selected);
  const returning = useRef(false);
  useEffect(() => {
    const was = before.current;
    if (sameTarget(was, selected)) return;
    before.current = selected;
    if (!selected) setTrail([]);
    else if (returning.current) setTrail((t) => t.slice(0, -1));
    else if (was) setTrail((t) => [...t.slice(-19), was]);
    returning.current = false;
  }, [selected]);
  const last = trail.at(-1);
  const frame = {
    section, size, onSize, zoomTo,
    back: last ? { label: targetName(site, live, last), go: () => { returning.current = true; select(last); } } : null,
    close: selected ? () => select(null) : null,
  };
  // On a phone a card covers the page, so going back closes it, or goes back to the card it was opened from.
  const goBack = useRef<(() => void) | null>(null);
  goBack.current = frame.back?.go ?? frame.close;
  const covers = useWide() || !selected ? 0 : trail.length + 1;
  useLayoutEffect(() => {
    const closed = Array.from({ length: covers }, () => opensOver(() => goBack.current?.(), 'card'));
    return () => { for (const c of closed) c(); };
  }, [covers]);
  const t = selected;
  return (
    <FrameContext value={frame}>
      {t?.type === 'device' ? <DeviceCard key={t.id} id={t.id} />
        : t?.type === 'port' ? <PortCard key={`${t.deviceId}/${t.portId}`} deviceId={t.deviceId} portId={t.portId} />
          : t?.type === 'cable' ? <CableCard key={t.id} id={t.id} />
            : t?.type === 'rack' ? <RackCard key={t.id} id={t.id} />
              : t?.type === 'host' ? <HostCard key={t.key} hostKey={t.key} />
                : <SiteCard />}
    </FrameContext>
  );
}

/** For pages that are a list: the page, and beside it whatever is selected. */
export function WithPanel({ section, children }: { section: Section; children: ReactNode }) {
  const selected = useSite((x) => x.selected);
  const [size, setSize] = useState<SheetSize>('half');
  useSelectionInAddress(section);
  const open = selected !== null && selected.type !== 'site';
  useEffect(() => { if (open) setSize('half'); }, [open]);
  return <div className={s.beside} data-open={open || undefined}>{children}{open && <Inspector section={section} size={size} onSize={setSize} />}</div>;
}
