// Everything that talks to the graphics card: the renderer, the light, the room, the meshes and the picture they make.
// It draws one picture when told to and keeps no opinion about when, where from, or what is picked.
import { Color, PerspectiveCamera, Vector2, WebGLRenderer, WebGLRenderTarget, type BufferGeometry } from 'three';
import type { Built } from './build.ts';
import { axes, clearArea, dotsPerMm, eyeOf, focal, inPicture, project, type Pad, type Pose, type Size } from './frame.ts';
import type { Parts } from './geo/parts.ts';
import { Lighting } from './lighting.ts';
import { Marks } from './marks.ts';
import { edgeLight } from './night.ts';
import type { RoomLook } from './palette.ts';
import { Pipeline } from './pipeline.ts';
import { Print } from './print.ts';
import { Room, type Shade } from './room.ts';
import { makeShared } from './shared.ts';
import { Stage } from './stage.ts';
import { Pace, density, inFull, legible } from './tempo.ts';
import { emptyBox, grow, type Box, type V3 } from './vec.ts';

/** How many slightly shifted pictures a still view is averaged from, and how many when there is no graphics card to draw them. */
const SETTLED = 32;
const SETTLED_SLOW = 8;
/** How far shadows are smoothed out in a still picture, in CSS pixels. */
const SOFT = 2;
export type Shot = {
  pose: Pose; pad: Pad;
  /** 0 lights on, 1 lights off. */
  night: number;
  /** Nothing is moving, so average this picture with the ones before it. */
  still: boolean;
  /** Draw outlines. */
  marks: boolean;
  /** A cable is being followed. */
  run: boolean;
  /** How far the flags on the cables are unfolded, 0 to 1. */
  flags: number;
};

const halton = (i: number, b: number): number => { let [f, r] = [1, 0]; for (let n = i; n > 0; n = Math.floor(n / b)) { f /= b; r += f * (n % b); } return r; };

/** Machines that draw with the processor instead of a graphics card. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render|software/i;
function drawsInSoftware(gl: WebGL2RenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return SOFTWARE.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
}

/** Phones and machines without a proper graphics card get the lighter version. */
export function weak(gl: WebGL2RenderingContext): boolean {
  return drawsInSoftware(gl) || (navigator.hardwareConcurrency ?? 8) <= 2 || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820);
}

export function contextFor(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
  if (!gl) throw new Error('This browser or graphics card can’t draw in 3D.');
  return gl;
}

export class Viewer {
  readonly renderer: WebGLRenderer;
  readonly shared = makeShared();
  readonly stage: Stage;
  readonly print = new Print();
  readonly marks: Marks;
  readonly high: boolean;
  /** How round cables are. */
  readonly sides: number;
  readonly size: Size = { w: 1, h: 1 };
  private dot = 1;
  private lighting: Lighting;
  private room: Room;
  private pipeline: Pipeline;
  private camera = new PerspectiveCamera();
  private heart: V3 = [0, 600, 400];
  private gear: Box = emptyBox();
  /** Something is close enough to need its finest parts. */
  private full = false;
  private transparent: boolean;
  private shades: Shade[] = [];
  /** How large to draw so that a slow graphics card keeps up: while moving, and with the lights off. They cost very different amounts. */
  private pace = { lit: new Pace(), dark: new Pace() };
  private frames: number;

  constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, o: { high: boolean; transparent: boolean }) {
    this.high = o.high;
    this.sides = o.high ? 24 : 16;
    this.transparent = o.transparent;
    this.frames = drawsInSoftware(gl) ? SETTLED_SLOW : SETTLED;
    this.renderer = new WebGLRenderer({ canvas, context: gl, alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
    this.renderer.autoClear = false;
    const beams = o.high ? { window: 10, dome: 14 } : { window: 5, dome: 7 };
    this.lighting = new Lighting(this.shared, beams, o.high ? 1024 : 512);
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
    this.room = new Room(this.shared, this.camera, { size: o.high ? 1024 : 512, window: o.high ? 256 : 160, dome: o.high ? 128 : 96, clear: o.transparent });
    this.stage = new Stage(this.shared, beams.window + beams.dome);
    this.stage.lit.add(this.room.mesh);
    this.marks = new Marks(this.shared, this.stage.marks);
    this.pipeline = new Pipeline(this.renderer, this.shared, { smooth: o.high ? 4 : 0, clear: o.transparent });
  }

  /** Sets the colour of the room and the light in it. */
  look(l: RoomLook): void {
    const { shared } = this;
    this.lighting.brighten(l);
    this.room.look({ wall: new Color(l.wall), window: l.window, dome: l.dome, floor: l.floor, pool: l.pool, shadow: l.shadow });
    shared.uBounce.value.set(l.dome[0] * 0.2, l.dome[1] * 0.2, l.dome[2] * 0.2);
    const s = l.shine;
    shared.uCeiling.value.setRGB(0.95 * s, 0.97 * s, 1.0 * s);
    shared.uGround.value.setRGB(0.36 * s, 0.36 * s, 0.35 * s);
    shared.uGlass.value.setRGB(2.4 * s, 2.45 * s, 2.5 * s);
    shared.uQuiet.value.set(l.quiet);
    this.stage.lamps.uniforms.uHalo.value = l.halo;
    this.restart();
  }

  /** Swaps in a new version of the site. */
  show(b: Built): void {
    this.stage.show(b.parts, b.cables);
    this.shared.uState.value = b.objects.texture;
    this.shared.uPrint.value = this.print.texture;
    this.gear = b.layout.box;
    this.heart = [0, this.gear.max[1] * 0.55, 400];
    this.lighting.aim(grow(this.gear, [60, 30, 110]));
    this.room.aim(this.gear);
    for (const s of this.shades) s.geometry.dispose();
    this.shades = b.shade;
    this.shade();
    this.pace.lit.reset(); this.pace.dark.reset();
  }
  /** Works out every shadow again. */
  shade(): void { this.room.bake(this.renderer, this.shades); this.lighting.redraw(); this.restart(); }
  /** Something with a shadow is moving: catch up with a few of its shadows at a time. */
  reshade(few: number): void { this.lighting.refresh(few); this.restart(); }
  /** Shows the cable being pulled out by hand, or puts it away. */
  pull(drawn: { cable: BufferGeometry; plugs: Parts } | null): void { this.stage.pull(drawn?.cable ?? null, drawn?.plugs ?? null); this.restart(); }

  /** Fits the canvas. Returns false when nothing changed. */
  fit(w: number, h: number): boolean {
    const [cw, ch] = [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
    const dot = density(cw, ch, devicePixelRatio, this.high);
    if (cw === this.size.w && ch === this.size.h && dot === this.dot) return false;
    this.size.w = cw; this.size.h = ch; this.dot = dot;
    this.renderer.setPixelRatio(dot);
    this.renderer.setSize(cw, ch, false);
    const b = this.renderer.getDrawingBufferSize(new Vector2());
    this.pipeline.resize(b.x, b.y, dot);
    this.pace.lit.reset(); this.pace.dark.reset();
    return true;
  }
  /** Says how long a frame took, while something was moving. */
  took(ms: number, night: number): void { (night < 1 ? this.pace.lit : this.pace.dark).note(ms); }

  restart(): void { this.pipeline.restart(); }
  get settled(): boolean { return this.pipeline.settled >= this.frames; }

  /** Whether the flags on cables can be read from here. `was` is the answer before, so they don't fold and unfold on the brink of it. */
  legible(pose: Pose, was: boolean, size = this.size, dot = this.dot): boolean { return legible((focal(pose.fov, size) * dot) / pose.distance, dot, was); }

  private aim(pose: Pose, pad: Pad, size: Size, dot: number, jitter: [number, number]): void {
    const { camera, shared } = this;
    const { right, up, back } = axes(pose.yaw, pose.pitch);
    const eye = eyeOf(pose);
    camera.matrix.set(right[0], up[0], back[0], eye[0], right[1], up[1], back[1], eye[1], right[2], up[2], back[2], eye[2], 0, 0, 0, 1);
    camera.matrixWorld.copy(camera.matrix);
    camera.matrixWorldInverse.copy(camera.matrix).invert();
    const f = focal(pose.fov, size);
    const area = clearArea(size, pad);
    const near = Math.max(8, pose.distance * 0.04);
    const far = pose.distance + 9000;
    const { w, h } = size;
    // The middle of the view sits in the middle of whatever the panels leave clear.
    camera.projectionMatrix.set(
      (2 * f) / w, 0, 1 - (2 * area.x) / w + (2 * jitter[0]) / (w * dot), 0,
      0, (2 * f) / h, (2 * area.y) / h - 1 + (2 * jitter[1]) / (h * dot), 0,
      0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near),
      0, 0, -1, 0,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    shared.uSize.value.set(Math.floor(w * dot), Math.floor(h * dot));
    shared.uZoom.value = f * dot;
    const behind = Math.max(0, -Math.cos(pose.yaw)) * 0.5;
    shared.uFill.value.setRGB(behind, behind, behind);
    const { uFocus, uThick, uFine } = this.stage.night.uniforms;
    uFocus.value = pose.distance; uThick.value = 1.05 * dot; uFine.value = edgeLight(f / pose.distance);
  }

  private paint(shot: Shot, size: Size, dot: number, pipeline: Pipeline, onto: WebGLRenderTarget | null): void {
    const { shared, stage, camera } = this;
    const n = pipeline.settled;
    const still = shot.still && shot.night < 1 && n < this.frames;
    this.full = inFull(dotsPerMm(eyeOf(shot.pose), this.gear, focal(shot.pose.fov, size) * dot), this.full);
    // The last frame of a still picture is drawn in full even from far away. Nothing is moving by then, so it is the moment to
    // hand those shapes to the graphics card, and coming closer for the first time doesn't stutter.
    stage.suit(this.full || (still && n === this.frames - 1), shot.run, inPicture(shot.pose, size, shot.pad));
    // While the picture settles, the light keeps shifting a little as well, so shadows average out as soft as real ones.
    if (still && n) this.lighting.drift(this.high ? 6 : 3);
    // Shadows come first: the lit things read them.
    this.lighting.update(this.renderer, stage.casters);
    shared.uNight.value = shot.night; shared.uFlags.value = shot.flags;
    if (shot.night < 1) {
      this.aim(shot.pose, shot.pad, size, dot, still ? [halton(n + 1, 2) - 0.5, halton(n + 1, 3) - 0.5] : [0, 0]);
      shared.uSeed.value = still ? n : 0;
      shared.uBeside.value.set((n * 0.7548777) % 1, (n * 0.5698403) % 1, still && n ? SOFT * dot : 0);
      if (still) pipeline.lit(stage.lit, camera, true); else if (!shot.still) pipeline.lit(stage.lit, camera, false, this.pace.lit.part);
    }
    this.aim(shot.pose, shot.pad, size, dot, [0, 0]);
    // Lit edges are fine lines, so they always get at least one dot for each CSS pixel.
    if (shot.night > 0) pipeline.night(stage.glow, camera, onto ? 1 : Math.max(this.pace.dark.part, Math.min(1, 1 / dot)));
    pipeline.outline(shot.marks ? stage.marks : null, camera);
    const at = project(this.heart, shot.pose, size, shot.pad);
    pipeline.show({ x: at ? at.x / size.w : 0.5, y: at ? 1 - at.y / size.h : 0.5 }, onto);
  }
  draw(shot: Shot): void { this.paint(shot, this.size, this.dot, this.pipeline, null); }

  /** Gives back memory that only the lights-off view needs. */
  rest(): void { this.pipeline.rest(); }

  /** Gets the lights-off drawing ready ahead of time, so the first switch doesn't stutter. */
  warm(): void {
    const { renderer, stage, camera } = this;
    void renderer.compileAsync(stage.glow, camera).catch(() => {});
    void renderer.compileAsync(stage.marks, camera).catch(() => {});
  }

  /** The same view at another size, as a finished picture. */
  async picture(shot: Shot, w: number, h: number): Promise<Blob> {
    const { renderer } = this;
    const most = Math.min(4096, renderer.capabilities.maxTextureSize);
    const k = Math.min(1, most / Math.max(w, h, 1));
    const size = { w: Math.max(16, Math.round(w * k)), h: Math.max(16, Math.round(h * k)) };
    const sheet = new WebGLRenderTarget(size.w, size.h, { depthBuffer: false, generateMipmaps: false });
    const pipeline = new Pipeline(renderer, this.shared, { smooth: 4, clear: this.transparent });
    pipeline.resize(size.w, size.h, 1);
    const bytes = new Uint8Array(size.w * size.h * 4);
    try {
      for (let i = 0; i < (shot.night < 1 ? this.frames : 1); i++) this.paint({ ...shot, still: true }, size, 1, pipeline, sheet);
      renderer.readRenderTargetPixels(sheet, 0, 0, size.w, size.h, bytes);
    } finally {
      renderer.setRenderTarget(null);
      sheet.dispose(); pipeline.dispose();
    }
    return toPng(bytes, size, this.transparent);
  }

  dispose(): void {
    for (const s of this.shades) s.geometry.dispose();
    this.stage.dispose(); this.marks.dispose(); this.room.dispose(); this.lighting.dispose(); this.pipeline.dispose(); this.print.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** The graphics card hands the picture over upside down, and with see-through colours already darkened. */
async function toPng(bytes: Uint8Array, { w, h }: Size, seeThrough: boolean): Promise<Blob> {
  const sheet = document.createElement('canvas');
  sheet.width = w; sheet.height = h;
  const pen = sheet.getContext('2d');
  if (!pen) throw new Error('This browser can’t save pictures.');
  const image = pen.createImageData(w, h);
  for (let y = 0; y < h; y++) image.data.set(bytes.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  if (seeThrough) for (let i = 0; i < image.data.length; i += 4) { const a = image.data[i + 3]; if (a && a < 255) for (let c = 0; c < 3; c++) image.data[i + c] = Math.min(255, (image.data[i + c] * 255) / a); }
  pen.putImageData(image, 0, 0);
  return new Promise((done, fail) => sheet.toBlob((b) => (b ? done(b) : fail(new Error('This browser can’t save pictures.'))), 'image/png'));
}
