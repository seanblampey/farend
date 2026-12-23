// Puts the 3D rack on a page. The 3D code is only fetched when a page needs it, and a flat drawing takes over where 3D won't run.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Target } from '../../shared/live.ts';
import type { Site, SiteLive } from '../../shared/schema.ts';
import { useReducedMotion, useTheme } from '../app/theme.ts';
import type { Events3D, Hover3D, Pick3D, RackScene, SceneOptions, View3D } from '../three/types.ts';
import { Waiting } from '../ui/index.ts';
import s from './view.module.css';

export type Padding = { top: number; right: number; bottom: number; left: number };

type RackViewProps = {
  site: Site;
  live: SiteLive | null;
  /** Leave out to show every rack. */
  rackIds?: string[];
  selected?: Target | null;
  followed?: string[] | null;
  lights?: boolean;
  mode?: 'look' | 'edit' | 'connect';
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
  const { site, live, rackIds, selected = null, followed = null, lights = true, mode = 'look', view, padding, label, flat, className } = p;
  const holder = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<RackScene | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'flat'>('loading');
  const latest = useRef(p);
  latest.current = p;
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
    const giveUp = () => { setState('flat'); latest.current.onFlat?.(); };
    import('../three/scene.ts').then(({ createScene }) => {
      if (gone) return;
      box.append(canvas);
      const now = latest.current;
      made = createScene({ canvas, reducedMotion: still, ...now.options });
      const scene = made;
      scene.on('ready', () => setState('ready'));
      scene.on('lost', giveUp);
      scene.on('pick', (x) => latest.current.onPick?.(x));
      scene.on('hover', (x) => { canvas.style.cursor = x ? 'pointer' : ''; latest.current.onHover?.(x); });
      scene.on('move', (x) => latest.current.onMove?.(x));
      scene.on('connect', (x) => latest.current.onConnect?.(x));
      if (now.padding) scene.setPadding(now.padding);
      scene.setTheme(theme);
      scene.setLights(now.lights ?? true, true);
      scene.setSite(now.site, now.rackIds);
      scene.setLive(now.live);
      if (now.view) scene.setView(now.view, true);
      resized.observe(box);
      setScene(scene);
      now.onScene?.(scene);
    }).catch((e) => { console.warn('The 3D view could not start, so the flat drawing is showing.', e); if (!gone) giveUp(); });
    return () => {
      gone = true;
      resized.disconnect();
      latest.current.onScene?.(null);
      made?.dispose();
      canvas.remove();
      setScene(null);
      setState('loading');
    };
    // Only a change to the motion setting needs a new scene; everything else is passed along below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still]);

  const racks = rackIds?.join(',');
  useEffect(() => { scene?.setSite(site, racks?.split(',')); }, [scene, site, racks]);
  useEffect(() => { scene?.setLive(live); }, [scene, live]);
  useEffect(() => { scene?.setTheme(theme); }, [scene, theme]);
  useEffect(() => { scene?.setLights(lights); }, [scene, lights]);
  useEffect(() => { scene?.setMode(mode); }, [scene, mode]);
  useEffect(() => { if (padding) scene?.setPadding(padding); }, [scene, padding?.top, padding?.right, padding?.bottom, padding?.left]);
  useEffect(() => { scene?.follow(followed); }, [scene, followed]);
  useEffect(() => { scene?.select(targetToPick(selected)); }, [scene, selected]);
  useEffect(() => { if (view) scene?.setView(view); }, [scene, view]);

  return (
    <div ref={holder} className={`${s.view} ${className ?? ''}`} data-state={state} role={state === 'flat' ? undefined : 'img'} aria-label={state === 'flat' ? undefined : label}>
      {state === 'loading' && <div className={s.cover}><Waiting>Drawing the racks</Waiting></div>}
      {state === 'flat' && <div className={s.flat}>{flat}</div>}
    </div>
  );
}
