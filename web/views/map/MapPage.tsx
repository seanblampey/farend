// How everything connects: the internet on one side, the real cables in their real colours, and whatever is on the far end of each.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { intoCard } from '../../app/arrive.ts';
import { useKeys } from '../../app/keys.ts';
import { useSelectionInAddress, useSite, useSiteStore } from '../../app/site.tsx';
import { useLightsOff, useReducedMotion } from '../../app/theme.ts';
import { notch, useBeside, useWide } from '../../app/wide.ts';
import { messagesAbove, useTitle } from '../../ui/index.ts';
import { Inspector } from '../inspect/Inspector.tsx';
import { asideWidth, sheetHeights, type SheetSize } from '../inspect/SidePanel.tsx';
import { boxesFor } from './aim.ts';
import { Answer, Controls, type By } from './Controls.tsx';
import { Drawing, type Scene } from './drawing/Drawing.tsx';
import { RunningLight } from './drawing/Light.tsx';
import type { Hit } from './drawing/lines.ts';
import { useTypeface } from './drawing/words.ts';
import { Find } from './Find.tsx';
import { followTarget, targetOf, wayBack, whatStops, type Follow } from './follow.ts';
import { HoverCard } from './HoverCard.tsx';
import s from './map.module.css';
import { usePanZoom } from './move/usePanZoom.ts';
import { bringIn, centred, clearOf, firstView, fitView, NEAR, type Pad, type Size, type View } from './move/view.ts';
import { Note, Nothing } from './Note.tsx';
import { bringUp, Outline, reach, wayOf } from './Outline.tsx';
import { usePrintout } from './paper/usePrintout.tsx';
import type { Box } from './plan/flat.ts';
import { wiringOf } from './plan/wiring.ts';
import { sameSpot, spotAt } from './spot.ts';
import { lightOf } from './tell.ts';
import { useHover } from './useHover.ts';
import { NO_PLAN, usePlan } from './usePlan.ts';
import { startsInOrder, step } from './walk.ts';

export function MapPage() {
  const site = useSite((x) => x.site);
  useTitle(`Map, ${site.name}`);
  return <><h1 className="only-read-aloud">How everything at {site.name} connects</h1>{wiringOf(site).things.size ? <Workspace /> : <Nothing />}</>;
}

const KEPT = 'farend-map-by';
const lastBy = (): By => { try { return localStorage.getItem(KEPT) === 'room' ? 'room' : 'cable'; } catch { return 'cable'; } };
const thing = (id: string): Hit => ({ type: 'thing', id });
/** The panel has nothing to do with where the map is, so it isn't drawn again while that moves. */
const Panel = memo(Inspector);

