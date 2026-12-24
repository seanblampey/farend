// What shows when the lights go off: equipment as clear glass with fine lit edges, words and jacks picked out, and light
// running down every cable the way the internet really travels. All of it is added up on black, so everything shows through.
import { AddEquation, BufferAttribute, CustomBlending, OneFactor, InstancedBufferAttribute, InstancedBufferGeometry, Color, type IUniform, type ShaderMaterial } from 'three';
import { partEdges, type Copy, type PartName } from './geo/parts.ts';
import { FOLLOW, definesFor, make, type Kind } from './materials.ts';
import { JACKET_YELLOW, NIGHT } from './palette.ts';
import { PLACE, STATE, TAME } from './shaders.ts';
import type { Shared } from './shared.ts';
import { clamp } from './vec.ts';

/** Light travels this fast (millimetres a second), in streaks this far apart and this long. */
export const STREAK = { speed: 300, apart: 460, tail: 95 };

const luminous = /* glsl */ `
// The colour a jacket glows in. Black and grey ones have no colour of their own, so they glow a pale neutral.
vec3 glowOf(vec3 c) {
  float most = max(c.r, max(c.g, c.b)), least = min(c.r, min(c.g, c.b));
  float colourful = smoothstep(0.3, 0.6, (most - least) / max(most, 0.001));
  return mix(vec3(0.5, 0.6, 0.58), mix(c / max(most, 0.001), vec3(1.0), 0.1), colourful);
}
`;
const nearer = /* glsl */ `
uniform float uFocus; // how far away the middle of the view is
// Things further back are fainter, which keeps the glass easy to read.
float nearness(float depth) { return mix(1.0, 0.34, smoothstep(uFocus - 420.0, uFocus + 900.0, depth)); }
`;

/** Everything adds up. Alpha keeps count of how much of the light comes from things that really shine, which is what spills into the air. */
const add = (shared: Shared, uniforms: Record<string, IUniform>, p: Parameters<typeof make>[1]): ShaderMaterial =>
  make(shared, { ...p, uniforms, transparent: true, depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor });
const BRIGHT = 'const vec3 BRIGHT = vec3(0.2126, 0.7152, 0.0722);';

const GLASS_VERTEX = /* glsl */ `
${STATE}${PLACE}${nearer}
attribute vec4 aCol;
attribute vec4 aMat;
varying vec3 vPos;
varying vec3 vNor;
flat varying vec4 vGlass; // colour, strength
flat varying float vTinted;
flat varying float vYellow;
void main() {
  vec3 p, n; float id;
  place(p, n, id);
  vec4 s = stateOf(id, 0), moved = stateOf(id, 1);
  p += moved.xyz;
  vPos = p; vNor = n;
  vec4 at = viewMatrix * vec4(p, 1.0);
  vGlass = vec4(1.0, 1.0, 1.0, aMat.w / 255.0 * s.y * nearness(-at.z));
  vTinted = 0.0;
  vYellow = moved.w;
#ifdef REPEATED
  if (aMat.z == 8.0) { vGlass.rgb = toLinear(iTint.rgb); vTinted = 1.0; }
#endif
  gl_Position = s.z > 0.5 || vGlass.a <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * at;
}`;
const GLASS_FRAGMENT = /* glsl */ `
${luminous}${TAME}
uniform vec3 uTone;
uniform vec3 uYellow;
varying vec3 vPos;
varying vec3 vNor;
flat varying vec4 vGlass;
flat varying float vTinted;
flat varying float vYellow;
void main() {
  float nv = abs(dot(normalize(vNor), normalize(cameraPosition - vPos)));
  float rim = pow(max(1.0 - nv, 0.0), 3.0);
  vec3 c = vTinted > 0.5 ? mix(glowOf(vGlass.rgb), uYellow, vYellow) * (0.1 + 0.3 * rim) : uTone * (0.011 + 0.075 * rim);
  gl_FragColor = tame(vec4(c * vGlass.a, 0.0));
}`;

