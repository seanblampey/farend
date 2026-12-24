// The materials: painted steel and plastic, printing, and the plain ones used for shadows and outlines.
import { BackSide, CustomBlending, GreaterDepth, MaxEquation, NoBlending, NormalBlending, OneFactor, ShaderMaterial, type IUniform, type ShaderMaterialParameters } from 'three';
import { LIGHT, PATTERNS, PLACE, ROOM_SHINE, STATE } from './shaders.ts';
import type { Shared } from './shared.ts';

export type Kind = 'merged' | 'repeated' | 'cable' | 'flag';
export const definesFor = (kind: Kind, beams = 1): Record<string, string | number> => ({
  BEAMS: beams, ...(kind === 'repeated' || kind === 'flag' ? { REPEATED: '' } : {}), ...(kind === 'cable' ? { CABLE: '' } : {}), ...(kind === 'flag' ? { FLAG: '' } : {}),
});
export const make = (shared: Shared, p: ShaderMaterialParameters): ShaderMaterial =>
  new ShaderMaterial({ toneMapped: false, ...p, uniforms: { ...(shared as unknown as Record<string, IUniform>), ...p.uniforms } });

/** How much of a cable is drawn in while following, shared by every shader that draws cables or their plugs. */
export const FOLLOW = /* glsl */ `
uniform float uReach;
float shownAt(vec4 run, float along) {
  float at = run.x + (run.z < 0.0 ? run.y - along : along);
  return 1.0 - smoothstep(uReach - 14.0, uReach + 2.0, at);
}
`;

/** Cables that leave the picture thin out into nothing. Which specks go changes each frame, so the settled picture is smooth. */
const FADE = /* glsl */ `
uniform float uSeed;
void fade(float shown) {
  if (shown > 0.996) return;
  vec2 at = gl_FragCoord.xy + 5.588238 * mod(uSeed, 64.0);
  if (fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))) >= shown) discard;
}
`;

const HARD_VERTEX = /* glsl */ `
${STATE}${PLACE}
attribute vec4 aCol;
attribute vec4 aMat;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUv;
varying vec4 vCol;
flat varying vec4 vMat;
flat varying vec4 vState;
flat varying vec4 vRun;
varying float vAlong;
void main() {
  vec3 p, n; float id;
  place(p, n, id);
  vState = stateOf(id, 0);
  vec4 moved = stateOf(id, 1);
  vRun = stateOf(id, 2);
  p += moved.xyz;
  vPos = p; vNor = n; vUv = uv; vMat = aMat;
  vec3 c = aCol.rgb;
  vAlong = uv.x;
#ifdef REPEATED
  if (aMat.z == 8.0) c *= iTint.rgb;
  vAlong = iTint.a * vRun.y;
#endif
  vCol = vec4(toLinear(c), aCol.a);
  vState.w = moved.w;
  gl_Position = vState.z > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const HARD_FRAGMENT = /* glsl */ `
