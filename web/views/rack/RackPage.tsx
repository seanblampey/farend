// The heart of Farend: the racks, what is selected in them, and what is on the far end of every cable.
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { whyNot } from '../../../shared/ops.ts';
import { lookup } from '../../../shared/lookup.ts';
import type { Target } from '../../../shared/live.ts';
import type { Rack } from '../../../shared/schema.ts';
import { fileName } from '../../../shared/words.ts';
import { useKeys } from '../../app/keys.ts';
import { followedCables } from '../../app/site-store.ts';
import { useSelectionInAddress } from '../../app/selection.ts';
import { useCanEdit, useSite, useSiteStore } from '../../app/site.tsx';
import { useLightsOff } from '../../app/theme.ts';
import { siteLink } from '../../app/where.ts';
import { notch, useBeside, useWide } from '../../app/wide.ts';
import { RackDrawing } from '../../draw/RackDrawing.tsx';
import { RackView, pickToTarget, type Padding } from '../../draw/RackView.tsx';
import { useSide } from '../../draw/side.ts';
import type { Events3D, Hover3D, Jack3D, Pick3D, RackScene, View3D } from '../../three/types.ts';
import { Button, ButtonLink, Empty, Menu, MenuItem, RackIcon, Segments, messagesAbove, saveFile, say, useTitle } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import { Inspector } from '../inspect/Inspector.tsx';
import { PickPort } from '../inspect/pick-port.ts';
import { asideWidth, sheetHeights, type SheetSize } from '../inspect/SidePanel.tsx';
import { HoverCard } from './HoverCard.tsx';
import { looks, type Look } from './looks.ts';
import s from './rack.module.css';
import { ConnectBar, EditBar, LookBar, type Angle } from './Toolbar.tsx';
import { joinPick, useJoin } from './useJoin.ts';
import { gearView, jackFor, jackView, viewOf, type Going } from './views.ts';

const canHover = matchMedia('(hover: hover)');
/** Where somebody stands to see whole racks, if that is what this view does. */
const angleOf = ({ type }: View3D): Angle | null => (type === 'home' || type === 'front' || type === 'back' ? type : null);

export function RackPage() {
  return useSite((x) => x.site.racks.length > 0) ? <Workspace /> : <NoRacks />;
}

function NoRacks() {
  const site = useSite((x) => x.site);
  const canEdit = useCanEdit();
  useTitle(`Racks, ${site.name}`);
  return (
    <Empty alone title="No racks yet" actions={canEdit && <><Button look="main" icon={<RackIcon size={17} />} onClick={() => openEditor({ type: 'rack-new' })}>Add a rack</Button><ButtonLink to={siteLink(site.id, 'network')}>Scan this network</ButtonLink></>}>
      Your racks will stand here in 3D, with every port and every cable. Start by adding one, or let Farend look at the network and find what is there.
    </Empty>
  );
}

