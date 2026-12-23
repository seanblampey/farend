// Dragging, pinching, the wheel, and flying to places. Works on the screen every frame, so none of it goes through React.
import { CLOSEST, furthest, keepIn, partWay, zoomAt, type MapSize, type Pad, type Size, type View } from './view.ts';

export type Press = { x: number; y: number; touch: boolean };
export type MoverHooks = {
  /** Something moved: put the map there. */
  onView: (v: View) => void;
  onHover: (at: Press | null) => void;
  onPress: (at: Press) => void;
  /** A second press in the same place, straight after the first. */
  onDoublePress: (at: Press) => void;
  /** True while someone is dragging. */
  onHold: (holding: boolean) => void;
  map: () => MapSize;
  room: () => Size;
  pad: () => Pad;
  /** The person has asked for less movement. */
  still: () => boolean;
};
export type Mover = {
  view: () => View;
  /** Has anyone moved the map themselves yet? */
  moved: () => boolean;
  /** Goes there at once. `afresh` forgets that anyone moved it. */
  put: (v: View, afresh?: boolean) => void;
  fly: (to: View) => void;
  /** Zooms about the middle, or about a point on screen. */
  zoom: (times: number, x?: number, y?: number) => void;
  stop: () => void;
  end: () => void;
};

type Finger = { x: number; y: number };
const NOTCH = 0.0016;
const PINCH = 0.01;

