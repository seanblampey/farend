// How a picture is put together: the lit room, the glow of the network with the lights off, and outlines round whatever is
// picked, each drawn on its own sheet and combined at the end. While nothing moves the lit sheet is drawn again a few times
// with tiny shifts and averaged, which gives edges and small print the quality of a photograph. Then drawing stops.
import {
  AddEquation, Color, CustomBlending, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NoBlending, OneFactor, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector2, WebGLRenderTarget,
  type Camera, type Scene, type ShaderMaterial, type WebGLRenderer,
} from 'three';
import { make } from './materials.ts';
import { JACKET_YELLOW, KEYLINE, NIGHT, REFUSED } from './palette.ts';
import { FILL, fullScreen } from './quad.ts';
import type { Shared } from './shared.ts';

const ADD = `
uniform sampler2D uFrame; varying vec2 vUv;
void main() { gl_FragColor = texture2D(uFrame, vUv); }`;

/**
 * Light spilling out round whatever really shines, from smaller and smaller copies of the lights-off sheet. Alpha says how much
 * of the brightness there comes from cables and port lights; glass and its edges light up nothing around them.
 */
const SPILL = /* glsl */ `
uniform sampler2D uGlow;
uniform vec2 uGlowSize;
uniform float uSharp; // dots on that sheet for each CSS pixel, so light spreads as far whatever size it is drawn
varying vec2 vUv;
void main() {
  vec3 sum = vec3(0.0);
  for (int i = 2; i < 7; i++) {
    float level = float(i) + log2(uSharp);
    vec2 px = 0.75 * exp2(level) / uGlowSize;
    vec4 c = (textureLod(uGlow, vUv + px, level) + textureLod(uGlow, vUv - px, level) + textureLod(uGlow, vUv + vec2(px.x, -px.y), level) + textureLod(uGlow, vUv + vec2(-px.x, px.y), level)) * 0.25;
    sum += c.rgb * clamp(c.a / max(dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0001), 0.0, 1.0);
  }
  gl_FragColor = vec4(sum * 0.2, 1.0);
}`;

const COMPOSE = /* glsl */ `
uniform sampler2D uLit;
uniform float uPart; // how much of the lit sheet was used, across and up
uniform sampler2D uGlow;
uniform sampler2D uSpill;
uniform sampler2D uMarks;
uniform float uShare;
uniform float uNight;
uniform float uClear;
uniform float uPicked;
uniform float uDot; // device pixels per CSS pixel
uniform vec2 uSize;
uniform vec2 uHeartAt;
uniform vec3 uNightWall;
uniform vec3 uYellow;
uniform vec3 uKeyline;
uniform vec3 uRefused;
varying vec2 vUv;
vec3 encode(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
// Many cables side by side add up to more than a screen can show. This keeps their colour instead of burning out to white.
vec3 hold(vec3 c) {
  float m = max(c.r, max(c.g, c.b));
  return m < 0.55 ? c : c * (0.55 + 0.45 * (1.0 - exp(-(m - 0.55) / 0.45))) / m;
}
vec3 around(float r) {
  vec3 m = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 0.3926991;
    m = max(m, texture2D(uMarks, vUv + vec2(cos(a), sin(a)) * r / uSize).rgb);
  }
  return m;
}
void main() {
  vec4 lit = texture2D(uLit, min(vUv * uPart, vec2(uPart) - 0.5 / uSize)) * uShare;
  vec3 c = lit.rgb;
  float a = lit.a;
  if (uNight > 0.0) {
    vec2 off = (vUv - uHeartAt) * vec2(uSize.x / uSize.y, 1.0);
    vec3 dark = uNightWall * (0.72 + 0.6 * exp(-dot(off, off) * 3.2));
    c = c * (1.0 - uNight) + (uClear > 0.5 ? vec3(0.0) : dark * uNight) + hold(textureLod(uGlow, vUv, 0.0).rgb + texture2D(uSpill, vUv).rgb) * uNight;
    a = uClear > 0.5 ? a * (1.0 - uNight) : 1.0;
  }
  vec3 s = a > 0.001 ? encode(c / a) * a : encode(c);
  if (uPicked > 0.5) {
    vec3 in_ = texture2D(uMarks, vUv).rgb;
    vec3 near = around(1.5 * uDot), wide = around(2.9 * uDot), out_ = around(4.2 * uDot);
    float yellow = clamp(max(near.r - in_.r, wide.g - in_.g), 0.0, 1.0), refused = clamp(wide.b - in_.b, 0.0, 1.0);
    float dark = clamp(max(max(wide.r - max(near.r, in_.r), out_.g - max(wide.g, in_.g)), out_.b - max(wide.b, in_.b)), 0.0, 1.0) * 0.85;
    s = mix(s, uKeyline, dark); a = max(a, dark);
    s = mix(s, uYellow, yellow); a = max(a, yellow);
    s = mix(s, uRefused, refused); a = max(a, refused);
  }
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  gl_FragColor = vec4(s + grain / 255.0 * step(0.001, a), a);
}`;

export class Pipeline {
  private renderer: WebGLRenderer;
  private base: WebGLRenderTarget;
  private sum: WebGLRenderTarget;
  private glow: WebGLRenderTarget;
  private spill: WebGLRenderTarget;
  private marks: WebGLRenderTarget;
  private add: ShaderMaterial;
  private spread: ShaderMaterial;
  private compose: ShaderMaterial;
  private frames = 0;
  private part = 1;
  private size = new Vector2(1, 1);
  private dot = 1;