function Workspace() {
  const store = useSiteStore();
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const selected = useSite((x) => x.selected);
  const lights = useSite((x) => x.lights);
  const mode = useSite((x) => x.mode);
  const shownRack = useSite((x) => x.rackId);
  const { select, setLights, setMode, showRack, change } = store.getState();
  const canEdit = useCanEdit();
  const wide = useWide();
  const beside = useBeside();
  /** A phone on its side puts the card away while gear is moved or plugged in, because that takes the whole width. The style sheet does it. */
  const away = beside && !wide && mode !== 'look';
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<RackScene | null>(null);
  const [can3d, setCan3d] = useState(true);
  const [wantFlat, setWantFlat] = useState(false);
  const [size, setSize] = useState<SheetSize>('peek');
  const [view, setView] = useState<View3D>(() => looks.first(site.id)?.view ?? { type: 'home' });
  const [angle, setAngle] = useState<Angle>(angleOf(view) ?? 'home');
  const [hover, setHover] = useState<Hover3D>(null);
  const [moving, setMoving] = useState<Events3D['move'] | null>(null);
  useLightsOff(!lights);
  useSelectionInAddress('rack');
  const flat = wantFlat || !can3d;
  const racks = useMemo(() => [...site.racks].sort((a, b) => a.order - b.order), [site.racks]);
  const rackId = shownRack && racks.some((r) => r.id === shownRack) ? shownRack : null;
  // While things are being changed nothing is greyed out, because any port could be the next one.
  const followed = useMemo(() => (mode === 'look' ? followedCables(site, selected, lights) : null), [site, selected, lights, mode]);

  // Picking something in the picture leaves the camera alone. Choosing it anywhere else goes and finds it.
  const fromPicture = useRef(false);
  const pickHere = (t: Target | null) => {
    fromPicture.current = true;
    select(t);
    // Its card comes up on a phone, but not between one lead and the next.
    if (t && !wide && mode !== 'connect') setSize((x) => (x === 'peek' ? 'half' : x));
  };
  const goTo = useCallback((to: Going | null) => {
    if (!to) return;
    const now = store.getState();
    if (now.rackId && now.rackId !== to.rackId) now.showRack(to.rackId);
    setView(to.view);
  }, [store]);
  const zoomTo = useCallback((t: Target) => goTo(viewOf(store.getState().site, t, true)), [goTo, store]);
  const now = useRef<Look>({ view, rackId: shownRack });
  now.current = { view, rackId: shownRack };
  useEffect(() => {
    const before = looks.again(site.id, selected);
    if (before) {
      showRack(before.rackId);
      setAngle((a) => angleOf(before.view) ?? a);
      setView(before.view);
    } else if (!fromPicture.current && selected) goTo(mode === 'connect' ? gearView(site, selected) : viewOf(site, selected));
    fromPicture.current = false;
    return () => looks.left(site.id, selected, now.current);
  }, [selected, goTo]);

  /** The flat drawing turns over for a jack that only shows on the other side. */
  const jack = useMemo(() => (flat && selected ? jackFor(site, selected) : null), [flat, site, selected]);
  const { side, turnBack } = useSide(site, jack, angle === 'back' ? 'rear' : 'front');
  const stand = (a: Angle) => { setAngle(a); turnBack(); setView({ type: a }); };
  const whole = () => setView({ type: angle });
  const joining = useJoin((id) => pickHere({ type: 'cable', id }));
  const { drop, pick, from } = joining;
  /** The panel's list of ports takes part too, for things that aren't in a rack and for people without a mouse. */
  const pickPort = mode === 'connect' ? { from, pick: (e: Jack3D) => { goTo(jackView(site, e)); pick(e); } } : null;
  useEffect(() => {
    setMoving(null);
    if (mode === 'look') { drop(); return; }
    // Moving gear is easiest straight on. Plugging things together is easiest close up.
    setAngle('front');
    setView((mode === 'connect' && gearView(site, selected)?.view) || { type: 'front' });
  }, [mode]);
  useEffect(() => () => { store.getState().setMode('look'); }, [store]);
  useEffect(() => { if (!canEdit) setMode('look'); }, [canEdit, setMode]); // an admin may have changed what they may do just now

  const onPick = (p: Pick3D | null) => {
    if (mode === 'connect') {
      const meant = joinPick(site, p);
      if (meant.do === 'pick') pick(meant.end); else if (meant.do === 'look') setView(meant.view); else if (meant.do === 'say') say(meant.words); else drop();
      return;
    }
    if (p?.type === 'space') { openEditor({ type: 'device-new', place: { type: 'rack', rackId: p.rackId, u: p.u, offset: 0, side: 'front' } }); return; }
    pickHere(pickToTarget(p));
  };
  const onMove = (m: Events3D['move']) => {
    setMoving(m.done ? null : m);
    const d = lookup(store.getState().site).device.get(m.deviceId);
    if (!m.done || !m.ok || d?.place.type !== 'rack') return;
    if (d.place.rackId === m.rackId && d.place.u === m.u && d.place.offset === m.offset) return;
    void change([{ op: 'device.update', id: d.id, patch: { place: { ...d.place, rackId: m.rackId, u: m.u, offset: m.offset } } }], `${d.name} moved`);
  };
  const [movingWords, movingBad] = useMemo((): [string, boolean] => {
    const d = moving && lookup(site).device.get(moving.deviceId);
    if (!d || d.place.type !== 'rack') return ['Drag gear to move it. Pick an empty unit to fill it.', false];
    const no = whyNot(site, { ...d, place: { ...d.place, rackId: moving.rackId, u: moving.u, offset: moving.offset } });
    return no ? [no.message, true] : [`${d.name} to unit ${moving.u}`, false];
  }, [moving, site]);

  const picture = async () => {
    const file = await scene.current?.picture(2400, 1500).catch(() => null);
    if (!file) { say('The picture could not be made.', { tone: 'bad' }); return; }
    saveFile(fileName(site.name, '-racks.png'), file);
  };

  useKeys({
    l: () => setLights(!lights), 0: whole,
    escape: () => { if (from) drop(); else if (mode !== 'look') setMode('look'); else select(null); },
    ...(canEdit && !flat ? { e: () => setMode(mode === 'edit' ? 'look' : 'edit'), c: () => setMode(mode === 'connect' ? 'look' : 'connect') } : {}),
  });

  // The bar takes more lines where there is little room, and the picture makes way for it. Never while something is in the hand, or it would slip.
  const [barHeight, setBarHeight] = useState(46);
  const onBar = useCallback((el: HTMLDivElement | null) => {
    const rest = messagesAbove(el);
    if (!el) return;
    const sized = new ResizeObserver(() => setBarHeight(el.offsetHeight));
    sized.observe(el);
    return () => { sized.disconnect(); rest?.(); };
  }, []);
  const bar = useRef(barHeight);
  if (!moving && !joining.pulled) bar.current = barHeight;
  /** Where the button that says which rack ends. */
  const [corner, setCorner] = useState(0);
  // The card can only be measured once it is on the page.
  const [, measure] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => measure(), [beside, away]);
  const low = beside ? 0 : sheetHeights()[size === 'full' ? 'peek' : size];
  const padding: Padding = wide ? { top: racks.length > 1 ? 64 : 20, right: asideWidth() + 24, bottom: bar.current + 34, left: 24 }
    // On its side a phone has no height to spare, so whole racks stand next to that button. Close up, the edges are all that is under it.
    : beside ? { top: 12, right: away ? 12 + notch() : asideWidth() + 12, bottom: bar.current + 22, left: Math.max(12 + notch(), view.type === 'port' || view.type === 'device' || view.type === 'jacks' ? 0 : corner + 10) }
    : { top: 60, right: 14, bottom: low + bar.current + 20, left: 14 };
  const drawing = (
    <div className={s.drawings}>
      {racks.filter((r) => !rackId || r.id === rackId).map((r) => <figure key={r.id}><figcaption>{r.name}</figcaption><RackDrawing site={site} rackId={r.id} live={live} side={side} selected={selected} followed={followed} onPick={pickHere} names /></figure>)}
    </div>
  );
  const room = box.current?.getBoundingClientRect();
  return (
    <div ref={box} className={s.room} data-mode={mode} style={{ '--low': `${low}px` } as React.CSSProperties}>
      <h1 className="only-read-aloud">The racks at {site.name}</h1>
      {racks.length > 1 && <RackPicker racks={racks} current={rackId} onCorner={setCorner} onPick={(id) => { showRack(id); setView({ type: angle }); }} />}
      {wantFlat ? <div className={s.canvas}>{drawing}</div> : (
        <RackView className={s.canvas} site={site} live={live} rackIds={rackId ? [rackId] : undefined} selected={selected} from={from}
          followed={followed} lights={lights} mode={mode} view={view} padding={padding} label={`The racks at ${site.name} in 3D. The panel beside it lists everything in them.`}
          onPick={onPick} onHover={(h) => setHover(canHover.matches ? h : null)} onMove={onMove} onConnect={joining.pull} leadColor={joining.color}
          onScene={(x) => { scene.current = x; }} onFlat={() => { setCan3d(false); setAngle((a) => (a === 'home' ? 'front' : a)); }} flat={drawing} />
      )}
      {hover && !moving && !wantFlat && room && <HoverCard hover={hover} width={room.width - (beside && !away ? asideWidth() : 0)} height={room.height} connecting={mode === 'connect'} from={from} />}
      <div ref={onBar} className={s.controls}>
        {mode === 'edit' ? <EditBar words={movingWords} bad={movingBad} /> : mode === 'connect' ? <ConnectBar {...joining} angle={view.type === angle ? angle : null} onAngle={stand} />
          : <LookBar angle={flat ? (side === 'rear' ? 'back' : 'front') : view.type === angle ? angle : null} onAngle={stand} onWhole={whole} flat={flat} onFlat={can3d ? (f) => { setWantFlat(f); if (f) setAngle('front'); else stand('home'); } : null} onPicture={flat ? null : () => void picture()} />}
      </div>
      <PickPort.Provider value={pickPort}><Inspector section="rack" size={size} onSize={setSize} zoomTo={flat ? undefined : zoomTo} /></PickPort.Provider>
    </div>
  );
}

