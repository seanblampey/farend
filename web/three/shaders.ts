// The graphics-card side of the picture: how light falls on things, and the fine surface patterns.

/** Looks up what objects.ts says about the object a corner belongs to. */
export const STATE = /* glsl */ `
uniform highp sampler2D uState;
vec4 stateOf(float id, int part) {
  int i = int(id + 0.5);
  return texelFetch(uState, ivec2((i & 255) * 3 + part, i >> 8), 0);
}
uniform float uFlags;
// How far the flag at this spot, facing the room (1) or the wall (-1), is unfolded. The ones on cables that have gone quiet would
// only hide the cable being followed, and from behind there is nothing to read.
float flagOf(float id, vec3 at, float facing) {
  vec3 to = cameraPosition - at;
  return uFlags * (1.0 - stateOf(id, 0).x) * smoothstep(0.05, 0.25, facing * to.z / length(to));
}
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
`;

/**
 * For anything drawn on the lights-off sheet, which can hold any number at all. Some graphics chips now and then work out an
 * impossible one for a single dot, and the light spilling out round things would spread that into a coloured blotch.
 */
export const TAME = 'vec4 tame(vec4 c) { return clamp(c, 0.0, 8.0); }';

/** Puts a corner where it belongs, for merged meshes and for repeated parts alike. */
export const PLACE = /* glsl */ `
#ifdef REPEATED
attribute vec3 iAt;
attribute vec4 iTurn; // faces the room or the wall, right way up or upside down, width, height
attribute float iObj;
attribute vec4 iTint;
#else
attribute float aObj;
#endif
void place(out vec3 p, out vec3 n, out float id) {
#ifdef REPEATED
  p = vec3(position.xy * iTurn.zw, position.z);
#ifdef FLAG
  float open = flagOf(iObj, iAt, iTurn.x);
  p *= vec3(step(0.001, open), smoothstep(0.0, 0.7, open), step(0.001, open));
#endif
  n = normal;
  p.xy *= iTurn.y; n.xy *= iTurn.y;
  p.xz *= iTurn.x; n.xz *= iTurn.x;
  p += iAt;
  id = iObj;
#else
  p = position; n = normal; id = aObj;
#endif
}
`;

/** Daylight from a window plus the glow of a pale room, each made of a few beams that cast soft shadows. */
export const LIGHT = /* glsl */ `
uniform sampler2DShadow uShadows;
uniform vec3 uBeamWay[BEAMS];
uniform vec3 uBeam[BEAMS];
uniform mat4 uBeamMap[BEAMS];
uniform vec3 uBounce;
uniform vec3 uFill;
uniform float uSkin;
uniform vec3 uBeside;
struct Fall { vec3 light; float open; float shine; };
// Every beam leaves a sharp shadow, and even a few hundred of them add up to fine lines. While a still picture settles, each dot
// looks for its shadows a little to one side, somewhere different every time, which takes the lines out.
vec3 besideIt(vec3 p) {
  vec2 own = 52.9829189 * fract(vec2(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)), dot(gl_FragCoord.xy, vec2(0.00583715, -0.06711056)) + 0.61));
  vec2 at = fract(uBeside.xy + own);
  vec3 off = (dFdx(p) * cos(at.y * 6.2831853) + dFdy(p) * sin(at.y * 6.2831853)) * sqrt(at.x) * uBeside.z;
  return off * min(1.0, 14.0 / max(length(off), 0.001));
}
Fall fallOn(vec3 p, vec3 n, vec3 r, float rough) {
  Fall f = Fall(vec3(0.0), 0.0, 0.0);
  float sharp = mix(26.0, 3.0, rough);
  float all = 1e-4, seen = 0.0, cover = 1e-4;
  vec3 q = p + n * uSkin + besideIt(p);
  for (int i = 0; i < BEAMS; i++) {
    vec3 d = uBeamWay[i];
    float facing = dot(n, d);
    float glint = exp(sharp * (dot(r, d) - 1.0));
    if (facing <= 0.0 && glint < 0.02) continue;
    float lit = textureLod(uShadows, (uBeamMap[i] * vec4(q, 1.0)).xyz, 0.0);
    float a = max(facing, 0.0);
    f.light += uBeam[i] * (a * lit);
    cover += a; f.open += a * lit;
    all += glint; seen += glint * lit;
  }
  f.open /= cover;
  f.shine = seen / all;
  // Light bounced off the floor, and a gentle fill from behind the viewer for looking round the back.
  f.light += (uBounce * (0.6 - 0.4 * n.y) + uFill * max(dot(n, normalize(cameraPosition - p)), 0.0)) * (0.25 + 0.75 * f.open);
  return f;
}
`;

/** What shiny things reflect: pale walls, a brighter ceiling, a darker floor and one big soft window. */
export const ROOM_SHINE = /* glsl */ `
uniform vec3 uGlass;
uniform vec3 uCeiling;
uniform vec3 uGround;
uniform mat3 uWindow;
vec3 roomAt(vec3 r, float rough) {
  float up = r.y * 0.5 + 0.5;
  float blur = 0.16 + rough * 0.4;
  vec3 c = mix(uGround, uCeiling, smoothstep(0.42 - blur, 0.5 + blur, up));
  vec3 w = r * uWindow;
  vec2 at = w.xy / max(w.z, 0.05);
  float soft = 0.05 + rough * 0.95;
  vec2 pane = smoothstep(vec2(0.42, 0.62) + soft, vec2(0.42, 0.62) - soft * 0.6, abs(at));
  float bars = 1.0 - 0.7 * (1.0 - smoothstep(0.02, 0.05 + soft, min(abs(at.x), abs(at.y - 0.12)))) * (1.0 - smoothstep(0.05, 0.3, rough));
  return c + uGlass * pane.x * pane.y * bars * step(0.0, w.z) * mix(1.0, 0.42, rough);
}
vec3 shineOf(vec3 base, float metal, float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a + r.zw;
  return mix(vec3(0.04), base, metal) * ab.x + ab.y;
}
// Keeps colours true and only rolls off what would burn out.
vec3 develop(vec3 c) {
  float m = max(c.r, max(c.g, c.b));
  float k = m < 0.72 ? 1.0 : (0.72 + 0.28 * (1.0 - exp(-(m - 0.72) / 0.28))) / m;
  return c * k;
}
`;