function Workspace() {
  const store = useSiteStore();
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const selected = useSite((x) => x.selected);
  const lights = useSite((x) => x.lights);
  const { select, setLights } = store.getState();
  const wide = useWide();
  const beside = useBeside();
  const still = useReducedMotion();
  const type = useTypeface();
  useLightsOff(!lights);
  useSelectionInAddress('map');

  const [by, setBy] = useState(lastBy);
  const [size, setSize] = useState<SheetSize>('half');
  const [asking, setAsking] = useState(false);
  const [listed, setListed] = useState(false);
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState<string[] | null>(null);
  /** Where the arrow keys are: among what was found, or in the list behind the drawing. */
  const [aimed, setAimed] = useState<string | null>(null);
  const [reached, setReached] = useState<string | null>(null);
  const [current, setCurrent] = useState<string | null>(null);

  const w = wiringOf(site);
  const drawn = usePlan(site, by, beside ? 'wide' : 'tall');
  const plan = drawn ?? NO_PLAN;
  const asList = listed || !drawn;
  const light = useMemo(() => { const all = new Map([...w.things.values()].map((t) => [t.id, lightOf(site, live, w, t).light])); return (id: string) => all.get(id) ?? 'off'; }, [site, live, w]);
  const scene = useMemo<Scene>(() => ({ site, live, w, plan, light, type }), [site, live, w, plan, light, type]);

  const chosen = useMemo(() => followTarget(site, w, selected), [site, w, selected]);
  const open = selected !== null && selected.type !== 'site';
  const low = beside || !open ? 0 : sheetHeights()[size === 'full' ? 'peek' : size];
  const bar = useRef<HTMLDivElement | null>(null);
  const onBar = useCallback((el: HTMLDivElement | null) => { bar.current = el; return messagesAbove(el); }, []);
  /** What the panel, the sheet and the controls cover. The controls grow when there is an answer over them, so they are measured each time. */
  const pad = (): Pad => { const under = bar.current?.offsetHeight ?? 50; return wide ? { top: 24, right: open ? asideWidth() + 8 : 24, bottom: under + 34, left: 24 } : { top: 18, right: beside && open ? asideWidth() + 6 : 14, bottom: low + under + 22, left: 14 + notch() }; };

  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);
  const note = useRef<HTMLDivElement>(null);
  /** The map seen this way, or a little lower if the note in the corner would cover any of it. */
  const clear = (see: (p: Pad) => View): View => {
    const n = note.current;
    return n ? clearOf({ x: n.offsetLeft, y: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight }, [...plan.things.values(), ...plan.headings.map((h) => ({ ...h, h: 30 }))], pad(), see) : see(pad());
  };
  const start = (room: Size): View => clear((p) => bringIn(firstView(plan, room, p, !wide), boxesFor(plan, w, chosen.hit, chosen), room, p));
  const hover = useHover((at) => { const v = pz.mover()?.view(); return v ? spotAt(scene, v, at.x, at.y, false) : null; }, beside && open ? asideWidth() : 0);
  const pz = usePanZoom(box, {
    map: plan, pad, still, first: start,
    onHover: (at) => { box.current?.toggleAttribute('data-over', hover.onHover(at) !== null); },
    onPress: (at) => {
      const v = pz.mover()?.view();
      const on = v && spotAt(scene, v, at.x, at.y, at.touch);
      const area = on?.type === 'area' && plan.areas.find((a) => a.id === on.id);
      if (area) closer(area); else pick(on && on.type !== 'area' ? on : null);
    },
    onDoublePress: (at) => pz.mover()?.zoom(1.7, at.x, at.y),
  });
  /** `steady`: without changing how close it is, for walking from one thing to the next. */
  const goTo = (boxes: Box[], steady = false): void => { const m = pz.mover(); if (m && pz.size && boxes.length) m.fly(bringIn(m.view(), boxes, pz.size, pad(), steady ? Math.max(NEAR, m.view().k) : NEAR)); };
  const closer = (area: Box): void => { const m = pz.mover(); if (m && pz.size) m.fly(centred(area, Math.max(NEAR + 0.02, fitView(area, pz.size, pad(), 1.05).k), pz.size, pad())); };
  const whole = (): void => { const { size: room } = pz; if (room) pz.mover()?.fly(clear((p) => fitView(plan, room, p, 1.15))); };
  const startAgain = (): void => { const m = pz.mover(); if (m && pz.size && !m.moved()) m.fly(start(pz.size)); };

  const spot = pz.holding || asList ? null : hover.spot;
  const about = useMemo<Hit | null>(() => (spot && spot.type !== 'area' ? spot : aimed ? thing(aimed) : reached ? thing(reached) : null), [spot, aimed, reached]);
  const follow = useMemo<Follow | null>(() => (about ? wayBack(w, about) : found ? { things: found, leads: [] } : chosen.things.length ? chosen : null), [w, about, found, chosen]);
  const asked = about ?? chosen.hit;
  const stops = useMemo(() => (asking && asked ? whatStops(site, w, asked) : null), [asking, asked, site, w]);
  const only = useMemo(() => (follow && !stops && !found ? new Set(follow.leads) : null), [follow, stops, found]);

  // On a phone the sheet stays low while asking what stops, so the answer can be seen on the map.
  const pick = (hit: Hit | null): void => { select(hit && targetOf(w, hit)); if (hit) setSize((x) => (asking ? 'peek' : x === 'peek' ? 'half' : x)); };
  const picks = useRef(pick);
  picks.current = pick;
  /** With the keyboard it goes on into the card, as it does from a list. */
  const choose = useCallback((id: string, byKey: boolean): void => { picks.current(thing(id)); if (byKey) intoCard(); }, []);
  const ask = (on: boolean): void => { setAsking(on); if (on) setSize('peek'); };

  // The map moves for something chosen, but only as far as it takes to see it and its way back past the panel.
  const before = useRef({ selected, low, asking });
  useEffect(() => {
    const was = before.current;
    before.current = { selected, low, asking };
    if (was.selected === selected && low <= was.low && (was.asking || !asking)) return;
    if (chosen.hit?.type === 'thing') setCurrent(chosen.hit.id);
    goTo(boxesFor(plan, w, chosen.hit, chosen, asking && chosen.hit ? whatStops(site, w, chosen.hit) : null));
  }, [selected, low, asking]);
  useEffect(() => { const id = aimed ?? reached; if (id) goTo(boxesFor(plan, w, thing(id), { things: [], leads: [] }), true); }, [aimed, reached]);

  const inList = asList && chosen.hit?.type === 'thing' ? chosen.hit.id : null;
  useEffect(() => { if (inList) bringUp(list.current, inList); }, [inList, low]);

  // A new drawing starts from its own beginning. A small change to this one leaves the map where it is.
  const lastDrawn = useRef({ by, beside });
  useLayoutEffect(() => {
    const m = pz.mover();
    if (!m || !pz.size) return;
    const turned = lastDrawn.current.by !== by || lastDrawn.current.beside !== beside;
    lastDrawn.current = { by, beside };
    if (turned) m.put(start(pz.size), true); else startAgain();
  }, [plan]);

  const first = useMemo(() => startsInOrder(w, plan)[0] ?? '', [w, plan]);
  const here = current && w.things.has(current) ? current : first;
  const onReach = useCallback((id: string | null) => { setReached(id); if (id) setCurrent(id); }, []);
  // Closing the card takes the keyboard back to what it was about.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body) reach(list.current, here);
    wasOpen.current = open;
  }, [open]);
  // The arrow keys walk the map from wherever it was left, without having to find the list first.
  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      const way = wayOf(e.key);
      const at = document.activeElement;
      if (!way || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented || (at && !at.matches('body, main, h1')) || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      reach(list.current, current ? step(w, plan, here, way) : here);
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, [w, plan, here, current]);

  const zoom = (times: number): void => pz.mover()?.zoom(times);
  const closeFind = useCallback(() => setFinding(false), []);
  useKeys({
    l: () => setLights(!lights), 0: whole, '+': () => zoom(1.35), '=': () => zoom(1.35), '-': () => zoom(1 / 1.35), f: () => setFinding(true), s: () => ask(!asking),
    escape: () => { if (finding) closeFind(); else if (selected) select(null); else setAsking(false); },
  });
  const printout = usePrintout(drawn && scene, by, beside);
  const turn = (to: By): void => { setBy(to); hover.forget(); try { localStorage.setItem(KEPT, to); } catch { /* it just starts by cable next time */ } };

  return (
    <div className={s.page} style={{ '--low': `${low}px` } as CSSProperties}>
      <div ref={box} className={s.map} data-holding={pz.holding || undefined}>
        {pz.sight && pz.size && !asList && (
          <Drawing key={`${by}${beside}`} scene={scene} sight={pz.sight} lights={lights} world={pz.world} follow={follow} soft={!about && !found} hit={about} chosen={chosen.hit} ring={reached} stops={stops}
            running={!lights && <RunningLight plan={plan} w={w} light={light} corner={beside ? 6 : 4} size={pz.size} mover={pz.mover} only={only} dead={stops?.leads ?? null} still={still} onMove={pz.onMove} />} />
        )}
        {spot && !sameSpot(spot, chosen.hit) && <HoverCard scene={scene} spot={spot} card={hover.card} />}
      </div>
      <Outline scene={scene} current={here} chosen={chosen.hit?.type === 'thing' ? chosen.hit.id : null} shown={asList} onReach={onReach} onChoose={choose} box={list} />
      {finding && <Find w={w} onFound={setFound} onAim={setAimed} onClose={closeFind} onPick={(id) => { closeFind(); choose(id, true); }} />}
      <Note w={w} away={finding || open} box={note} onClosed={startAgain} />
      <div ref={onBar} className={s.controls}>
        {asking && <Answer>{stops ? stops.words : 'Choose something to see what stops with it.'}</Answer>}
        <Controls by={by} onBy={turn} onZoom={zoom} onWhole={whole} asking={asking} onAsk={ask} onFind={() => setFinding(true)} listed={asList} onList={setListed} onPrint={() => print()} />
      </div>
      {open && <Panel section="map" size={size} onSize={setSize} />}
      {printout}
    </div>
  );
}
