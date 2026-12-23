// Puts a mover on the map and keeps the page told of what it needs to know.
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createMover, type Mover, type Press } from './mover.ts';
import { sightOf, type Sight } from './sight.ts';
import { holds, inSight, type MapSize, type Pad, type Size, type View } from './view.ts';

export type PanZoomHooks = {
  map: MapSize;
  pad: () => Pad;
  still: boolean;
  /** Where to start, once the size of the screen is known. */
  first: (room: Size) => View;
  onHover: (at: Press | null) => void;
  onPress: (at: Press) => void;
  onDoublePress: (at: Press) => void;
};
export type PanZoom = {
  mover: () => Mover | null;
  /** null until the page has been measured. */
  sight: Sight | null;
  size: Size | null;
  holding: boolean;
  /** Goes on every group that moves with the map. */
  world: (el: SVGGElement | null) => (() => void) | undefined;
  onMove: (fn: () => void) => () => void;
};

/** The least time between two drawings while the map is on its way somewhere, in thousandths of a second. In between, the last one is scaled. */
const REST = 90;

export function usePanZoom(box: RefObject<HTMLDivElement | null>, hooks: PanZoomHooks): PanZoom {
  const latest = useRef(hooks);
  latest.current = hooks;
  const mover = useRef<Mover | null>(null);
  const groups = useRef(new Set<SVGGElement>());
  const watchers = useRef(new Set<() => void>());
  const scale = useRef(0);
  const [size, setSize] = useState<Size | null>(null);
  const [sight, setSight] = useState<Sight | null>(null);
  const [holding, setHolding] = useState(false);
  const sizeNow = useRef<Size | null>(null);
  const drawn = useRef(0);
  useLayoutEffect(() => { drawn.current = performance.now(); }, [sight]);

  const place = (el: SVGGElement, v: View): void => el.setAttribute('transform', `matrix(${v.k} 0 0 ${v.k} ${v.x} ${v.y})`);
  const world = useCallback((el: SVGGElement | null) => {
    if (!el) return;
    groups.current.add(el);
    if (mover.current) place(el, mover.current.view());
    return () => { groups.current.delete(el); };
  }, []);
  const onMove = useCallback((fn: () => void) => { watchers.current.add(fn); return () => { watchers.current.delete(fn); }; }, []);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measured = (): Size => ({ w: el.clientWidth, h: el.clientHeight });
    let now: Sight | null = null;
    let later = 0;
    const look = (v: View): void => {
      const room = sizeNow.current as Size;
      const next = sightOf(v, room, now);
      if (next === now) return;
      const wait = REST - (performance.now() - drawn.current);
      // Not before the last one has been on screen for a moment, unless there is bare wall where the map should be.
      if (now && wait > 0 && holds(now.seen, inSight(v, room))) { later ||= window.setTimeout(() => { later = 0; look(m.view()); }, wait); return; }
      clearTimeout(later);
      later = 0;
      setSight(now = next);
    };
    const show = (v: View): void => {
      for (const g of groups.current) place(g, v);
      // Words that keep their size on screen are scaled the other way.
      if (scale.current !== v.k) { scale.current = v.k; el.style.setProperty('--u', String(1 / v.k)); }
      for (const fn of watchers.current) fn();
      look(v);
    };
    const start = measured();
    sizeNow.current = start;
    setSize(start);
    const m = createMover(el, latest.current.first(start), {
      onView: show, onHold: setHolding,
      onHover: (at) => latest.current.onHover(at), onPress: (at) => latest.current.onPress(at), onDoublePress: (at) => latest.current.onDoublePress(at),
      map: () => latest.current.map, room: () => sizeNow.current as Size, pad: () => latest.current.pad(), still: () => latest.current.still,
    });
    mover.current = m;
    show(m.view());
    const seen = new ResizeObserver(() => {
      const was = sizeNow.current as Size;
      const now = measured();
      if (now.w === was.w && now.h === was.h) return;
      sizeNow.current = now;
      setSize(now);
      // Until someone moves the map it fits itself to the window. After that, the middle stays in the middle.
      const v = m.view();
      m.put(m.moved() ? { k: v.k, x: v.x + (now.w - was.w) / 2, y: v.y + (now.h - was.h) / 2 } : latest.current.first(now));
    });
    seen.observe(el);
    return () => { seen.disconnect(); clearTimeout(later); m.end(); mover.current = null; };
  }, [box]);

  const get = useCallback(() => mover.current, []);
  return { mover: get, sight, size, holding, world, onMove };
}