  constructor(renderer: WebGLRenderer, shared: Shared, o: { smooth: number; clear: boolean }) {
    this.renderer = renderer;
    const plain = { format: RGBAFormat, type: UnsignedByteType, colorSpace: SRGBColorSpace, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false } as const;
    this.base = new WebGLRenderTarget(1, 1, { ...plain, samples: o.smooth, depthBuffer: true });
    this.sum = new WebGLRenderTarget(1, 1, { ...plain, type: HalfFloatType, colorSpace: '', depthBuffer: false });
    this.glow = new WebGLRenderTarget(1, 1, { ...plain, type: HalfFloatType, colorSpace: '', samples: o.smooth, depthBuffer: false, minFilter: LinearMipmapLinearFilter, generateMipmaps: true });
    this.spill = new WebGLRenderTarget(1, 1, { ...plain, type: HalfFloatType, colorSpace: '', depthBuffer: false });
    this.marks = new WebGLRenderTarget(1, 1, { ...plain, colorSpace: '', samples: Math.min(4, renderer.capabilities.maxSamples), depthBuffer: false });
    this.add = make(shared, {
      uniforms: { uFrame: { value: this.base.texture } }, vertexShader: FILL, fragmentShader: ADD, depthTest: false, depthWrite: false,
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor,
    });
    this.spread = make(shared, {
      uniforms: { uGlow: { value: this.glow.texture }, uGlowSize: { value: new Vector2(1, 1) }, uSharp: { value: 1 } },
      vertexShader: FILL, fragmentShader: SPILL, depthTest: false, depthWrite: false, blending: NoBlending,
    });
    this.compose = make(shared, {
      uniforms: {
        uLit: { value: null }, uPart: { value: 1 }, uGlow: { value: this.glow.texture }, uSpill: { value: this.spill.texture }, uMarks: { value: this.marks.texture }, uShare: { value: 1 },
        uClear: { value: o.clear ? 1 : 0 }, uPicked: { value: 0 }, uDot: { value: 1 }, uHeartAt: { value: new Vector2(0.5, 0.5) }, uNightWall: { value: new Color(NIGHT.wall) },
        // Outlines are mixed in after the picture is encoded, so these stay as written.
        uYellow: { value: new Color().setStyle(JACKET_YELLOW, '') }, uKeyline: { value: new Color().setStyle(KEYLINE, '') }, uRefused: { value: new Color().setStyle(REFUSED, '') },
      },
      vertexShader: FILL, fragmentShader: COMPOSE, depthTest: false, depthWrite: false, blending: NoBlending,
    });
  }

  resize(w: number, h: number, dot: number): void {
    this.size.set(w, h);
    for (const t of [this.base, this.sum, this.marks]) t.setSize(w, h);
    // It is a soft blur, so half a dot for each CSS pixel is plenty.
    this.spill.setSize(Math.ceil(w / dot / 2), Math.ceil(h / dot / 2));
    this.dot = this.compose.uniforms.uDot.value = dot;
    this.frames = 0;
  }

  /**
   * Draws the lit room. `keep` averages it with the frames before it; otherwise it starts again. `part` draws it smaller than
   * the sheet, which keeps a slow graphics card moving smoothly.
   */
  lit(scene: Scene, camera: Camera, keep: boolean, part = 1): void {
    const r = this.renderer;
    const [w, h] = [Math.round(this.size.x * part), Math.round(this.size.y * part)];
    this.base.viewport.set(0, 0, w, h);
    this.part = part;
    r.setRenderTarget(this.base);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    r.render(scene, camera);
    if (!keep) { this.frames = 0; return; }
    r.setRenderTarget(this.sum);
    if (!this.frames) r.clear(true, false, false);
    fullScreen(r, this.add);
    this.frames++;
  }
  restart(): void { this.frames = 0; }
  /** How many shifted frames the picture is averaged from. */
  get settled(): number { return this.frames; }

  /** Hands back the memory of the sheet that is only needed with the lights off. It comes back by itself. */
  rest(): void { this.glow.dispose(); this.spill.dispose(); }

  /** Draws the network with the lights off. `part` makes the sheet smaller, for a slow graphics card. */
  night(scene: Scene, camera: Camera, part = 1): void {
    const r = this.renderer;
    this.glow.setSize(Math.round(this.size.x * part), Math.round(this.size.y * part));
    r.setRenderTarget(this.glow);
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.render(scene, camera);
    const u = this.spread.uniforms;
    (u.uGlowSize.value as Vector2).set(this.glow.width, this.glow.height);
    u.uSharp.value = this.dot * part;
    r.setRenderTarget(this.spill);
    fullScreen(r, this.spread);
  }

  /** Draws the shapes to outline, or none. */
  outline(scene: Scene | null, camera: Camera): void {
    this.compose.uniforms.uPicked.value = scene ? 1 : 0;
    if (!scene) return;
    this.renderer.setRenderTarget(this.marks);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear(true, false, false);
    this.renderer.render(scene, camera);
  }

  /** Puts the sheets together on the canvas, or on another sheet. */
  show(heart: { x: number; y: number }, onto: WebGLRenderTarget | null = null): void {
    const u = this.compose.uniforms;
    u.uLit.value = this.frames ? this.sum.texture : this.base.texture;
    u.uShare.value = this.frames ? 1 / this.frames : 1;
    u.uPart.value = this.frames ? 1 : this.part;
    (u.uHeartAt.value as Vector2).set(heart.x, heart.y);
    this.renderer.setRenderTarget(onto);
    fullScreen(this.renderer, this.compose);
  }

  dispose(): void {
    for (const t of [this.base, this.sum, this.glow, this.spill, this.marks]) t.dispose();
    this.add.dispose(); this.spread.dispose(); this.compose.dispose();
  }
}