/** Patterns worked out per pixel, fading to their average before they get too fine to draw. */
export const PATTERNS = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float holesAt(vec2 p, float pitch, float r, float w) {
  vec2 s = vec2(pitch, pitch * 1.7320508);
  vec2 a = mod(p, s) - s * 0.5, b = mod(p + s * 0.5, s) - s * 0.5;
  float d = sqrt(min(dot(a, a), dot(b, b)));
  float sharp = 1.0 - smoothstep(r - w, r + w, d);
  return mix(sharp, 6.2831853 * r * r / (s.x * s.y), smoothstep(pitch * 0.3, pitch * 0.8, w));
}
float slotsAt(vec2 p, vec2 pitch, vec2 slot, float w) {
  vec2 q = abs(mod(p, pitch) - pitch * 0.5) - (slot * 0.5 - slot.x * 0.5);
  float d = length(max(q, 0.0)) - slot.x * 0.5;
  float sharp = 1.0 - smoothstep(-w, w, d);
  return mix(sharp, slot.x * slot.y / (pitch.x * pitch.y), smoothstep(pitch.x * 0.3, pitch.x * 0.8, w));
}
// Changes the surface in place. 'at' is the spot on it in millimetres, 'w' how much of it one pixel covers.
void dress(int pattern, vec2 at, vec2 seen, float w, inout vec3 base, inout float rough, inout float metal, inout float open, inout vec3 n) {
  if (pattern == 1 || pattern == 9) {
    float pitch = pattern == 1 ? 3.4 : 2.2, r = pattern == 1 ? 1.35 : 0.62;
    float top = holesAt(at, pitch, r, w), under = holesAt(at + seen * 1.1, pitch, r, w);
    base *= mix(1.0, 0.1 + 0.25 * (1.0 - under), top); open *= mix(1.0, 0.5, top); rough = mix(rough, 0.9, top);
  } else if (pattern == 2) {
    vec2 q = vec2(at.y, at.x);
    float top = slotsAt(q, vec2(5.4, 34.0), vec2(2.5, 30.0), w), under = slotsAt(q + seen.yx * 1.6, vec2(5.4, 34.0), vec2(2.5, 30.0), w);
    base *= mix(1.0, 0.08 + 0.3 * (1.0 - under), top); open *= mix(1.0, 0.5, top); rough = mix(rough, 0.9, top);
  } else if (pattern == 3) {
    // Powder coat: a soft orange-peel surface you only notice close up.
    float near = 1.0 - smoothstep(0.1, 0.45, w);
    if (near > 0.0) {
      vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * at * 1.7;
      vec2 bump = vec2(noise(q) - noise(q + vec2(0.35, 0.0)), noise(q) - noise(q + vec2(0.0, 0.35)));
      q = mat2(0.6, 0.8, -0.8, 0.6) * at * 3.9 + 17.0;
      bump += 0.5 * vec2(noise(q) - noise(q + vec2(0.35, 0.0)), noise(q) - noise(q + vec2(0.0, 0.35)));
      vec3 side = normalize(abs(n.y) > 0.9 ? cross(n, vec3(1, 0, 0)) : cross(n, vec3(0, 1, 0)));
      n = normalize(n + (side * bump.x + cross(n, side) * bump.y) * 0.085 * near);
    }
  } else if (pattern == 4) {
    float near = 1.0 - smoothstep(0.25, 1.4, w);
    float streak = noise(vec2(at.x * 0.05, at.y * 7.0)) + noise(vec2(at.x * 0.11 + 9.0, at.y * 17.0)) - 1.0;
    base *= 1.0 + streak * 0.07 * near; rough += streak * 0.09 * near;
  } else if (pattern == 5) {
    float hair = noise(vec2(at.x * 2.3, at.y * 0.12)) * 0.6 + noise(vec2(at.x * 6.1, at.y * 0.2)) * 0.4;
    base *= mix(0.55 + hair * 1.1, 1.0, smoothstep(0.4, 1.6, w));
  } else if (pattern == 7) {
    float rings = noise(vec2(at.x * 0.006, at.y * 0.16 + noise(at * vec2(0.004, 0.05)) * 3.0));
    float grain = noise(vec2(at.x * 0.05, at.y * 2.6));
    base *= vec3(0.93, 0.9, 0.86) + vec3(0.12, 0.13, 0.15) * rings + 0.05 * (grain - 0.5) * (1.0 - smoothstep(0.4, 2.0, w));
  } else if (pattern == 11) {
    // Rings round a jacket that nobody has said the colour of. 'at.x' runs along the cable.
    float from = abs(fract(at.x / 22.0) - 0.5) * 22.0;
    base *= mix(1.0, 0.42, mix(1.0 - smoothstep(2.1 - w, 2.1 + w, from), 0.19, smoothstep(1.1, 2.6, w)));
  }
}
`;