const CABLE_VERTEX = /* glsl */ `
${STATE}${PLACE}${nearer}
attribute vec4 aCol;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUv;
flat varying vec3 vCol;
flat varying vec4 vRun;
flat varying vec2 vShow; // brightness, on the followed run
void main() {
  vec3 p, n; float id;
  place(p, n, id);
  vec4 s = stateOf(id, 0), moved = stateOf(id, 1);
  vRun = stateOf(id, 2);
  vPos = p; vNor = n; vUv = uv; vCol = toLinear(aCol.rgb);
  vec4 at = viewMatrix * vec4(p, 1.0);
  vShow = vec2(s.y * nearness(-at.z), moved.w);
  gl_Position = s.z > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * at;
}`;
const CABLE_FRAGMENT = /* glsl */ `
${luminous}${TAME}${FOLLOW}${BRIGHT}
uniform float uTime;
uniform vec3 uYellow;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUv;
flat varying vec3 vCol;
flat varying vec4 vRun;
flat varying vec2 vShow;
void main() {
  float nv = abs(dot(normalize(vNor), normalize(cameraPosition - vPos)));
  float core = 0.25 + 0.75 * nv;
  float on = vShow.y * shownAt(vRun, vUv.x);
  vec3 c = mix(glowOf(vCol), uYellow, on);
  float line = mix(0.26, 0.95, on);
  float streak = 0.0;
  if (vRun.w != 0.0) {
    // How far this spot is from where the internet comes in.
    float far = abs(vRun.w) - 1.0 + (vRun.w > 0.0 ? vUv.x : vRun.y - vUv.x);
    float behind = mod(uTime * ${STREAK.speed.toFixed(1)} - far, ${STREAK.apart.toFixed(1)});
    float soft = max(fwidth(vUv.x) * 1.5, 5.0);
    streak = exp(-behind / ${STREAK.tail.toFixed(1)}) * smoothstep(0.0, soft, behind);
  }
  vec3 light = c * line + mix(c, vec3(1.0), 0.5 * streak) * streak * mix(1.1, 1.3, on);
  light *= core * vUv.y * vShow.x;
  gl_FragColor = tame(vec4(light, dot(light, BRIGHT)));
}`;

/**
 * How strongly edges are lit when a millimetre is this many pixels. They are one pixel wide however small the racks look, and
 * the edges of units that touch add up, so without this they would drown the light in the cables on a phone.
 */
export const edgeLight = (px: number): number => clamp(0.05 + 1.5 * px, 0.25, 1);

const EDGE_VERTEX = /* glsl */ `
${STATE}${nearer}
attribute vec3 iFrom;
attribute vec3 iTo;
attribute vec2 iEdge; // object, strength
uniform vec2 uSize;
uniform float uThick;
flat varying float vOn;
void main() {
  vec4 s = stateOf(iEdge.x, 0);
  vec3 moved = stateOf(iEdge.x, 1).xyz;
  vec4 a = viewMatrix * vec4(iFrom + moved, 1.0), b = viewMatrix * vec4(iTo + moved, 1.0);
  const float near = -4.0;
  bool gone = s.z > 0.5 || (a.z > near && b.z > near);
  if (a.z > near) a = mix(b, a, (near - b.z) / (a.z - b.z)); else if (b.z > near) b = mix(a, b, (near - a.z) / (b.z - a.z));
  vec4 p = projectionMatrix * a, q = projectionMatrix * b;
  vec2 way = (q.xy / q.w - p.xy / p.w) * uSize;
  float size = length(way);
  way = size > 0.001 ? way / size : vec2(1.0, 0.0);
  vec4 at = position.x < 0.5 ? p : q;
  // Tiny edges on far-off things would only sparkle.
  vOn = iEdge.y * s.y * nearness(-mix(a.z, b.z, position.x)) * smoothstep(1.5, 7.0, size * 0.5);
  at.xy += vec2(-way.y, way.x) * position.y * uThick / uSize * at.w;
  gl_Position = gone || vOn <= 0.003 ? vec4(2.0, 2.0, 2.0, 1.0) : at;
}`;
const EDGE_FRAGMENT = /* glsl */ `
uniform vec3 uEdge;
uniform float uFine;
flat varying float vOn;
void main() { gl_FragColor = vec4(uEdge * vOn * 0.62 * uFine, 0.0); }`;