export function createMover(el: HTMLElement, first: View, hooks: MoverHooks): Mover {
  let view = first;
  let aim: View | null = null;
  let frame = 0;
  let touched = false;
  const fingers = new Map<number, Finger>();
  let press: { x: number; y: number; at: number; slip: number } | null = null;
  let holding = false;
  let speed = { x: 0, y: 0, at: 0 };
  let last: { x: number; y: number; at: number } | null = null;

  const limit = (k: number): number => Math.max(furthest(hooks.map(), hooks.room(), hooks.pad()), Math.min(CLOSEST, k));
  const inside = (v: View): View => keepIn(v, hooks.map(), hooks.room(), hooks.pad());
  const show = (v: View): void => { view = v; hooks.onView(v); };
  const stop = (): void => { cancelAnimationFrame(frame); frame = 0; aim = null; };
  const here = (e: { clientX: number; clientY: number }): Finger => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  /** Follows the wheel smoothly: each notch moves the aim, and the map catches up with it. */
  const chase = (): void => {
    let before = performance.now();
    const tick = (now: number): void => {
      if (!aim) { frame = 0; return; }
      const t = 1 - Math.exp(-Math.min(64, now - before) / 42);
      before = now;
      const near = Math.abs(Math.log(aim.k / view.k)) < 0.002 && Math.hypot(aim.x - view.x, aim.y - view.y) < 0.4;
      if (near) { show(aim); aim = null; frame = 0; return; }
      show(partWay(view, aim, t));
      frame = requestAnimationFrame(tick);
    };
    if (!frame) frame = requestAnimationFrame(tick);
  };
  const head = (to: View): void => { if (hooks.still()) { stop(); show(to); return; } if (!aim) stop(); aim = to; chase(); };

  const fly = (to: View): void => {
    stop();
    const goal = inside(to);
    if (hooks.still()) { show(goal); return; }
    const from = view;
    const room = hooks.room();
    const far = Math.hypot(goal.x - from.x, goal.y - from.y) / Math.max(room.w, room.h) + Math.abs(Math.log(goal.k / from.k));
    if (far < 0.0005) return;
    const lasts = Math.min(420, 180 + 160 * far);
    const start = performance.now();
    const tick = (now: number): void => {
      const t = Math.max(0, Math.min(1, (now - start) / lasts));
      const eased = 1 - (1 - t) ** 3;
      show(t < 1 ? partWay(from, goal, eased) : goal);
      frame = t < 1 ? requestAnimationFrame(tick) : 0;
    };
    frame = requestAnimationFrame(tick);
  };

  /** Lets go of the map with a little of its speed left. */
  const coast = (): void => {
    if (hooks.still() || performance.now() - speed.at > 60 || Math.hypot(speed.x, speed.y) < 0.25) return;
    let before = performance.now();
    const tick = (now: number): void => {
      const dt = Math.min(48, now - before);
      before = now;
      const next = inside({ ...view, x: view.x + speed.x * dt, y: view.y + speed.y * dt });
      const slow = Math.exp(-dt / 160);
      speed = { x: speed.x * slow, y: speed.y * slow, at: now };
      show(next);
      frame = Math.hypot(speed.x, speed.y) > 0.02 ? requestAnimationFrame(tick) : 0;
    };
    frame = requestAnimationFrame(tick);
  };

  const hold = (on: boolean): void => { if (holding !== on) { holding = on; hooks.onHold(on); } };

  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    if (e.button === 1) e.preventDefault(); // the browser's own scrolling
    stop();
    const p = here(e);
    fingers.set(e.pointerId, p);
    speed = { x: 0, y: 0, at: 0 };
    press = fingers.size === 1 && e.button !== 1 ? { ...p, at: performance.now(), slip: e.pointerType === 'mouse' ? 4 : 9 } : null;
    if (fingers.size > 1 || e.button === 1) { hold(true); hooks.onHover(null); }
    el.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent): void => {
    const p = here(e);
    const was = fingers.get(e.pointerId);
    if (!was) { if (e.pointerType !== 'touch') hooks.onHover({ ...p, touch: false }); return; }
    if (press && Math.hypot(p.x - press.x, p.y - press.y) < press.slip) return;
    if (press) { press = null; hold(true); hooks.onHover(null); }
    touched = true;
    if (fingers.size >= 2) {
      const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1] as Finger;
      const [before, after] = [Math.hypot(was.x - other.x, was.y - other.y), Math.hypot(p.x - other.x, p.y - other.y)];
      const [from, to] = [{ x: (was.x + other.x) / 2, y: (was.y + other.y) / 2 }, { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 }];
      const zoomed = zoomAt(view, limit(view.k * (after / Math.max(20, before))), from.x, from.y);
      show(inside({ ...zoomed, x: zoomed.x + to.x - from.x, y: zoomed.y + to.y - from.y }));
    } else {
      const now = performance.now();
      const dt = Math.max(1, now - (speed.at || now - 16));
      const mix = Math.min(1, dt / 50);
      speed = { x: speed.x * (1 - mix) + ((p.x - was.x) / dt) * mix, y: speed.y * (1 - mix) + ((p.y - was.y) / dt) * mix, at: now };
      show(inside({ ...view, x: view.x + p.x - was.x, y: view.y + p.y - was.y }));
    }
    fingers.set(e.pointerId, p);
  };
  const up = (e: PointerEvent): void => {
    if (!fingers.delete(e.pointerId)) return;
    const p = here(e);
    if (press && e.type === 'pointerup') {
      const now = performance.now();
      const at = { ...p, touch: e.pointerType === 'touch' };
      if (last && now - last.at < 340 && Math.hypot(p.x - last.x, p.y - last.y) < 26) { last = null; hooks.onDoublePress(at); }
      else { last = { ...p, at: now }; hooks.onPress(at); }
    } else if (holding && !fingers.size && e.pointerType === 'touch') coast();
    press = null;
    if (!fingers.size) hold(false);
  };
  const leave = (): void => { if (!fingers.size) hooks.onHover(null); };
  /** Without this a phone takes a quick drag for a scroll of its own, and the next tap on a button only stops that scroll. */
  const noScroll = (e: TouchEvent): void => e.preventDefault();

  const wheel = (e: WheelEvent): void => {
    e.preventDefault();
    touched = true;
    const line = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? hooks.room().h : 1;
    const [dx, dy] = [e.deltaX * line, e.deltaY * line];
    const from = aim ?? view;
    const p = here(e);
    // Sideways on a touchpad, or with Shift held, moves along. Everything else zooms to the pointer.
    if (!e.ctrlKey && Math.abs(dx) > Math.abs(dy)) { head(inside({ ...from, x: from.x - dx })); return; }
    const by = Math.exp(-Math.max(-240, Math.min(240, dy)) * (e.ctrlKey ? PINCH : NOTCH));
    head(inside(zoomAt(from, limit(from.k * by), p.x, p.y)));
  };

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', leave);
  el.addEventListener('wheel', wheel, { passive: false });
  el.addEventListener('touchmove', noScroll, { passive: false });
  return {
    view: () => view,
    moved: () => touched,
    put: (v, afresh) => { stop(); if (afresh) touched = false; show(v); },
    fly,
    zoom: (times, x, y) => {
      touched = true;
      const [room, pad] = [hooks.room(), hooks.pad()];
      const from = aim ?? view;
      const at = { x: x ?? pad.left + (room.w - pad.left - pad.right) / 2, y: y ?? pad.top + (room.h - pad.top - pad.bottom) / 2 };
      head(inside(zoomAt(from, limit(from.k * times), at.x, at.y)));
    },
    stop,
    end: () => {
      stop();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('touchmove', noScroll);
    },
  };
}