${LIGHT}${ROOM_SHINE}${PATTERNS}${FOLLOW}${FADE}
uniform vec3 uQuiet;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUv;
varying vec4 vCol;
flat varying vec4 vMat;
flat varying vec4 vState;
flat varying vec4 vRun;
varying float vAlong;
void main() {
#ifdef CABLE
  fade(vUv.y);
#endif
  vec3 n = normalize(vNor);
  vec3 v = normalize(cameraPosition - vPos);
  vec3 base = vCol.rgb;
  float rough = vMat.x / 255.0, metal = vMat.y / 255.0, open = vCol.a;
  int pattern = int(vMat.z + 0.5);
  if (pattern != 0) {
    vec2 step = fwidth(vUv);
    float w = max(max(step.x, step.y), 0.001);
    // Which way holes shift as you look at them from the side.
    vec3 side = abs(n.y) > 0.9 ? vec3(1, 0, 0) : normalize(cross(vec3(0, 1, 0), n));
    vec2 seen = vec2(dot(v, side), dot(v, cross(n, side))) / max(dot(v, n), 0.25);
    dress(pattern, vUv, -seen, w, base, rough, metal, open, n);
  }
  float nv = max(dot(n, v), 0.02);
  vec3 r = reflect(-v, n);
  Fall f = fallOn(vPos, n, r, rough);
  vec3 c = base * (1.0 - metal) * f.light * open;
  c += shineOf(base, metal, rough, nv) * roomAt(r, rough) * mix(f.shine, f.open, rough * 0.6) * open * open;
  float quiet = mix(vState.x, 1.0 - shownAt(vRun, vAlong), vState.w);
  if (quiet > 0.0) {
    // What isn't being followed looks like pale clay: its shape and its shadows stay, its colours go. A trace of
    // how bright it was stays too, so names on label tape can still be read in a dark room.
    const vec3 bright = vec3(0.2126, 0.7152, 0.0722);
    vec3 clay = uQuiet * (0.32 + 0.68 * dot(f.light, bright) * open) * mix(0.84, 1.08, sqrt(dot(base, bright)));
    c = mix(c, mix(clay, vec3(dot(c, bright)), 0.07), quiet);
  }
  gl_FragColor = vec4(develop(c), 1.0);
}`;
/** Paint, plastic and metal in daylight. */
export const hard = (shared: Shared, kind: Kind, beams: number): ShaderMaterial =>
  make(shared, { defines: definesFor(kind, beams), vertexShader: HARD_VERTEX, fragmentShader: HARD_FRAGMENT, blending: NoBlending });

const BEHIND_VERTEX = /* glsl */ `
${STATE}${PLACE}
uniform float uZoom;
attribute vec4 aCol;
varying vec2 vUv;
flat varying vec3 vCol;
flat varying vec4 vRun;
flat varying float vOn;
void main() {
  vec3 p, n; float id;
  place(p, n, id);
  vec4 moved = stateOf(id, 1);
  vec4 at = viewMatrix * vec4(p + moved.xyz, 1.0);
  // Fainter the closer you are: up close it would muddle what is in front of what.
  vRun = stateOf(id, 2); vUv = uv; vCol = toLinear(aCol.rgb); vOn = moved.w * 0.46 / (1.0 + 0.45 * uZoom / max(-at.z, 1.0));
  gl_Position = moved.w < 0.01 || stateOf(id, 0).z > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * at;
}`;
/** The parts of a followed run that something stands in front of show faintly through it, so you never lose the way it goes. */
export const behind = (shared: Shared): ShaderMaterial => make(shared, {
  defines: definesFor('cable'), vertexShader: BEHIND_VERTEX, transparent: true, depthWrite: false, depthFunc: GreaterDepth, blending: NormalBlending,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  fragmentShader: `${FOLLOW} varying vec2 vUv; flat varying vec3 vCol; flat varying vec4 vRun; flat varying float vOn; void main() { gl_FragColor = vec4(vCol, vOn * vUv.y * shownAt(vRun, vUv.x)); }`,
});

const INK_VERTEX = /* glsl */ `
${STATE}
attribute float aObj;
attribute vec4 aCol;
attribute vec2 aSize; // height of the line in millimetres; 1 when it glows by itself, 2 when it is on a cable's flag
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUv;
varying vec4 vCol;
varying float vFade;
flat varying float vGlow;
flat varying float vQuiet;
uniform float uZoom;
void main() {
  vec4 s = stateOf(aObj, 0), moved = stateOf(aObj, 1);
  vec3 p = position + moved.xyz;
  vec4 at = viewMatrix * vec4(p, 1.0);
  vPos = p; vNor = normal; vUv = uv; vCol = vec4(toLinear(aCol.rgb), aCol.a);
  vGlow = aSize.y == 1.0 ? 1.0 : 0.0; vQuiet = s.x;
  // Printing too small to read would only shimmer, so it fades out.
  float px = uZoom / max(-at.z, 1.0);
  vFade = aSize.y == 2.0 ? smoothstep(0.5, 1.0, flagOf(aObj, p, normal.z)) : smoothstep(1.6, 4.2, aSize.x * px);
  gl_Position = s.z > 0.5 || vFade <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * at;
}`;
const INK_FRAGMENT = /* glsl */ `
${LIGHT}
uniform sampler2D uPrint;
uniform vec3 uQuiet;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUv;
varying vec4 vCol;
varying float vFade;
flat varying float vGlow;
flat varying float vQuiet;
void main() {
  float a = texture2D(uPrint, vUv, -0.6).r;
  if (a < 0.004) discard;
  vec3 n = normalize(vNor);
  Fall f = fallOn(vPos, n, n, 1.0);
  vec3 c = vCol.rgb * mix(f.light, vec3(1.0), vGlow);
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, mix(vec3(grey), uQuiet, 0.45), vQuiet);
  gl_FragColor = vec4(c, a * vCol.a * vFade * mix(1.0, 0.55, vQuiet));
}`;
/** Printing: port numbers, model names and label tape. */
export const ink = (shared: Shared, beams: number): ShaderMaterial => make(shared, {
  defines: definesFor('merged', beams), vertexShader: INK_VERTEX, fragmentShader: INK_FRAGMENT, transparent: true, depthWrite: false,
  blending: NormalBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
});

const PLAIN_VERTEX = /* glsl */ `
${STATE}${PLACE}
flat varying float vMark;
varying float vShown;
void main() {
  vShown = uv.y;
  vec3 p, n; float id;
  place(p, n, id);
  vec4 s = stateOf(id, 0);
  vMark = s.w;
  bool out_ = s.z > 0.5;
#ifdef MARKED
  out_ = out_ || s.w < 0.5;
  // Gear with more gear on top only shows its face from the front, so only that is outlined. (Cables have a length, gear hasn't.)
  vec4 g = stateOf(id, 2);
  if (g.y == 0.0 && (cameraPosition.z - g.x) * g.z > 0.0) p.z = g.z > 0.0 ? max(p.z, g.x) : min(p.z, g.x);
#endif
  gl_Position = out_ ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p + stateOf(id, 1).xyz, 1.0);
}`;
/** Draws only depth, for shadows. Back faces, so nothing shades its own lit side. */
export const caster = (shared: Shared, kind: Kind): ShaderMaterial => make(shared, {
  defines: definesFor(kind), vertexShader: PLAIN_VERTEX, side: BackSide, colorWrite: false, blending: NoBlending,
  fragmentShader: kind === 'cable' ? `${FADE} varying float vShown; void main() { fade(vShown); gl_FragColor = vec4(1.0); }` : 'void main() { gl_FragColor = vec4(1.0); }',
});
/** Paints each kind of mark into its own colour channel, so outlines can cross without cutting each other. */
export const CHANNEL = 'vec4 channel(float mark) { return vec4(mark < 1.5 ? 1.0 : 0.0, mark > 1.5 && mark < 2.5 ? 1.0 : 0.0, mark > 2.5 ? 1.0 : 0.0, 1.0); }';
export const SEPARATE = { transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor } as const;
/** Flat shapes of whatever is hovered, selected or not allowed, for drawing outlines round. */
export const marked = (shared: Shared, kind: Kind): ShaderMaterial => make(shared, {
  ...SEPARATE, defines: { ...definesFor(kind), MARKED: '' }, vertexShader: PLAIN_VERTEX,
  fragmentShader: `${CHANNEL} flat varying float vMark; void main() { gl_FragColor = channel(vMark); }`,
});
