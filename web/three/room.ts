// The wall and the floor. Both are the page's own colour, so the picture has no visible edge; what makes them a room is
// the soft shadow the racks throw on them. That shadow is worked out from many more beams than the equipment gets, by
// squashing everything flat onto the wall and the floor along each beam, and is kept until something moves.
import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, HalfFloatType, LinearFilter, MaxEquation, Mesh, NoBlending, OneFactor, RGBAFormat,
  Scene, Vector3, Vector4, WebGLRenderTarget, type Camera, type WebGLRenderer,
} from 'three';
import { beamsFor } from './beams.ts';
import { make, type Kind } from './materials.ts';
import { FILL, fullScreen } from './quad.ts';
import { PLACE, STATE } from './shaders.ts';
import type { Shared } from './shared.ts';
import type { Box } from './vec.ts';

const FLATTEN = /* glsl */ `
${STATE}${PLACE}
uniform vec3 uWay;
uniform vec4 uPart; // left, bottom, width, height of the patch of wall or floor being drawn
uniform float uFloor;
void main() {
  vec3 p, n; float id;
  place(p, n, id);
  p += stateOf(id, 1).xyz;
  vec3 q = uFloor > 0.5 ? p - uWay * (max(p.y, 0.0) / uWay.y) : p - uWay * (max(p.z, 0.0) / uWay.z);
  vec2 at = ((uFloor > 0.5 ? q.xz : q.xy) - uPart.xy) / uPart.zw * 2.0 - 1.0;
  gl_Position = stateOf(id, 0).z > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(at, 0.0, 1.0);
}`;

