// Shows whatever is selected, on any page of a site. With nothing selected it says how the site is doing.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Target } from '../../../shared/live.ts';
import { useSelectionInAddress } from '../../app/selection.ts';
import { stillThere } from '../../app/site-store.ts';
import { useSite } from '../../app/site.tsx';
import { asksNow, cameFrom, markNow, sameTarget, textToTarget, type Section } from '../../app/where.ts';
import { useWide } from '../../app/wide.ts';
import { opensOver } from '../../ui/index.ts';
import { CableCard } from './CableCard.tsx';
import { FrameContext } from './Card.tsx';
import { DeviceCard } from './DeviceCard.tsx';
import { HostCard } from './HostCard.tsx';
import { targetName } from './names.ts';
import s from './panel.module.css';
import { PortCard } from './PortCard.tsx';
import { RackCard } from './RackCard.tsx';
import type { SheetSize } from './SidePanel.tsx';
import { SiteCard } from './SiteCard.tsx';

type InspectorProps = {
  section: Section;
  size: SheetSize;
  onSize: (s: SheetSize) => void;
  /** Moves the 3D view to something. Only on the rack page. */
  zoomTo?: (t: Target) => void;
};
/** What the browser's history knows of the way here. It still does after another page, or after loading this one again. */
const cardBefore = (): Target[] => { const from = cameFrom(); return from ? [from] : []; };

export function Inspector({ section, size, onSize, zoomTo }: InspectorProps) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const selected = useSite((x) => x.selected);
  const along = useSite((x) => x.along);
  const select = useSite((x) => x.select);
  const [passed, setPassed] = useState(cardBefore);
  /** The cards somebody came here by, without anything that has been removed since. */
  const trail = passed.filter((x) => sameTarget(stillThere(site, x), x));
  const last = trail.at(-1);
  const before = useRef<Target | null>(selected);
  const returning = useRef(false);
  useEffect(() => {
    const was = before.current;
    if (sameTarget(was, selected)) return;
    before.current = selected;
    // The address says so already when the browser went back or forward, or a link was followed. It only hears of it after this when somebody chose
    // something here.
    const byAddress = sameTarget(textToTarget(asksNow().get('at')), selected);
    const isBack = returning.current || (byAddress && !!last && sameTarget(last, selected));
    returning.current = false;
    if (!selected) setPassed([]);
    else if (isBack) setPassed(trail.length > 1 ? trail.slice(0, -1) : cardBefore);
    else if (byAddress && markNow()) setPassed(cardBefore);
    else if (was && !along) setPassed([...trail.slice(-19), was]);
  }, [selected]);
  const goTo = (t: Target): void => {
    if (sameTarget(cameFrom(), t)) { history.back(); return; }
    returning.current = true;
    select(t);
  };
  const frame = {
    section, size, onSize, zoomTo,
    back: last && !sameTarget(last, selected) ? { label: targetName(site, live, last), go: () => goTo(last) } : null,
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
