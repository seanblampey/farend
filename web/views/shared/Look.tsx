// The rack a sign was stuck on, and what is on the far end of everything in it. Made for someone who has never seen Farend.
import { ChevronsUpDown, Maximize, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import type { Target } from '../../../shared/live.ts';
import { lookup } from '../../../shared/lookup.ts';
import type { Rack } from '../../../shared/schema.ts';
import { useKeys } from '../../app/keys.ts';
import { followedCables } from '../../app/site-store.ts';
import { useSite, useSiteStore } from '../../app/site.tsx';
import { useLightsOff } from '../../app/theme.ts';
import { targetToText } from '../../app/where.ts';
import { notch, useBeside, useWide } from '../../app/wide.ts';
import { RackView, pickToTarget, type Padding } from '../../draw/RackView.tsx';
import { useSide } from '../../draw/side.ts';
import type { Hover3D, View3D } from '../../three/types.ts';
import { Button, Empty, IconButton, Menu, MenuItem, RackIcon, Segments, State, useTitle } from '../../ui/index.ts';
import { cardName } from '../inspect/names.ts';
import { asideWidth, sheetHeights, type ListPlace, type SheetSize } from '../inspect/SidePanel.tsx';
import { HoverCard } from '../rack/HoverCard.tsx';
import { jackFor, viewOf } from '../rack/views.ts';
import { Bar, Lights, ViewOnly } from './Bar.tsx';
import { Cards, type Shown } from './Cards.tsx';
import { isHere, racksInOrder, type Start } from './door.ts';
import { FlatRack } from './FlatRack.tsx';
import { Home } from './Home.tsx';
import s from './shared.module.css';
import { useAddress } from './useAddress.ts';
import { useFocusAlong } from './useFocusAlong.ts';

const canHover = matchMedia('(hover: hover)');
const fingers = matchMedia('(pointer: coarse)');
type Angle = 'home' | 'front' | 'back';
/** One of the smallest phones on its side. There the rack gets the full height, and what sits over it moves to the sides. */
const SHORT = 420;

/** `stale` says since when there has been no news, or nothing while all is well. */
export function Look({ start, stale }: { start: Start; stale: string }) {
  const store = useSiteStore();
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const selected = useSite((x) => x.selected);
  const lights = useSite((x) => x.lights);
  const shownRack = useSite((x) => x.rackId);
  const { select, setLights, showRack } = store.getState();
  const wide = useWide();
  const beside = useBeside();
  const touch = fingers.matches;
  const l = lookup(site);
  const racks = useMemo(() => racksInOrder(site), [site]);

  // Being at a rack is the resting state here, so 'rack.x' in the address opens no card.
  const open: Shown | null = selected && selected.type !== 'rack' && selected.type !== 'site' && isHere(site, selected) ? selected : null;
  const rackId = [selected?.type === 'rack' ? selected.id : null, shownRack, start.rackId, racks[0]?.id].find((id) => id && l.rack.has(id)) ?? null;
  const rack = l.rack.get(rackId ?? '');
  const sign = l.rack.get(start.signId ?? '');
  useTitle([open ? cardName(site, live, open) : rack?.name, site.name].filter(Boolean).join(', '));

  const box = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [size, setSize] = useState<SheetSize>(start.lost || !start.rackId ? 'half' : 'peek');
  const [flat, setFlat] = useState(false);
  const [angle, setAngle] = useState<Angle>('home');
  const [view, setView] = useState<View3D>({ type: 'home' });
  const [hover, setHover] = useState<Hover3D>(null);
  useLightsOff(!lights);
  const followed = useMemo(() => followedCables(site, open, lights), [site, open, lights]);
  /** The jack to look at when what was picked is a cable, or is somewhere else in the building. */
  const spot = useMemo(() => {
    const at = open && jackFor(site, open);
    return at?.rackId === rackId ? { type: 'port' as const, deviceId: at.deviceId, portId: at.portId } : null;
  }, [site, open, rackId]);
  /** The flat drawing turns itself over for a jack on the other side, and goes back to the side they chose afterwards. */
  const { side, turnBack } = useSide(site, flat ? spot : null, angle === 'back' ? 'rear' : 'front');

  const home = (id = rackId) => select(id ? { type: 'rack', id } : null);
  const close = useAddress(open, rackId, home);
  const stand = (a: Angle) => { setAngle(a); turnBack(); setView({ type: a }); };
  const whole = useCallback(() => setView({ type: angle }), [angle]);
  const show = useCallback((t: Target, close: boolean) => {
    const to = viewOf(store.getState().site, t, close);
    if (!to) return;
    store.getState().showRack(to.rackId);
    setView(to.view);
  }, [store]);
  const zoomTo = useCallback((t: Target) => show(t, true), [show]);

  // With a mouse, picking something in the picture leaves the camera alone. A fingertip covers three or four ports of a whole rack,
  // so by touch it always goes close, where the numbers can be read and the next port along is easy to hit.
  const still = useRef(false);
  const pick = (t: Target | null) => { if (!t) { if (open) close(); return; } still.current = wide && !touch; select(t); };
  const phone = !wide;
  const wasOpen = useRef(false);
  /** What a card took the place of: how high the sheet stood, and how far down its list was. Going back brings back both. */
  const stood = useRef(size);
  const place = useRef<ListPlace>({ subject: '', top: 0 });
  useEffect(() => {
    if (open) {
      if (!wasOpen.current) stood.current = size;
      if (!still.current) show(open, touch);
      setSize('half');
    } else if (wasOpen.current && phone) { whole(); setSize(stood.current); }
    still.current = false;
    wasOpen.current = !!open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phone, show, touch]);
  // Another rack is for looking at: from as far back as it takes, with no sheet over it and no old search beside it.
  const atRack = useRef(rackId);
  useEffect(() => {
    if (atRack.current === rackId) return;
    atRack.current = rackId;
    if (open) return;
    whole();
    setSize((x) => (x === 'full' ? 'half' : x));
  }, [rackId, open, whole]);
  const goTo = (id: string) => { stood.current = 'peek'; setQ(''); showRack(id); home(id); whole(); };
  // At once: on a slow computer the first letter typed would otherwise be gone before the box has the keyboard.
  const find = () => { flushSync(() => { if (open) home(); setSize('full'); }); field.current?.focus(); field.current?.select(); };
  useKeys({ l: () => setLights(!lights), 0: whole, '/': find, 'mod+k': find, escape: () => { if (open) close(); } });

  // The strip along the top grows by a line when names are long, and the rack moves down out of its way.
  const strip = useRef<HTMLDivElement>(null);
  const [clear, setClear] = useState(0);
  useEffect(() => {
    if (!strip.current) return;
    const seen = new ResizeObserver(([e]) => setClear(e.target.clientHeight));
    seen.observe(strip.current);
    return () => seen.disconnect();
  }, [!rack]);
  const onFocus = useFocusAlong(open && targetToText(open), box, () => (wide ? field.current : null));
  // The sheet can only be measured once it is on the page, and it is another height when the phone is turned.
  const [, measure] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => { measure(); addEventListener('resize', measure); return () => removeEventListener('resize', measure); }, []);
  const low = beside ? 0 : sheetHeights()[size === 'full' ? 'peek' : size];
  const top = clear ? clear + (wide ? 32 : 24) : 16;
  const padding: Padding = wide ? { top, right: asideWidth() + 24, bottom: 76, left: 24 } : beside ? { top: 12, right: asideWidth() + 12, bottom: 76, left: 12 + notch() } : innerHeight <= SHORT ? { top: 10, right: 14, bottom: low + 10, left: 14 } : { top, right: 14, bottom: low + 64, left: 14 };
  const zoomed = view.type === 'port' || view.type === 'device';
  const near = zoomed && (!wide || touch);
  const standing: Angle | null = (flat ? near : zoomed) ? null : !flat ? angle : side === 'rear' ? 'back' : 'front';
  const marked = spot && open?.type === 'device' ? spot : open;
  const room = box.current?.getBoundingClientRect();
  return (
    <div className={s.app}>
      <Bar name={site.name} note={stale ? <p className={s.viewOnly}><State tone="slow">{stale}</State></p> : <ViewOnly />} end={<Lights />} />
      <main ref={box} className={s.room} style={{ '--low': `${low}px` } as CSSProperties} onFocus={onFocus}>
        {/* First, though it is drawn on the right: the list says all that the picture does, and works from the keyboard. */}
        {open ? <Cards open={open} close={close} size={size} onSize={setSize} zoomTo={flat || !rack ? undefined : zoomTo} />
          : <Home rackId={rack?.id ?? null} lost={start.lost && !sign} touch={touch} q={q} onQ={setQ} size={size} onSize={setSize} place={place} field={field} />}
        {rack && (
          <>
            <div className={s.canvas}><RackView className={s.fill} site={site} live={live} rackIds={[rack.id]} selected={marked} followed={followed} lights={lights} view={view} padding={padding}
              label={`${rack.name} in 3D. The list beside it says the same.`} onPick={(p) => pick(pickToTarget(p))} onHover={(h) => setHover(canHover.matches ? h : null)}
              onFlat={() => { setFlat(true); setAngle((a) => (a === 'home' ? 'front' : a)); }}
              flat={<FlatRack rackId={rack.id} side={side} selected={near && spot ? spot : marked} followed={followed} near={near} padding={padding} onPick={pick} />} /></div>
            {hover && !flat && room && <HoverCard hover={hover} width={room.width - (beside ? asideWidth() : 0)} height={room.height} connecting={false} />}
            <div ref={strip} className={s.top}>
              {racks.length > 1 && <Racks racks={racks} current={rack.id} sign={sign?.id} onPick={goTo} />}
              {sign && sign.id !== rack.id && <div className={s.away}><p>Not the rack you scanned</p>{wide && <Button size="small" icon={<Undo2 size={15} />} onClick={() => goTo(sign.id)}>Back to {sign.name}</Button>}</div>}
            </div>
            <div className={s.stand} role="toolbar" aria-label="The view">
              <Segments label="Where you are standing" value={standing} onChange={stand} onAgain={standing ? () => stand(standing) : undefined} options={[...(flat ? [] : [{ value: 'home' as const, label: 'Corner' }]), { value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} />
              <IconButton icon={<Maximize size={17} />} label="See the whole rack" keys="0" onClick={whole} />
            </div>
          </>
        )}
        {!rack && <div className={s.noRacks}><Empty title="No racks drawn yet">Everything that has been written down is in the list. Pick something, or search for a name or a label.</Empty></div>}
      </main>
    </div>
  );
}

function Racks({ racks, current, sign, onPick }: { racks: Rack[]; current: string; sign?: string; onPick: (id: string) => void }) {
  const wide = useWide();
  if (wide && racks.length <= 4 && racks.reduce((sum, r) => sum + r.name.length, 0) <= 60) return <Segments label="Which rack" value={current} onChange={onPick} options={racks.map((r) => ({ value: r.id, label: r.name }))} />;
  return (
    <Menu label="Which rack" button={<Button icon={<RackIcon size={17} />}><span className={s.rackName}>{racks.find((r) => r.id === current)?.name}</span><ChevronsUpDown size={15} aria-hidden="true" /></Button>}>
      {racks.map((r) => <MenuItem key={r.id} checked={r.id === current} end={r.id === sign && 'You scanned this one'} onSelect={() => onPick(r.id)}>{r.name}</MenuItem>)}
    </Menu>
  );
}