function RackPicker({ racks, current, onCorner, onPick }: { racks: Rack[]; current: string | null; /** Where it ends, each time that changes. */ onCorner: (x: number) => void; onPick: (id: string | null) => void }) {
  const wide = useWide();
  const box = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const sized = new ResizeObserver(() => onCorner(el.offsetLeft + el.offsetWidth));
    sized.observe(el);
    return () => { sized.disconnect(); onCorner(0); };
  }, [onCorner]);
  if (wide && racks.length <= 4) {
    return <div ref={box} className={s.racks}><Segments label="Which rack" value={current ?? 'all'} onChange={(v) => onPick(v === 'all' ? null : v)} options={[{ value: 'all', label: 'All racks' }, ...racks.map((r) => ({ value: r.id, label: r.name }))]} /></div>;
  }
  return (
    <div ref={box} className={s.racks}>
      <Menu label="Which rack" button={<Button icon={<RackIcon size={17} />}>{racks.find((r) => r.id === current)?.name ?? 'All racks'}</Button>}>
        <MenuItem checked={current === null} onSelect={() => onPick(null)}>All racks</MenuItem>
        {racks.map((r) => <MenuItem key={r.id} checked={r.id === current} onSelect={() => onPick(r.id)}>{r.name}</MenuItem>)}
      </Menu>
    </div>
  );
}