const PLANE_VERTEX = /* glsl */ `
varying vec3 vPos;
void main() { vPos = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const PLANE_FRAGMENT = /* glsl */ `
uniform sampler2D uShade;
uniform vec4 uWallPart;
uniform vec4 uFloorPart;
uniform vec3 uWall;
uniform vec3 uFromWindow;
uniform vec3 uFromRoom;
uniform float uFloorTone;
uniform float uPool;
uniform float uDepthOfShadow;
uniform float uClear; // 1 when the page shows through and only the shadows are drawn
uniform vec3 uHeart;
uniform float uSeed;
varying vec3 vPos;
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 shade(vec2 at) { return texture2D(uShade, at).rg; }
void main() {
  bool ground = abs(vPos.y) < 0.01 && vPos.z != 0.0;
  vec4 part = ground ? uFloorPart : uWallPart;
  vec2 at = ((ground ? vPos.xz : vPos.xy) - part.xy) / part.zw;
  vec2 rim = min(at, 1.0 - at);
  float in_ = smoothstep(0.0, 0.1, min(rim.x, ground ? rim.y : 1.0 - at.y));
  vec2 uv = vec2(at.x, clamp(at.y, 0.004, 0.996) * 0.5 + (ground ? 0.5 : 0.0));
  vec2 s = mix(vec2(1.0), shade(uv), in_);
  vec3 full = uFromWindow + uFromRoom;
  vec3 lit = mix(vec3(1.0), (uFromWindow * s.x + uFromRoom * s.y) / full, uDepthOfShadow);
  vec3 off = vPos - uHeart;
  float far = length(off * vec3(1.0, 1.0, 0.8));
  if (uClear > 0.5) {
    float a = 1.0 - pow(clamp(dot(lit, vec3(0.333)), 0.0, 1.0), 1.0 / 2.2);
    gl_FragColor = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  // The floor is a shade deeper beside the wall, and both fade to the page's own colour further out.
  float tone = ground ? mix(uFloorTone, 1.0, smoothstep(uHeart.y * 1.2, uHeart.y * 4.5, far)) : 1.0;
  float pool = 1.0 + uPool * exp(-dot(off * vec3(0.8, 1.05, 0.6), off * vec3(0.8, 1.05, 0.6)) / (uHeart.y * uHeart.y * 2.1));
  vec3 c = uWall * lit * tone * pool;
  c *= 1.0 + (grain(gl_FragCoord.xy + uSeed * 5.588238) - 0.5) * 0.012;
  gl_FragColor = vec4(c, 1.0);
}`;

/**
 * Each straight post in front of the wall leaves one faint line per beam. This averages every spot with its neighbours of nearly
 * the same brightness, a little further out each time, which takes the lines out and leaves real shadow edges alone.
 */
const REACH = [6, 13, 28];
const SMOOTH = /* glsl */ `
uniform sampler2D uRough;
uniform float uStep;
uniform float uReach;
varying vec2 vUv;
void main() {
  vec2 mid = texture2D(uRough, vUv).rg;
  float low = floor(vUv.y * 2.0) * 0.5; // the wall is the lower half of the sheet, the floor the upper
  vec3 sum = vec3(mid, 1.0);
  for (int i = 0; i < 22; i++) {
    float r = sqrt((float(i) + 0.5) / 22.0) * uReach;
    float a = float(i) * 2.39996;
    vec2 at = vUv + vec2(cos(a), sin(a)) * r * uStep;
    at = clamp(at, vec2(uStep, low + uStep), vec2(1.0 - uStep, low + 0.5 - uStep));
    vec2 s = texture2D(uRough, at).rg;
    vec2 d = (s - mid) / 0.07;
    sum += vec3(s, 1.0) * exp(-dot(d, d));
  }
  gl_FragColor = vec4(sum.rg / sum.b, 0.0, 1.0);
}`;

/** Something that throws a shadow on the wall and the floor. */
export type Shade = { geometry: BufferGeometry; kind: Extract<Kind, 'merged' | 'cable'> };

const FAR = 30_000;

export class Room {
  readonly mesh: Mesh<BufferGeometry, ReturnType<typeof make>>;
  private map: WebGLRenderTarget;
  private rough: WebGLRenderTarget;
  private mask: WebGLRenderTarget;
  private uFlat = { uWay: { value: new Vector3() }, uPart: { value: new Vector4() }, uFloor: { value: 0 } };
  private add: ReturnType<typeof make>;
  private beams;
  private wall = new Vector4();
  private floor = new Vector4();
  private camera: Camera;
  private channel = { value: new Vector4() };
  private flatten: ReturnType<typeof make>;
  private smooth: ReturnType<typeof make>;

  constructor(shared: Shared, camera: Camera, o: { size: number; window: number; dome: number; clear: boolean }) {
    this.camera = camera;
    this.beams = beamsFor({ window: [1, 1, 1], dome: [1, 1, 1] }, o, 0.52);
    const flat = { format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false } as const;
    this.map = new WebGLRenderTarget(o.size, o.size, { ...flat, type: HalfFloatType });
    this.rough = new WebGLRenderTarget(o.size, o.size, { ...flat, type: HalfFloatType });
    this.mask = new WebGLRenderTarget(o.size, o.size, flat);
    this.add = make(shared, {
      uniforms: { uMask: { value: this.mask.texture }, uToWindow: { value: new Vector4() }, uToRoom: { value: new Vector4() }, uHalf: { value: 0 } }, depthTest: false, depthWrite: false,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor,
      vertexShader: 'uniform float uHalf; varying vec2 vUv; void main() { vUv = vec2(uv.x, (uv.y + uHalf) * 0.5); gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D uMask; uniform vec4 uToWindow; uniform vec4 uToRoom; varying vec2 vUv; void main() { vec4 m = texture2D(uMask, vUv); gl_FragColor = vec4(dot(m, uToWindow), dot(m, uToRoom), 0.0, 0.0); }',
    });
    this.flatten = make(shared, {
      uniforms: { ...this.uFlat, uChannel: this.channel }, vertexShader: FLATTEN, fragmentShader: 'uniform vec4 uChannel; void main() { gl_FragColor = uChannel; }',
      side: DoubleSide, depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor,
    });
    this.smooth = make(shared, {
      uniforms: { uRough: { value: null }, uStep: { value: 1 / o.size }, uReach: { value: 0 } }, depthTest: false, depthWrite: false, blending: NoBlending,
      vertexShader: FILL, fragmentShader: SMOOTH,
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([
      -FAR, 0, 0, FAR, 0, 0, FAR, FAR, 0, -FAR, FAR, 0,
      -FAR, 0, FAR, FAR, 0, FAR, FAR, 0, -FAR, -FAR, 0, -FAR,
    ]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.mesh = new Mesh(g, make(shared, {
      uniforms: {
        uShade: { value: this.map.texture }, uWallPart: { value: this.wall }, uFloorPart: { value: this.floor }, uWall: { value: new Color() },
        uFromWindow: { value: new Vector3(1, 1, 1) }, uFromRoom: { value: new Vector3(1, 1, 1) }, uFloorTone: { value: 1 }, uPool: { value: 0 },
        uDepthOfShadow: { value: 1 }, uClear: { value: o.clear ? 1 : 0 }, uHeart: { value: new Vector3(0, 700, 0) },
      },
      vertexShader: PLANE_VERTEX, fragmentShader: PLANE_FRAGMENT, blending: NoBlending,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  /** The patch of wall and floor that can be in shadow. */
  aim(scene: Box): void {
    const [w, h, d] = [scene.max[0] - scene.min[0], scene.max[1], scene.max[2]];
    const side = Math.max(700, h * 0.7);
    this.wall.set(scene.min[0] - side * 0.7, 0, w + side * 1.9, h + 320);
    this.floor.set(scene.min[0] - side * 0.7, -500, w + side * 1.9, d + 1400);
    (this.mesh.material.uniforms.uHeart.value as Vector3).set((scene.min[0] + scene.max[0]) / 2, h * 0.55, d * 0.4);
  }

  look(p: { wall: Color; window: [number, number, number]; dome: [number, number, number]; floor: number; pool: number; shadow: number }): void {
    const u = this.mesh.material.uniforms;
    (u.uWall.value as Color).copy(p.wall);
    (u.uFromWindow.value as Vector3).set(...p.window); (u.uFromRoom.value as Vector3).set(...p.dome);
    u.uFloorTone.value = p.floor; u.uPool.value = p.pool; u.uDepthOfShadow.value = p.shadow;
  }

  /** Works the shadows out again. `things` are the meshes that can throw one. */
  bake(renderer: WebGLRenderer, things: Shade[]): void {
    const scene = new Scene();
    for (const t of things) { const m = new Mesh(t.geometry, this.flatten); m.frustumCulled = false; scene.add(m); }
    const { rough, mask } = this;
    const n = rough.width;
    renderer.setClearColor(0xffffff, 1);
    rough.viewport.set(0, 0, n, n);
    renderer.setRenderTarget(rough);
    renderer.clear(true, false, false);
    renderer.setClearColor(0x000000, 0);
    const totals = [true, false].map((window) => [2, 1].map((axis) => this.beams.filter((b) => b.window === window).reduce((s, b) => s + b.light[1] * Math.max(0, b.way[axis]), 0)));
    for (const half of [0, 1]) { // the wall, then the floor
      const axis = half ? 1 : 2;
      this.uFlat.uFloor.value = half;
      this.uFlat.uPart.value.copy(half ? this.floor : this.wall);
      const useful = this.beams.filter((b) => b.way[axis] > 0.06);
      for (const target of [rough, mask]) { target.viewport.set(0, (half * n) / 2, n, n / 2); target.scissor.set(0, (half * n) / 2, n, n / 2); target.scissorTest = true; }
      for (let i = 0; i < useful.length; i += 4) {
        renderer.setRenderTarget(mask);
        renderer.clear(true, false, false);
        const [w, r] = [this.add.uniforms.uToWindow.value as Vector4, this.add.uniforms.uToRoom.value as Vector4];
        w.set(0, 0, 0, 0); r.set(0, 0, 0, 0);
        useful.slice(i, i + 4).forEach((b, k) => {
          this.uFlat.uWay.value.set(...b.way);
          this.channel.value.set(0, 0, 0, 0).setComponent(k, 1);
          (b.window ? w : r).setComponent(k, (-b.light[1] * b.way[axis]) / totals[b.window ? 0 : 1][half]);
          renderer.render(scene, this.camera);
        });
        // Take these four beams' worth of shadow off the running total.
        this.add.uniforms.uHalf.value = half;
        renderer.setRenderTarget(rough);
        fullScreen(renderer, this.add);
      }
    }
    for (const target of [rough, mask]) target.scissorTest = false;
    rough.viewport.set(0, 0, n, n);
    let [from, to] = [rough, this.map];
    for (const reach of REACH) {
      this.smooth.uniforms.uRough.value = from.texture;
      this.smooth.uniforms.uReach.value = (reach * n) / 1024;
      renderer.setRenderTarget(to);
      fullScreen(renderer, this.smooth);
      [from, to] = [to, from];
    }
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    this.map.dispose(); this.rough.dispose(); this.mask.dispose();
    this.add.dispose(); this.flatten.dispose(); this.smooth.dispose();
    this.mesh.geometry.dispose(); this.mesh.material.dispose();
  }
}
