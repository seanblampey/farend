// Moves the camera: smooth steering by hand, and eased trips from one view to another that a hand can interrupt.
import { axes, between, ease, focal, holdBack, moveTime, zoomTowards, type Limits, type Pad, type Pose, type Size } from './frame.ts';
import { add, clamp, distance, mix, mix3, mul, type V3 } from './vec.ts';

/** How quickly the picture catches up with the hand, per second. Zooming is a little softer than turning. */
const CATCH_UP = 17;
/** How quickly a flick dies away, per second. */
const DRAG = 5.5;
const TURN = { across: 0.0062, up: 0.0052 };

const mixPad = (a: Pad, b: Pad, t: number): Pad => ({ top: mix(a.top, b.top, t), right: mix(a.right, b.right, t), bottom: mix(a.bottom, b.bottom, t), left: mix(a.left, b.left, t) });
export const samePad = (a: Pad, b: Pad): boolean => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;
const samePose = (a: Pose, b: Pose): boolean => {
  const near = a.distance * 2e-4;
  return Math.abs(a.yaw - b.yaw) < 1e-4 && Math.abs(a.pitch - b.pitch) < 1e-4 && Math.abs(a.fov - b.fov) < 1e-5 && Math.abs(a.distance - b.distance) < near && distance(a.target, b.target) < near;
};

export class Rig {
  /** Where the camera is right now, and how much of the picture the panels cover. */
  pose: Pose;
  pad: Pad = { top: 0, right: 0, bottom: 0, left: 0 };
  /** True once somebody has steered away from the last view that was asked for. */
  steered = false;
  limits: Limits;
  private goal: Pose;
  private trip: { from: Pose; to: Pose; pad: [Pad, Pad]; start: number; ms: number } | null = null;
  private spin = { yaw: 0, pitch: 0 };
  private still: boolean;

  constructor(pose: Pose, limits: Limits, reducedMotion: boolean) { this.pose = this.goal = pose; this.limits = limits; this.still = reducedMotion; }

  get travelling(): boolean { return this.trip !== null; }
  /** Where it will end up. */
  get bound(): Pose { return this.trip?.to ?? this.goal; }

  jump(to: Pose, pad = this.pad): void { this.trip = null; this.spin = { yaw: 0, pitch: 0 }; this.pose = this.goal = to; this.pad = pad; this.steered = false; }

  /** Sets off for another view. */
  go(to: Pose, pad: Pad, now: number): void {
    if (this.still) { this.jump(to, pad); return; }
    this.steered = false;
    this.spin = { yaw: 0, pitch: 0 };
    if (samePose(this.pose, to) && samePad(this.pad, pad)) { this.trip = null; this.pose = this.goal = to; return; }
    const from = this.pose;
    this.trip = { from, to, pad: [this.pad, pad], start: now, ms: moveTime(from, to) };
    // It ends where it was going, however many times round it has been turned.
    this.goal = between(from, to, 1);
  }
  /** Follows a page that is scrolling: heads for this pose straight away and gets there within a few frames. */
  track(to: Pose, pad: Pad): void {
    this.trip = null; this.steered = false;
    this.goal = to;
    this.pad = pad;
    if (this.still) this.pose = to;
  }

  /** A hand is on the picture: whatever was going on stops here. */
  private take(): void {
    if (this.trip) { this.pad = this.trip.pad[1]; this.trip = null; this.goal = this.pose; }
    this.steered = true;
  }
  private aim(p: Pose): void { this.goal = holdBack(p, this.limits); if (this.still) this.pose = this.goal; }

  /** Turns the racks by this many pixels of dragging. */
  turn(dx: number, dy: number): void {
    this.take();
    this.spin = { yaw: 0, pitch: 0 };
    this.aim({ ...this.goal, yaw: this.goal.yaw - dx * TURN.across, pitch: this.goal.pitch + dy * TURN.up });
  }
  /** Lets go with some speed left, in pixels a second. */
  flick(vx: number, vy: number): void {
    if (this.still || Math.hypot(vx, vy) < 60) return;
    this.spin = { yaw: clamp(-vx * TURN.across, -4, 4), pitch: clamp(vy * TURN.up, -2, 2) };
  }
  /** Moves the picture so that whatever was under the finger stays under it. */
  slide(dx: number, dy: number, size: Size): void {
    this.take();
    const { right, up } = axes(this.goal.yaw, this.goal.pitch);
    const k = this.goal.distance / focal(this.goal.fov, size);
    this.aim({ ...this.goal, target: add(this.goal.target, add(mul(right, -dx * k), mul(up, dy * k))) });
  }
  /** `at` is the spot being pointed at, which stays where it is on the screen. Below 1 moves closer. */
  zoom(factor: number, at: V3 | null): void {
    this.take();
    const { near, far, home } = this.limits;
    const lens = Math.tan(home.fov / 2) / Math.tan(this.goal.fov / 2);
    const k = clamp(this.goal.distance * factor, near * lens, far * lens) / this.goal.distance;
    const p = zoomTowards(this.goal, at, k);
    // Coming back out ends up looking at the racks again, wherever it started from.
    const back = k > 1 ? (1 - 1 / k) * clamp(p.distance / (home.distance * lens) - 0.4, 0, 1) : 0;
    this.aim({ ...p, target: mix3(p.target, home.target, back) });
  }
  stop(): void { this.take(); this.spin = { yaw: 0, pitch: 0 }; this.goal = this.pose; }

  /** Moves on to this moment. Returns true while there is still somewhere to go. */
  step(now: number, seconds: number): boolean {
    const { trip } = this;
    if (trip) {
      const t = clamp((now - trip.start) / trip.ms, 0, 1);
      const e = ease(t);
      this.pose = between(trip.from, trip.to, e);
      this.pad = mixPad(trip.pad[0], trip.pad[1], e);
      if (t >= 1) { this.trip = null; this.goal = this.pose; return false; }
      return true;
    }
    const { spin } = this;
    if (spin.yaw || spin.pitch) {
      this.aim({ ...this.goal, yaw: this.goal.yaw + spin.yaw * seconds, pitch: this.goal.pitch + spin.pitch * seconds });
      const k = Math.exp(-DRAG * seconds);
      this.spin = Math.hypot(spin.yaw, spin.pitch) * k < 0.012 ? { yaw: 0, pitch: 0 } : { yaw: spin.yaw * k, pitch: spin.pitch * k };
    }
    if (this.pose === this.goal) return false;
    if (samePose(this.pose, this.goal)) { this.pose = this.goal; return this.spin.yaw !== 0 || this.spin.pitch !== 0; }
    // Everything closes the same share of its gap, so a spot being zoomed towards never slips.
    const k = 1 - Math.exp(-CATCH_UP * seconds);
    const [a, b] = [this.pose, this.goal];
    this.pose = { target: mix3(a.target, b.target, k), yaw: mix(a.yaw, b.yaw, k), pitch: mix(a.pitch, b.pitch, k), distance: mix(a.distance, b.distance, k), fov: mix(a.fov, b.fov, k) };
    return true;
  }
}
