// Puts the 3D rack on a page. The 3D code is only fetched when a page needs it, and a flat drawing takes over where 3D won't run.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Target } from '../../shared/live.ts';
import type { Site, SiteLive } from '../../shared/schema.ts';
import { useReducedMotion, useTheme } from '../app/theme.ts';
import type { Events3D, Hover3D, Jack3D, Pick3D, RackScene, SceneOptions, View3D } from '../three/types.ts';
import { Waiting } from '../ui/index.ts';
import s from './view.module.css';

export type Padding = { top: number; right: number; bottom: number; left: number };

type RackViewProps = {
  site: Site;
  live: SiteLive | null;
  /** Leave out to show every rack. */
  rackIds?: string[];
  selected?: Target | null;
  /** The jack that the cable in somebody's hand starts from. It is marked instead of what is selected. */
  from?: Jack3D | null;
  followed?: string[] | null;
  lights?: boolean;
  mode?: 'look' | 'edit' | 'connect';
  /** The colour of the cable people pull while connecting, or null when they haven't picked one. */
  leadColor?: string | null;
  /** The camera moves whenever this becomes a different object. */
  view?: View3D;
  /** Space kept clear for panels over the picture. */
  padding?: Padding;
  options?: Pick<SceneOptions, 'transparent' | 'passive' | 'quality'>;
  /** Read aloud instead of the picture. */
  label: string;
  onPick?: (p: Pick3D | null) => void;
  onHover?: (h: Hover3D) => void;
  onMove?: (m: Events3D['move']) => void;
  onConnect?: (c: Events3D['connect']) => void;
  /** Hands over the scene for anything not covered here, and null when it goes away. */
  onScene?: (scene: RackScene | null) => void;
  /** Called when this machine turns out not to manage 3D, so the page can offer what the drawing can do. */
  onFlat?: () => void;
  /** Shown instead when this machine can't draw in 3D. */
  flat: ReactNode;
  className?: string;
};

export function targetToPick(t: Target | null | undefined): Pick3D | null {
  if (t?.type === 'port') return { type: 'port', deviceId: t.deviceId, portId: t.portId, side: 'front' };
  if (t?.type === 'device') return { type: 'device', deviceId: t.id };
  if (t?.type === 'cable') return { type: 'cable', cableId: t.id };
  if (t?.type === 'rack') return { type: 'rack', rackId: t.id };
  return null;
}
export function pickToTarget(p: Pick3D | null): Target | null {
  if (p?.type === 'port') return { type: 'port', deviceId: p.deviceId, portId: p.portId };
  if (p?.type === 'device') return { type: 'device', id: p.deviceId };
  if (p?.type === 'cable') return { type: 'cable', id: p.cableId };
  if (p?.type === 'rack') return { type: 'rack', id: p.rackId };
  return null;
}

export function RackView(p: RackViewProps) {
  const { site, live, rackIds, selected = null, from = null, followed = null, lights = true, mode = 'look', leadColor, view, padding, label, flat, className } = p;
  const holder = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<RackScene | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'flat'>('loading');
  const latest = useRef(p);
  latest.current = p;
  const onBreak = useRef<(why: unknown) => void>(() => {});
  const theme = useTheme();
  const still = useReducedMotion();

  useEffect(() => {
    const box = holder.current;
    if (!box) return;
    let gone = false;
    let made: RackScene | null = null;
    // A fresh canvas each time: once a canvas has let go of its graphics context it can't be used again.
    const canvas = document.createElement('canvas');
    canvas.className = s.canvas;
    canvas.setAttribute('aria-hidden', 'true');
    const resized = new ResizeObserver(() => made?.resize());
    const putAway = () => {
      const was = made;
      made = null;
      resized.disconnect();
      if (was) { latest.current.onScene?.(null); setScene(null); }
      try { was?.dispose(); } catch (e) { console.warn('The 3D view did not close cleanly.', e); }
      canvas.remove();
    };
    // Graphics cards and their drivers fail in ways nobody can plan for. Whatever goes wrong, the flat drawing takes over.
    const giveUp = (why?: unknown) => {
      if (gone) return;
      if (why) console.warn('The 3D view isn’t working, so the flat drawing is showing.', why);
      putAway();
      setState('flat');
      latest.current.onFlat?.();
    };
    onBreak.current = giveUp;
    import('../three/scene.ts').then(({ createScene }) => {
      if (gone) return;
      box.append(canvas);
      const now = latest.current;
      const scene = (made = createScene({ canvas, reducedMotion: still, ...now.options }));
      /** A scene that has been put away may still have something to say. Nobody is listening. */
      const hear = <K extends keyof Events3D>(event: K, fn: (x: Events3D[K]) => void) => scene.on(event, (x) => { if (made === scene) fn(x); });
      hear('ready', () => setState('ready'));
      hear('lost', () => giveUp());
      hear('pick', (x) => latest.current.onPick?.(x));
      hear('hover', (x) => { canvas.style.cursor = x ? 'pointer' : ''; latest.current.onHover?.(x); });
      hear('move', (x) => latest.current.onMove?.(x));
      hear('connect', (x) => latest.current.onConnect?.(x));
      if (now.padding) scene.setPadding(now.padding);
      scene.setTheme(theme);
      scene.setLights(now.lights ?? true, true);
      scene.setSite(now.site, now.rackIds);
      scene.setLive(now.live);
      if (now.view) scene.setView(now.view, true);
      resized.observe(box);
      setScene(scene);
      now.onScene?.(scene);
    }).catch(giveUp);
    return () => { putAway(); gone = true; setState('loading'); };
    // Only a change to the motion setting needs a new scene; everything else is passed along below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still]);

  const racks = rackIds?.join(',');
  const tell = useCallback((say: (x: RackScene) => void) => {
    if (!scene) return;
    try { say(scene); } catch (e) { onBreak.current(e); }
  }, [scene]);
  useEffect(() => tell((x) => x.setSite(site, racks?.split(','))), [tell, site, racks]);
  useEffect(() => tell((x) => x.setLive(live)), [tell, live]);
  useEffect(() => tell((x) => x.setTheme(theme)), [tell, theme]);
  useEffect(() => tell((x) => x.setLights(lights)), [tell, lights]);
  useEffect(() => tell((x) => x.setMode(mode, leadColor)), [tell, mode, leadColor]);
  useEffect(() => { if (padding) tell((x) => x.setPadding(padding)); }, [tell, padding?.top, padding?.right, padding?.bottom, padding?.left]);
  useEffect(() => tell((x) => x.follow(followed)), [tell, followed]);
  useEffect(() => tell((x) => x.select(from ? { type: 'port', ...from } : targetToPick(selected))), [tell, selected, from]);
  useEffect(() => { if (view) tell((x) => x.setView(view)); }, [tell, view]);

  return (
    <div ref={holder} className={`${s.view} ${className ?? ''}`} data-state={state} role={state === 'flat' ? undefined : 'img'} aria-label={state === 'flat' ? undefined : label}>
      {state === 'loading' && <div className={s.cover}><Waiting>Drawing the racks</Waiting></div>}
      {state === 'flat' && <div className={s.flat}>{flat}</div>}
    </div>
  );
}
