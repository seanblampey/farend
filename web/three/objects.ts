// A number for every rack, device, cable and jack in the picture, and a small table on the graphics card that says how each
// one looks right now. Greying, hovering, hiding and dragging only change the table, so the meshes are never rebuilt.
import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three';

const ACROSS = 256;
/** Numbers kept per object: three sets of four. */
const EACH = 12;

/** What the shader reads. Keep in step with STATE in shaders.ts. */
const AT = {
  quiet: 0, // 1 is greyed out
  night: 1, // brightness while the lights are off
  hidden: 2,
  mark: 3, // 1 hovered, 2 selected
  x: 4, y: 5, z: 6, // moved from its place while being dragged
  lamp: 7, // 1 on the followed run
  start: 8, length: 9, // where this cable sits along the followed run, in millimetres
  way: 10, // 1 or -1: which way the run (or the traffic) goes along the cable, 0 for neither
  from: 11, // how far along the way from the internet this cable starts, in millimetres
  front: 8, covered: 10, // for gear with more gear right on top: where its front is, and which way that faces (1, -1 or 0)
} as const;
export type Look = keyof typeof AT;

/** Changes that ease in rather than jump. */
const EASED: Look[] = ['quiet', 'night', 'lamp'];

export class Objects {
  private ids = new Map<string, number>();
  private now = new Float32Array(ACROSS * EACH);
  private goal = new Float32Array(ACROSS * EACH);
  private moving = new Set<number>();
  texture = this.fresh();

  /** The number for a thing, making one the first time it is asked for. 0 is the room itself. */
  id(name: string): number {
    let n = this.ids.get(name);
    if (n === undefined) {
      n = this.ids.size + 1;
      this.ids.set(name, n);
      if ((n + 1) * EACH > this.now.length) this.enlarge();
      this.now[n * EACH + AT.night] = this.goal[n * EACH + AT.night] = 1;
      this.texture.needsUpdate = true;
    }
    return n;
  }
  find(name: string): number | undefined { return this.ids.get(name); }

  get(n: number, what: Look): number { return this.now[n * EACH + AT[what]]; }

  /** Sets one thing about one object. Greying and brightening ease in unless `instant`. */
  set(n: number, what: Look, to: number, instant = false): void {
    const i = n * EACH + AT[what];
    // Rounded the way the table stores it, so setting the same thing twice is seen to change nothing.
    const value = Math.fround(to);
    if (this.goal[i] === value && this.now[i] === value) return;
    this.goal[i] = value;
    if (!instant && EASED.includes(what)) { this.moving.add(i); return; }
    this.now[i] = value;
    this.moving.delete(i);
    this.texture.needsUpdate = true;
  }

  /** Moves everything a little closer to where it is going. Returns false once nothing is changing. */
  step(seconds: number): boolean {
    if (!this.moving.size) return false;
    const k = 1 - Math.exp(-seconds * 11);
    for (const i of this.moving) {
      const left = this.goal[i] - this.now[i];
      if (Math.abs(left) < 0.004) { this.now[i] = this.goal[i]; this.moving.delete(i); } else this.now[i] += left * k;
    }
    this.texture.needsUpdate = true;
    return true;
  }

  private fresh(): DataTexture {
    const t = new DataTexture(this.now, (ACROSS * EACH) / 4, this.now.length / (ACROSS * EACH), RGBAFormat, FloatType);
    t.minFilter = t.magFilter = NearestFilter;
    t.needsUpdate = true;
    return t;
  }
  private enlarge(): void {
    const [now, goal] = [this.now, this.goal];
    this.now = new Float32Array(now.length * 2);
    this.goal = new Float32Array(now.length * 2);
    this.now.set(now); this.goal.set(goal);
    this.texture.dispose();
    this.texture = this.fresh();
  }

  dispose(): void { this.texture.dispose(); }
}