const WORDS_VERTEX = /* glsl */ `
${STATE}${nearer}
attribute float aObj;
attribute vec4 aCol;
attribute vec2 aSize;
varying vec2 vUv;
flat varying float vOn;
uniform float uZoom;
void main() {
  vec4 s = stateOf(aObj, 0);
  vec4 at = viewMatrix * vec4(position + stateOf(aObj, 1).xyz, 1.0);
  vUv = uv;
  float px = uZoom / max(-at.z, 1.0);
  float dark = 1.0 - step(0.35, dot(aCol.rgb, vec3(0.333)));
  // Words on label tape stay bright; everything else printed on the equipment steps back.
  float seen = aSize.y == 2.0 ? smoothstep(0.5, 1.0, flagOf(aObj, position, normal.z)) : smoothstep(1.6, 4.2, aSize.x * px);
  vOn = seen * s.y * nearness(-at.z) * mix(0.34, 0.95, dark) * aCol.a;
  gl_Position = s.z > 0.5 || vOn <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * at;
}`;
const WORDS_FRAGMENT = /* glsl */ `
uniform sampler2D uPrint;
uniform vec3 uEdge;
varying vec2 vUv;
flat varying float vOn;
void main() { gl_FragColor = vec4(uEdge * texture2D(uPrint, vUv, -0.6).r * vOn, 0.0); }`;

export type Night = { glass: Record<Kind, ShaderMaterial>; edges: ShaderMaterial; words: ShaderMaterial; uniforms: Record<'uFocus' | 'uThick' | 'uFine', { value: number }> };
export function nightLook(shared: Shared): Night {
  const uniforms = {
    uFocus: { value: 3000 }, uThick: { value: 1 }, uFine: { value: 1 }, uTone: { value: new Color(NIGHT.glass) }, uEdge: { value: new Color(NIGHT.edge) }, uYellow: { value: new Color(JACKET_YELLOW) },
  };
  const glass = (kind: Kind): ShaderMaterial => add(shared, uniforms, { defines: definesFor(kind), vertexShader: GLASS_VERTEX, fragmentShader: GLASS_FRAGMENT });
  return {
    glass: {
      merged: glass('merged'), repeated: glass('repeated'), flag: glass('flag'),
      cable: add(shared, uniforms, { defines: definesFor('cable'), vertexShader: CABLE_VERTEX, fragmentShader: CABLE_FRAGMENT }),
    },
    edges: add(shared, uniforms, { vertexShader: EDGE_VERTEX, fragmentShader: EDGE_FRAGMENT }),
    words: add(shared, uniforms, { vertexShader: WORDS_VERTEX, fragmentShader: WORDS_FRAGMENT }),
    uniforms,
  };
}

/** Every lit edge as a thin flat strip that always faces the camera. `lines` holds start, end, object and strength, eight numbers each. */
export function edgeMesh(lines: number[], copies: Map<PartName, Copy[]>): InstancedBufferGeometry {
  const all = [...lines];
  for (const [name, list] of copies) {
    const own = name.startsWith('jack:') ? partEdges(name) : [];
    for (const c of list) for (let i = 0; i < own.length; i += 8) {
      const put = (k: number): number[] => {
        const f = c.flip ? -1 : 1;
        return [c.at[0] + own[i + k] * c.sx * f * c.turn, c.at[1] + own[i + k + 1] * c.sy * f, c.at[2] + own[i + k + 2] * c.turn];
      };
      all.push(...put(0), ...put(3), c.object, own[i + 7]);
    }
  }
  const n = all.length / 8;
  const [from, to, edge] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 2)];
  for (let i = 0; i < n; i++) for (let k = 0; k < 8; k++) if (k < 3) from[i * 3 + k] = all[i * 8 + k]; else if (k < 6) to[i * 3 + k - 3] = all[i * 8 + k]; else edge[i * 2 + k - 6] = all[i * 8 + k];
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('iFrom', new InstancedBufferAttribute(from, 3));
  g.setAttribute('iTo', new InstancedBufferAttribute(to, 3));
  g.setAttribute('iEdge', new InstancedBufferAttribute(edge, 2));
  g.instanceCount = n;
  return g;
}
