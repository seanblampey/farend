// The small lights beside jacks and on the front of equipment, and the bolt that shows a port is powering something.
import { BufferAttribute, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, OneFactor, OneMinusSrcAlphaFactor, type BufferGeometry, type ShaderMaterial } from 'three';
import { deviceLight, portLight } from '../../shared/light.ts';
import { portLive } from '../../shared/live.ts';
import type { Site, SiteLive } from '../../shared/schema.ts';
import { bytes } from './geo/solid.ts';
import type { Lamp } from './geo/parts.ts';
import { make } from './materials.ts';
import { LAMP, type Theme } from './palette.ts';
import { STATE, TAME } from './shaders.ts';
import type { Shared } from './shared.ts';

const VERTEX = /* glsl */ `
${STATE}
attribute vec3 iAt;
attribute vec3 iSize; // width, height, and which way it faces
attribute float iObj;
attribute vec4 iLight;
attribute float iBolt; // 1 when the port is powering something
uniform float uZoom;
varying vec2 vAt;
varying vec3 vColor;
flat varying float vBolt;
flat varying vec2 vHalf;
flat varying float vOn;
flat varying float vSoft;
flat varying float vQuiet;
flat varying float vReach; // how far the glow spreads: the same round a bolt as round a plain light
void main() {
  vec4 s = stateOf(iObj, 0);
  vec3 p = iAt + stateOf(iObj, 1).xyz;
  vec4 mid = viewMatrix * vec4(p, 1.0);
  float px = uZoom / max(-mid.z, 1.0);
  // From across the room a lit port still has to read as a light, so it never shrinks below a pixel and a half.
  float grow = iLight.a > 0.0 ? clamp(1.7 / (iSize.y * px), 1.0, 2.3) : 1.0;
  // The bolt takes over once there are enough pixels to draw one.
  vBolt = iBolt * step(5.0, iSize.y * 2.0 * px);
  vHalf = (vBolt > 0.5 ? vec2(iSize.y * 0.78, iSize.y) : iSize.xy * 0.5) * grow;
  vSoft = max(0.7 / px, 0.05);
  vReach = iSize.y * 2.5 * grow;
  vec2 reach = vHalf + (iLight.a > 0.0 ? vReach : vSoft);
  vAt = position.xy * reach;
  vColor = toLinear(iLight.rgb); vOn = iLight.a; vQuiet = s.x;
  p += vec3(vAt.x * iSize.z, vAt.y, 0.05 * iSize.z);
  gl_Position = s.z > 0.5 || iSize.y * px < 0.35 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAGMENT = /* glsl */ `
${TAME}
uniform float uHalo;
varying vec2 vAt;
varying vec3 vColor;
flat varying float vBolt;
flat varying vec2 vHalf;
flat varying float vOn;
flat varying float vSoft;
flat varying float vQuiet;
flat varying float vReach;
// How far a spot is from the outline of a lightning bolt one unit tall, less than nothing inside.
float bolt(vec2 p) {
  vec2 v[6] = vec2[6](vec2(0.1, 0.5), vec2(-0.36, -0.08), vec2(-0.05, -0.08), vec2(-0.14, -0.5), vec2(0.36, 0.1), vec2(0.04, 0.1));
  float d = dot(p - v[0], p - v[0]), side = 1.0;
  for (int i = 0, j = 5; i < 6; j = i, i++) {
    vec2 e = v[j] - v[i], w = p - v[i];
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) side = -side;
  }
  return side * sqrt(d);
}
void main() {
  float r = min(vHalf.x, vHalf.y) * 0.7;
  float d = vBolt > 0.5 ? bolt(vAt / (vHalf.y * 2.0)) * vHalf.y * 2.0 : length(max(abs(vAt) - vHalf + r, 0.0)) - r;
  float lens = 1.0 - smoothstep(-vSoft, vSoft, d);
  float keep = 1.0 - vQuiet * 0.85;
  vec3 off = vec3(0.045, 0.052, 0.052);
  float core = smoothstep(0.0, -r, d);
  vec3 lit = vColor * (0.95 + 0.5 * core) + core * 0.12;
  vec3 c = mix(off, lit, vOn * keep) * lens;
  float halo = vOn * keep * uHalo * exp(-max(d, 0.0) / (vReach * 0.23)) * (1.0 - smoothstep(vReach * 0.48, vReach, d));
  gl_FragColor = tame(vec4(c + vColor * halo * (1.0 - lens), lens));
}`;

export const lampMaterial = (shared: Shared, halo = 0.1): ShaderMaterial => make(shared, {
  uniforms: { uHalo: { value: halo } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
  blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
});

export function lampShape(lamps: Lamp[]): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const n = lamps.length;
  g.setAttribute('iAt', new InstancedBufferAttribute(new Float32Array(lamps.flatMap((l) => l.at)), 3));
  g.setAttribute('iSize', new InstancedBufferAttribute(new Float32Array(lamps.flatMap((l) => [l.w, l.h, l.turn])), 3));
  g.setAttribute('iObj', new InstancedBufferAttribute(new Float32Array(lamps.map((l) => l.object)), 1));
  g.setAttribute('iLight', new InstancedBufferAttribute(new Uint8Array(n * 4), 4, true));
  g.setAttribute('iBolt', new InstancedBufferAttribute(new Uint8Array(n), 1));
  g.instanceCount = n;
  return g;
}

/** A port that is powering something without a link still shows its bolt, in plain white. */
const PLAIN = '#dfe8e5';

/** Every light in the picture, and what each one belongs to. */
export type Lights = { shape: BufferGeometry; list: Lamp[] };
/** Sets every light to what the network says. */
export function shine({ shape, list }: Lights, site: Site, live: SiteLive | null, theme: Theme): void {
  const color = shape.getAttribute('iLight');
  const bolt = shape.getAttribute('iBolt');
  list.forEach((l, i) => {
    const { light } = l.portId ? portLight(site, live, l.deviceId, l.portId) : deviceLight(site, live, l.deviceId);
    const powering = !!live && !!l.portId && portLive(site, live, l.deviceId, l.portId).powering;
    bolt.setX(i, powering ? 1 : 0);
    if (light === 'off' && !powering) color.setXYZW(i, 0, 0, 0, 0);
    else { const [r, g, b] = bytes(light === 'off' ? PLAIN : LAMP[theme][light]); color.setXYZW(i, r / 255, g / 255, b / 255, 1); }
  });
  color.needsUpdate = true;
  bolt.needsUpdate = true;
}
