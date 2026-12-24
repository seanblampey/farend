// Turns the beams of daylight into soft shadows: one small depth picture per beam, all on a single sheet that every
// surface reads. They are redrawn when something moves, and a few at a time from slightly different places while a still
// picture settles, so looking around costs nothing extra.
import {
  DepthTexture, LessEqualCompare, LinearFilter, Matrix3, Matrix4, OrthographicCamera, RedFormat, UnsignedByteType, UnsignedShortType,
  Vector3, WebGLRenderTarget, type Scene, type WebGLRenderer,
} from 'three';
import { WINDOW, beamsFor, fitBeam, packTiles, type Beam, type Tile } from './beams.ts';
import type { RoomLook } from './palette.ts';
import type { Shared } from './shared.ts';
import { cross, unit, type Box } from './vec.ts';

const HALF = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
type Strength = Pick<RoomLook, 'window' | 'dome'>;
const WHITE: Strength = { window: [1, 1, 1], dome: [1, 1, 1] };

export class Lighting {
  private beams: Beam[];
  private tiles: Tile[];
  private sheet: WebGLRenderTarget;
  private eyes: OrthographicCamera[];
  private stale: number[] = [];
  private next = 0;
  /** How often each beam has been moved about in its patch. */
  private turns: number[];
  private scene: Box = { min: [-1, 0, 0], max: [1, 1, 1] };
  private strength: Strength = WHITE;
  private shared: Shared;
  private count: { window: number; dome: number };

  constructor(shared: Shared, count: { window: number; dome: number }, tileSize: number) {
    this.shared = shared;
    this.count = count;
    this.beams = beamsFor(WHITE, count);
    this.turns = this.beams.map(() => 0);
    const { tiles, width, height } = packTiles(this.beams, tileSize);
    this.tiles = tiles;
    this.sheet = new WebGLRenderTarget(width, height, { format: RedFormat, type: UnsignedByteType, depthBuffer: true, generateMipmaps: false });
    const depth = new DepthTexture(width, height, UnsignedShortType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.sheet.depthTexture = depth;
    this.eyes = this.beams.map(() => new OrthographicCamera());
    shared.uShadows.value = depth;
    shared.uBeamWay.value = this.beams.map((b) => new Vector3(...b.way));
    shared.uBeam.value = this.beams.map(() => new Vector3());
    shared.uBeamMap.value = this.beams.map(() => new Matrix4());
    const side = unit(cross([0, 1, 0], WINDOW));
    const up = cross(WINDOW, side);
    shared.uWindow.value = new Matrix3().set(side[0], up[0], WINDOW[0], side[1], up[1], WINDOW[1], side[2], up[2], WINDOW[2]);
  }

  /** Sets how strong the light is, for the theme (or a point on the way between two). */
  brighten(look: Strength): void {
    this.strength = look;
    this.beams.forEach((b, i) => {
      const by = b.window ? look.window : look.dome;
      this.shared.uBeam.value[i].set(b.light[0] * by[0], b.light[1] * by[1], b.light[2] * by[2]);
    });
  }

  /** Points every beam at this part of the room and marks their shadows for redrawing. */
  aim(scene: Box): void {
    this.scene = scene;
    const across = this.beams.map((_, i) => this.point(i));
    this.shared.uSkin.value = Math.min(2.4, Math.max(...across.filter((_, i) => this.beams[i].window)) * 0.7);
    this.redraw();
  }
  /** Fits one beam's picture round the scene. Returns how many millimetres one dot of it covers. */
  private point(i: number): number {
    const f = fitBeam(this.beams[i].way, this.scene);
    const t = this.tiles[i];
    const [w, h] = [f.max[0] - f.min[0], f.max[1] - f.min[1]];
    const half = (Math.max(w, h) / 2) * (1 + 6 / t.size);
    const [cx, cy, far] = [(f.min[0] + f.max[0]) / 2, (f.min[1] + f.max[1]) / 2, f.max[2] + 10];
    const eye = this.eyes[i];
    eye.left = eye.bottom = -half; eye.right = eye.top = half;
    eye.near = 0; eye.far = f.max[2] - f.min[2] + 20;
    eye.position.set(...([0, 1, 2].map((k) => f.right[k] * cx + f.up[k] * cy + f.way[k] * far) as [number, number, number]));
    eye.matrix.makeBasis(new Vector3(...f.right), new Vector3(...f.up), new Vector3(...f.way)).setPosition(eye.position);
    eye.matrixAutoUpdate = false;
    eye.updateMatrixWorld(true);
    eye.updateProjectionMatrix();
    const [W, H] = [this.sheet.width, this.sheet.height];
    const place = new Matrix4().set(t.size / W, 0, 0, t.x / W, 0, t.size / H, 0, t.y / H, 0, 0, 1, 0, 0, 0, 0, 1);
    this.shared.uBeamMap.value[i].copy(place).multiply(HALF).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    this.shared.uBeamWay.value[i].set(...this.beams[i].way);
    return (2 * half) / t.size;
  }

  redraw(): void { this.stale = this.beams.map((_, i) => i); }
  /** Marks just the next few. Something being carried keeps its shadow this way without redrawing every one each time. */
  refresh(few: number): number[] {
    const list = Array.from({ length: few }, () => this.next++ % this.beams.length);
    for (const i of list) if (!this.stale.includes(i)) this.stale.push(i);
    return list;
  }
  /** Moves the next few beams to another spot in the same patch of window or room. */
  drift(few: number): void {
    const list = this.refresh(few);
    for (const i of list) this.turns[i]++;
    this.beams = beamsFor(WHITE, this.count, undefined, this.turns);
    for (const i of list) this.point(i);
    this.brighten(this.strength);
  }

  /** Draws the shadows that are out of date. */
  update(renderer: WebGLRenderer, casters: Scene): void {
    if (!this.stale.length) return;
    for (const i of this.stale.splice(0)) {
      const t = this.tiles[i];
      this.sheet.viewport.set(t.x, t.y, t.size, t.size);
      this.sheet.scissor.set(t.x, t.y, t.size, t.size);
      this.sheet.scissorTest = true;
      renderer.setRenderTarget(this.sheet);
      renderer.clear(false, true, false);
      renderer.render(casters, this.eyes[i]);
    }
    renderer.setRenderTarget(null);
  }

  dispose(): void { this.sheet.depthTexture?.dispose(); this.sheet.dispose(); }
}
