// Timing: numbers that ease from one value to another, and how much detail to draw while things are moving.
import { clamp } from './vec.ts';

/** A number on its way somewhere, at an even pace. */
export class Ramp {
  value: number;
  private from: number;
  private to: number;
  private start = 0;
  private ms = 0;
  constructor(value: number) { this.value = this.from = this.to = value; }
  get target(): number { return this.to; }
  jump(value: number): void { this.value = this.from = this.to = value; }
  /** Heads for a value. `ms` is the time for the whole way from 0 to 1, so turning back half way takes half as long. */
  go(to: number, ms: number, now: number): void {
    if (to === this.to) return;
    this.from = this.value; this.to = to; this.start = now;
    this.ms = Math.max(1, ms * Math.min(1, Math.abs(to - this.from)));
  }
  /** Returns true if the value changed. */
  step(now: number): boolean {
    if (this.value === this.to) return false;
    const t = clamp((now - this.start) / this.ms, 0, 1);
    this.value = t >= 1 ? this.to : this.from + (this.to - this.from) * t;
    return true;
  }
}

const LEAST = 0.45;
/** Frames to let pass at the start. Every machine is slow while it is still getting its shaders ready. */
const WARMING = 12;
/**
 * Picks how large to draw while the picture is moving. When frames come too slowly it draws fewer pixels, and once things
 * have run smoothly for a while it tries more again. A size that has already proved too slow is not tried twice.
 */
export class Pace {
  part = 1;
  private seen = 0;
  private slow = 0;
  private good = 0;
  private tooMuch = Infinity;
  /** `ms` is the time since the frame before, while moving. */
  note(ms: number): void {
    // A pause that long is a tab waking up or some other hiccup, not the size of the picture.
    if (ms > 250 || ++this.seen <= WARMING) return;
    if (ms > 21) { this.slow++; this.good = 0; } else { this.good++; this.slow = Math.max(0, this.slow - 0.2); }
    if (this.slow >= 6 && this.part > LEAST) {
      this.tooMuch = this.part;
      this.part = Math.max(LEAST, this.part * (ms > 40 ? 0.6 : 0.8));
      this.slow = 0;
    } else if (this.good >= 90 && this.part < 1) {
      this.good = 0;
      const more = Math.min(1, this.part * 1.25);
      if (more < this.tooMuch - 0.01) this.part = more;
    }
  }
  /** The window or the site changed, so everything is worth trying again. */
  reset(): void { this.part = 1; this.seen = this.slow = this.good = 0; this.tooMuch = Infinity; }
}

/** Dots to a millimetre at which shapes are drawn in full. Any further away, what the light versions leave out is finer than a dot. */
const FULL = 1.4;
/** Whether to draw shapes in full, going by how large the nearest gear is. Going back takes a bit more, so it never flickers. */
export const inFull = (dots: number, was: boolean): boolean => dots > (was ? FULL * 0.85 : FULL);

/** Dots to a millimetre at which the words on a cable's flag are large enough to read. */
const LEGIBLE = 2;
/** Whether the flags on cables are worth unfolding. A screen with `sharp` dots to a pixel can show smaller letters, but not that much smaller. */
export const legible = (dots: number, sharp: number, was: boolean): boolean => dots > LEGIBLE * Math.sqrt(sharp) * (was ? 0.9 : 1);

/** Dots drawn for each CSS pixel. A sharp screen gets a sharp picture, but a huge one is held to what graphics memory has room for. */
export function density(w: number, h: number, ratio: number, high: boolean): number {
  return Math.min(ratio || 1, 2, Math.max(1, Math.sqrt((high ? 6e6 : 2.5e6) / (w * h))));
}
