// Turns what a mouse, a pen or fingers do into plain requests: turn, slide, zoom, point at, click, or drag something.
// It knows nothing about racks. A press only becomes a drag once it has clearly moved, so a drag is never also a click.

export type Spot = { /** Pixels from the canvas's top-left corner. */ x: number; y: number; touch: boolean };
export type Hands = {
  /** Someone started dragging from here. Return true to take the drag over, or false to turn the camera instead. */
  grab(from: Spot): boolean;
  drag(at: Spot): void;
  /** null when the drag was called off. */
  drop(at: Spot | null): void;
  turn(dx: number, dy: number): void;
  slide(dx: number, dy: number): void;
  zoom(factor: number, at: Spot): void;
  /** Let go while still turning, at this many pixels a second. */
  flick(vx: number, vy: number): void;
  hover(at: Spot | null): void;
  click(at: Spot): void;
};

/** How far a press has to move to count as a drag, in pixels. */
const SLACK = { mouse: 4, touch: 9 };
/** The second press of a double press comes this soon, in milliseconds, and lands this close to the first, in pixels. */
const DOUBLE = { within: 400, mouse: 6, touch: 24 };
type Doing = 'nothing' | 'pressing' | 'turning' | 'sliding' | 'dragging' | 'pinching';

export function listen(canvas: HTMLElement, hands: Hands): { cancel(): void; stop(): void } {
  const fingers = new Map<number, Spot>();
  let doing: Doing = 'nothing';
  let start: Spot = { x: 0, y: 0, touch: false };
  let last: Spot = start;
  let slides = false;
  let pinch = { x: 0, y: 0, apart: 1 };
  /** Where the pointer has been in the last tenth of a second, for working out how fast it was going. */
  let trail: { x: number; y: number; t: number }[] = [];
  /** The last press that wasn't a drag. */
  let pressed: { x: number; y: number; t: number } | null = null;
  /** A double press means one press. The first may have sent the camera off, so something else is under the pointer by the second. */
  const isSecond = (at: Spot, t: number): boolean => {
    const was = pressed;
    pressed = { x: at.x, y: at.y, t };
    return was !== null && t - was.t < DOUBLE.within && Math.hypot(at.x - was.x, at.y - was.y) <= (at.touch ? DOUBLE.touch : DOUBLE.mouse);
  };

  const spot = (e: MouseEvent, touch: boolean): Spot => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, touch }; };
  const spread = (): { x: number; y: number; apart: number } => {
    const [a, b] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  const end = (at: Spot | null): void => {
    const was = doing;
    doing = 'nothing';
    if (was === 'dragging') hands.drop(at);
  };

  const down = (e: PointerEvent): void => {
    const at = spot(e, e.pointerType === 'touch');
    fingers.set(e.pointerId, at);
    canvas.setPointerCapture(e.pointerId);
    if (fingers.size === 1) {
      doing = 'pressing'; start = last = at; slides = e.button !== 0 || e.shiftKey;
      trail = [];
      if (!at.touch) e.preventDefault(); // no text selection while dragging
    } else if (fingers.size === 2 && doing !== 'dragging') { doing = 'pinching'; pinch = spread(); hands.hover(null); }
  };
  const move = (e: PointerEvent): void => {
    const at = spot(e, e.pointerType === 'touch');
    if (!fingers.has(e.pointerId)) { if (!at.touch && !fingers.size) hands.hover(at); return; }
    fingers.set(e.pointerId, at);
    if (doing === 'pinching' && fingers.size >= 2) {
      const now = spread();
      hands.zoom(pinch.apart / now.apart, { x: now.x, y: now.y, touch: true });
      hands.slide(now.x - pinch.x, now.y - pinch.y);
      pinch = now;
      return;
    }
    if (doing === 'pressing') {
      if (Math.hypot(at.x - start.x, at.y - start.y) < (at.touch ? SLACK.touch : SLACK.mouse)) return;
      hands.hover(null);
      doing = slides ? 'sliding' : hands.grab(start) ? 'dragging' : 'turning';
      // Starting from here rather than from the press stops the picture jumping by the slack.
      last = at;
    }
    if (doing === 'dragging') hands.drag(at);
    else if (doing === 'sliding') hands.slide(at.x - last.x, at.y - last.y);
    else if (doing === 'turning') {
      hands.turn(at.x - last.x, at.y - last.y);
      trail = [...trail.filter((p) => e.timeStamp - p.t < 100), { x: at.x, y: at.y, t: e.timeStamp }];
    }
    last = at;
  };
  const up = (e: PointerEvent): void => {
    if (!fingers.delete(e.pointerId)) return;
    const at = spot(e, e.pointerType === 'touch');
    if (doing === 'pinching') {
      // Lifting one finger of two carries on as a turn, from where the other finger is.
      if (fingers.size === 1) { doing = 'turning'; [start] = fingers.values(); last = start; trail = []; } else end(null);
      return;
    }
    if (fingers.size) return;
    if (doing === 'pressing' && !slides && !isSecond(at, e.timeStamp)) hands.click(at);
    if (doing === 'turning' && trail.length > 1) {
      const [a, b] = [trail[0], trail[trail.length - 1]];
      const s = Math.max(0.016, (b.t - a.t) / 1000);
      if (e.timeStamp - b.t < 60) hands.flick((b.x - a.x) / s, (b.y - a.y) / s);
    }
    end(at);
    if (!at.touch) hands.hover(at);
  };
  const cancel = (e?: PointerEvent): void => { if (e) fingers.delete(e.pointerId); else fingers.clear(); if (!fingers.size) end(null); };
  const leave = (): void => { if (!fingers.size) hands.hover(null); };
  const wheel = (e: WheelEvent): void => {
    e.preventDefault();
    const lines = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
    // Pinching on a trackpad arrives as a wheel with ctrl held, in much smaller steps.
    const by = Math.max(-240, Math.min(240, e.deltaY * lines)) * (e.ctrlKey ? 0.011 : 0.0016);
    if (by) hands.zoom(Math.exp(by), spot(e, false));
  };
  const menu = (e: Event): void => e.preventDefault();

  const touchAction = canvas.style.touchAction;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('contextmenu', menu);
  return {
    cancel: () => cancel(),
    stop: () => {
      canvas.style.touchAction = touchAction;
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('contextmenu', menu);
    },
  };
}
