// Plants: a few hundred to ~1500 instanced, camera-facing sprites standing on the ground plane.
//
// Cheap on purpose: one instanced draw, 6 vertices per plant, shapes are procedural (no textures,
// no geometry), wind is a vertex-shader sway, and the lighting comes from the same sky tables as
// everything else. Instances are sorted far to near once, because the camera only rotates.
//
// Types: 0 grass tuft, 1 shrub, 2 broadleaf tree, 3 conifer, 4 cactus, 5 dry tuft, 6 flowering
//        meadow tuft, 7 rock, 8 palm, 9 acacia (flat-topped tree)
//        10 Christmas tree (lit, may float on the sea), 11 its reflection in the water

import { ATMOS_COMMON } from './glsl-atmosphere.js';
import { SKY_LOOKUP, DISPLAY_FNS, CONSTS_LOOKUP } from './glsl-scene.js';

export const VERT_PLANTS = `#version 300 es
${ATMOS_COMMON}
${SKY_LOOKUP}
${DISPLAY_FNS}
${CONSTS_LOOKUP}
in vec4 aInst;        // x east (m), z north (m), height (m), type
in vec2 aSeed;        // random 0..1, variant 0..1
uniform sampler2D uAdapt;
uniform mat3 uCam;    // camera -> world (columns right, up, forward)
uniform vec2 uTan;
uniform vec3 uSunDir;
uniform float uEyeM;
uniform float uTime;
uniform vec2 uWind;   // km/s at cloud height (east, north)
uniform float uKey, uBoost, uWet, uFogDens;
uniform float uOcean;   // 1 when the landscape is the sea: the Christmas tree floats and bobs
uniform vec2 uResPx;   // canvas size, px (the sprite's pixel size gives the edge softness on a GPU without derivatives)
out float vAA;
out vec4 vInst;
out vec2 vUv;
out vec2 vSeed;
out vec3 vSunL, vAmbL, vHaze;
out vec2 vSunSide;
out float vFog, vExpo;

// the quad's six corners by vertex number (two triangles)
vec2 cornerOf(int i) {
  if (i == 0 || i == 3) return vec2(0.0, 0.0);
  if (i == 1) return vec2(1.0, 0.0);
  if (i == 2 || i == 4) return vec2(1.0, 1.0);
  return vec2(0.0, 1.0);
}

float aspectOf(int t) {
  if (t == 0 || t == 5 || t == 6) return 1.1;
  if (t == 1) return 1.3;
  if (t == 2) return 0.95;
  if (t == 3) return 0.55;
  if (t == 4) return 0.8;
  if (t == 7) return 1.5;
  if (t == 8) return 1.0;
  if (t == 12) return 1.271;                            // nativity (512 x 403 of data/xmas.png)
  if (t == 13) return 2.124;                            // wise men on camels (960 x 452)
  if (t == 14) return 1.996;                            // ... on a boat (the same, lifted by 0.06 of the height, its feet inside a hull 0.23 high)
  if (t == 15) return 0.5;                              // the Christmas star over the sea
  if (t == 16) return 1.3;                              // a sheep
  if (t >= 10) return 0.62;                             // Christmas tree
  return 1.6;                                           // acacia
}
// how much of the plant moves in the wind (grass much, trunks barely)
float flexOf(int t) {
  if (t == 0 || t == 5 || t == 6) return 1.0;
  if (t == 1) return 0.45;
  if (t == 8) return 0.55;
  if (t == 2 || t == 9) return 0.32;
  if (t == 3) return 0.16;
  return 0.0;
}

void main() {
  vec2 c = cornerOf(gl_VertexID);
  int type = int(aInst.w + 0.5);
  vec2 wv = vec2(0.0);                                  // a sheep's slow wander (a loop of a few metres, at about a third of a metre a second) and which way it is going
  vec2 wo = vec2(0.0);
  if (type == 16) {
    float ph = aSeed.x * 6.2832, sp = 0.05 + 0.04 * aSeed.y;
    wo = 4.0 * vec2(sin(uTime * sp + ph), cos(uTime * sp * 0.8 + ph * 1.7));
    wv = 4.0 * vec2(cos(uTime * sp + ph) * sp, -sin(uTime * sp * 0.8 + ph * 1.7) * sp * 0.8);
  }
  vec3 base = vec3(aInst.x + wo.x, -uEyeM + (type >= 10 ? uOcean * 0.10 * sin(uTime * 0.8 + 1.3) : 0.0), aInst.y + wo.y);
  float dist = max(length(base.xz), 0.5);
  vec3 dh = vec3(base.x, 0.0, base.z) / dist;
  vec3 right = vec3(dh.z, 0.0, -dh.x);                  // billboards turn about the vertical axis only
  float h = aInst.z, w = h * aspectOf(type);

  // wind: steady lean + gusts + a per-plant flutter; rain weighs everything down a little
  float spd = length(uWind) * 500.0;                    // surface m/s (cloud-level wind is ~2x)
  vec2 wd = uWind / max(length(uWind), 1e-6);
  float gust = 0.55 + 0.45 * sin(uTime * 0.6 + aInst.x * 0.05 + aInst.y * 0.07);
  float flutter = 0.65 + 0.35 * sin(uTime * (2.2 + aSeed.x * 1.6) + aSeed.x * 40.0 + aInst.x * 0.31);
  float amp = (0.14 + 0.08 * spd * gust + 0.05 * uWet) * flexOf(type);
  float along = dot(wd, vec2(right.x, right.z));       // wind direction as seen across the screen
  float lean = amp * h * (0.45 * flutter + 0.55 * along * gust + 0.25) * c.y * c.y;

  // cull whole plants, never single corners: a quad with some corners behind the camera projects to a smear
  vec3 cb = transpose(uCam) * base;                       // base centre in camera space
  vec3 ct = transpose(uCam) * (base + vec3(0.0, h, 0.0));
  float zmin = min(cb.z, ct.z);
  float halfW = 0.5 * w + amp * h;
  if (zmin < 2.0 || abs(cb.x / (cb.z * uTan.x)) - halfW / (cb.z * uTan.x) > 1.0) { gl_Position = vec4(3.0, 3.0, 3.0, 1.0); vUv = vec2(0.0); return; }

  vec3 P = base + right * ((c.x - 0.5) * w + lean) + vec3(0.0, c.y * h - abs(lean) * 0.18 * c.y + (type == 16 ? 0.03 * h * abs(sin(uTime * 3.0 + aSeed.x * 40.0)) : 0.0), 0.0);
  if (type == 11) P.y = base.y - c.y * h * 0.85;          // reflection: the same sprite hanging below the water line
  vec3 cam = transpose(uCam) * P;
  cam.z = max(cam.z, 0.5);
  vec2 ndc = vec2(cam.x / (cam.z * uTan.x), cam.y / (cam.z * uTan.y));
  gl_Position = vec4(ndc, 0.0, 1.0);

  vAA = 0.9 * max(cam.z * uTan.x / max(w, 1e-3) * 2.0 / uResPx.x, cam.z * uTan.y / max(h, 1e-3) * 2.0 / uResPx.y);   // 0.9 / the sprite's size in px (what fwidth gives)
  vUv = (type == 16 && dot(wv, vec2(right.x, right.z)) < 0.0) ? vec2(1.0 - c.x, c.y) : c;      // a sheep looks the way it walks
  vInst = aInst;
  vSeed = aSeed;

  // light arriving at the plant, in cd/m^2-per-steradian-ish units like the terrain uses
  vAmbL = constAt(1.0);                                 // (worked out once a frame, not at every vertex: FRAG_CONSTS)
  vSunL = constAt(2.0) + constAt(3.0);                  // moonlight picks out plants at night
  vHaze = hazeAt(atan(dh.x, dh.z));
  vec3 sc = transpose(uCam) * uSunDir;                  // sun in camera space: x across the screen, z in front
  vSunSide = sc.xz;
  vFog = 1.0 - exp(-dist * uFogDens);
  vExpo = calcExpo(exp(adaptLog(uAdapt)), uKey, uBoost);
}`;

export const FRAG_PLANTS = `#version 300 es
precision highp float;
${DISPLAY_FNS}
in float vAA;
in vec4 vInst;
in vec2 vUv;
in vec2 vSeed;
in vec3 vSunL, vAmbL, vHaze;
in vec2 vSunSide;
in float vFog, vExpo;
uniform vec3 uLeaf, uConifer, uGrass, uDry, uRock;
uniform float uSnowCover, uWet, uTime, uOcean, uRime, uLeafCover, uSand, uLights;
uniform sampler2D uXmas;                                // the yard-cutout nativity and wise men (tools/bake-xmas.py)
out vec4 oColor;

float hh(float a, float b) { return fract(sin(a * 127.1 + b * 311.7) * 43758.5453); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i.x, i.y), hh(i.x + 1.0, i.y), f.x), mix(hh(i.x, i.y + 1.0), hh(i.x + 1.0, i.y + 1.0), f.x), f.y);
}
float cover(float d, float aa) { return smoothstep(aa, -aa, d); }

vec3 bulbColor(int k) {
  if (k == 0) return vec3(1.0, 0.12, 0.10);
  if (k == 1) return vec3(1.0, 0.78, 0.15);
  if (k == 2) return vec3(0.15, 0.45, 1.0);
  if (k == 3) return vec3(0.15, 1.0, 0.35);
  return vec3(1.0, 0.30, 0.75);
}

// one tapering, leaning blade
float blade(vec2 uv, float bx, float lean, float hgt, float wid, float aa) {
  float x = bx + lean * uv.y * uv.y;
  float w = wid * (1.0 - uv.y / hgt);
  if (uv.y > hgt || w <= 0.0) return 0.0;
  return smoothstep(w + aa, max(w - aa, 0.0), abs(uv.x - x));
}
float tuft(vec2 uv, float seed, float aa, int n, float wid) {
  float a = 0.0;
  for (int k = 0; k < 8; k++) {
    if (k >= n) break;
    float fk = float(k);
    float bx = 0.12 + 0.76 * hh(seed, fk);
    float lean = (hh(seed, fk + 9.0) - 0.5) * 0.7;
    float hgt = 0.5 + 0.5 * hh(seed, fk + 17.0);
    a = max(a, blade(uv, bx, lean, hgt, wid, aa));
  }
  return a;
}
float segCover(vec2 p, vec2 a, vec2 b, float w, float aa) {
  vec2 pa = p - a, ba = b - a;
  float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return cover(length(pa - ba * t) - w * (1.0 - 0.7 * t), aa);
}
// A leafless broadleaf: forked branches fanning out of the trunk top (not stripes), each with two twigs near its end.
float bareBranches(vec2 uv, float seed, float aa) {
  float r = 0.0;
#ifdef WOBBLY_ES2
  const int N = 5;
#else
  const int N = 7;
#endif
  for (int k = 0; k < N; k++) {
    float fk = float(k);
    float an = (fk - 0.5 * float(N - 1)) * (2.2 / float(N)) + (hh(seed, fk) - 0.5) * 0.25;
    vec2 a = vec2(0.5, 0.40 + 0.05 * hh(seed, fk + 3.0));   // the limbs reach out to the edge of the crown (x 0.11-0.89, up to y 0.98)
    vec2 d = vec2(sin(an), cos(an));
    float len = 0.62 - 0.25 * abs(an) + 0.08 * hh(seed, fk + 7.0);
    vec2 b = a + d * len;
    r = max(r, segCover(uv, a, b, 0.018, aa * 1.5));
    vec2 m = a + d * len * 0.5;
    for (int j = 0; j < 2; j++) {
      float sg = j == 0 ? -1.0 : 1.0;
      float an2 = an + sg * (0.55 + 0.3 * hh(seed, fk + 11.0 + float(j)));
      r = max(r, segCover(uv, m, m + vec2(sin(an2), cos(an2)) * len * 0.55, 0.010, aa * 1.5));
    }
  }
  return r;
}
float ell(vec2 p, vec2 c, vec2 r, float aa) { return cover(length((p - c) / r) - 1.0, aa); }
// A camel (head to the left) in the sprite's own height units, p measured from its feet. Returns the coverage; the robe colours are set below.
float camel(vec2 p, float k, float aa) {
  float sw = 0.012 * sin(uTime * 1.3 + k * 2.0);
  float c = ell(p, vec2(0.0, 0.34), vec2(0.27, 0.10), aa);
  c = max(c, ell(p, vec2(0.03, 0.45), vec2(0.085, 0.07), aa));
  c = max(c, segCover(p, vec2(-0.20, 0.38), vec2(-0.33, 0.60), 0.045, aa));
  c = max(c, ell(p, vec2(-0.39, 0.62), vec2(0.075, 0.035), aa));
  c = max(c, segCover(p, vec2(-0.17 + sw, 0.28), vec2(-0.18 - sw, 0.0), 0.022, aa));
  c = max(c, segCover(p, vec2(-0.10 - sw, 0.28), vec2(-0.11 + sw, 0.0), 0.022, aa));
  c = max(c, segCover(p, vec2(0.11 - sw, 0.28), vec2(0.12 + sw, 0.0), 0.022, aa));
  c = max(c, segCover(p, vec2(0.19 + sw, 0.28), vec2(0.20 - sw, 0.0), 0.022, aa));
  return c;
}
// Three wise men on camels, walking left. y0 lifts them onto a boat's deck. Returns the colour and glow too.
float caravan(vec2 uv, float y0, float aa, out vec3 rgb, out vec3 glow) {
  float cov = 0.0;
  rgb = vec3(0.0); glow = vec3(0.0);
  float yy = (uv.y - y0) / (1.0 - y0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float cx = 0.2 + 0.3 * fi;
    vec2 p = vec2((uv.x - cx) * 2.6, yy) * vec2(1.0, 1.0);
    p.y = yy * 0.98;
    float cm = camel(p, fi, aa * 2.6);
    vec3 robe = i == 0 ? vec3(0.55, 0.06, 0.08) : (i == 1 ? vec3(0.08, 0.16, 0.55) : vec3(0.35, 0.12, 0.50));
    float body = ell(p, vec2(0.02, 0.62), vec2(0.065, 0.11), aa * 2.6);
    float head = ell(p, vec2(0.02, 0.77), vec2(0.04, 0.045), aa * 2.6);
    float crown = cover(abs(p.x - 0.02) - 0.045, aa * 2.6) * step(0.805, p.y) * step(p.y, 0.855);
    float gift = cover(max(abs(p.x + 0.07) - 0.035, abs(p.y - 0.64) - 0.035), aa * 2.6);
    rgb = mix(rgb, vec3(0.22, 0.15, 0.08), cm);
    rgb = mix(rgb, robe, body);
    rgb = mix(rgb, vec3(0.55, 0.38, 0.26), head);
    rgb = mix(rgb, vec3(0.95, 0.72, 0.2), max(crown, gift));
    glow += vec3(0.5, 0.36, 0.1) * max(crown, gift);
    cov = max(cov, max(max(cm, body), max(head, max(crown, gift))));
  }
  return cov;
}
float blob(vec2 uv, vec2 c, vec2 r, float seed, float aa) {
  float n = vn(uv * 7.0 + seed * 20.0) - 0.5;
  return cover(length((uv - c) / r) - 1.0 + n * 0.45, aa * 3.0);
}

// How wide a sprite is against its height (the vertex shader's aspectOf): the lights are placed in the sprite's own 0..1 and need it to be round.
float aspectF(int t) {
  if (t == 2) return 0.95;
  if (t == 3) return 0.55;
  if (t == 4) return 0.8;
  if (t == 8) return 1.0;
  return 1.6;                                           // acacia
}

// Christmas lights on a tree (broadleaf, conifer, palm, acacia, and the giant cactus): sixteen bulbs (ten on a small GPU) on the shape, the conifer wound round like the Christmas tree, the
// others scattered through the crown, the cactus up its trunk and along its arms. Returns the glow (display-referred) and how much of the pixel it covers.
#ifdef WOBBLY_ES2
#define TREE_BULBS 10                                   // (a small GPU: fewer bulbs, so the shader stays within its instruction limit)
#else
#define TREE_BULBS 16
#endif
vec4 treeLights(vec2 uv, int type, float seed) {
  vec3 sum = vec3(0.0);
  float cov = 0.0;
  float asp = aspectF(type);
  for (int k = 0; k < TREE_BULBS; k++) {
    float fk = float(k), t = (fk + 0.5) / float(TREE_BULBS);
    vec2 p = vec2(0.5, 0.5);
    float ang = fk * 2.39996 + seed * 6.28318, rr = sqrt(t) * 0.85;
    if (type == 3) { float bv = 0.12 + 0.76 * t, bw = 0.40 * (1.0 - (bv - 0.08) / 0.92) * 0.8; p = vec2(0.5 + bw * sin(fk * 2.4 + seed * 6.0), bv); }
    else if (type == 2) p = vec2(0.5 + 0.30 * rr * cos(ang), 0.66 + 0.25 * rr * sin(ang));
    else if (type == 9) p = vec2(0.5 + 0.46 * rr * cos(ang), 0.82 + 0.085 * rr * sin(ang));
    else if (type == 8) p = vec2(0.53 + 0.27 * rr * cos(ang), 0.79 + 0.11 * rr * sin(ang));
    else {                                                // the giant cactus: round the trunk, then out along the arms it has
      if (k < 10) p = vec2(0.5 + 0.085 * sin(fk * 2.1), 0.08 + 0.82 * fk / 9.0);
      else if (k < 13) p = seed >= 0.5 ? vec2(0.24 + 0.13 * float(k - 10), 0.42) : vec2(0.5 + 0.085 * sin(fk * 2.1), 0.2 + 0.1 * float(k - 10));
      else p = seed >= 0.25 ? vec2(0.5 + 0.13 * float(k - 12), 0.55) : vec2(0.5 + 0.085 * sin(fk * 2.1), 0.5 + 0.1 * float(k - 13));
    }
    vec2 d = (uv - p) * vec2(asp, 1.0);
    float r = length(d);
    float tw = 0.55 + 0.45 * sin(uTime * (1.6 + 0.5 * hh(fk, 1.0)) + fk * 1.9 + seed * 20.0);
    float core = smoothstep(0.016, 0.006, r), halo = exp(-r * r / 0.00045);
    sum += bulbColor(k - 5 * (k / 5)) * (core * 1.6 + halo * 0.7) * tw;
    cov = max(cov, max(core, halo * 0.8 * tw));
  }
  return vec4(sum, cov);
}

void main() {
  int type = int(vInst.w + 0.5);
  vec2 uv = vUv;
  float seed = vSeed.x, vari = vSeed.y;
  if (type == 11) uv.x += 0.012 * sin(uv.y * 60.0 + uTime * 1.5);      // ripples
  vec3 emit = vec3(0.0);                                  // light the sprite gives off itself
#ifdef WOBBLY_ES2
  float aa = vAA + 1e-4;
#else
  float aa = max(fwidth(uv.x), fwidth(uv.y)) * 0.9 + 1e-4;
#endif
  float a = 0.0;
  vec3 col = uGrass;
  float shadeLow = 0.0;                                  // 1 = ambient-occluded at the base

  if (type == 0 || type == 5 || type == 6) {
    a = tuft(uv, seed * 31.0, aa, type == 5 ? 4 : 7, type == 5 ? 0.08 : 0.055);
    col = type == 5 ? uDry : mix(uGrass, uDry, vari * 0.35);
    shadeLow = 0.45;
    if (type == 6) {                                      // meadow flowers on a few stems
      for (int k = 0; k < 3; k++) {
        float fk = float(k);
        float bx = 0.2 + 0.6 * hh(seed * 31.0, fk * 3.0 + 1.0);
        float fy = 0.62 + 0.3 * hh(seed * 31.0, fk * 3.0 + 2.0);
        float f = cover(length((uv - vec2(bx, fy)) * vec2(1.0, 1.0)) - 0.065, aa * 1.5);
        vec3 fc = hh(seed, fk) < 0.5 ? vec3(0.95, 0.9, 0.35) : (hh(seed, fk) < 0.75 ? vec3(0.95, 0.95, 0.95) : vec3(0.85, 0.35, 0.65));
        col = mix(col, fc, f);
        a = max(a, f);
      }
    }
  } else if (type == 1) {                                 // shrub
    a = max(blob(uv, vec2(0.5, 0.4), vec2(0.5, 0.38), seed, aa), blob(uv, vec2(0.28, 0.3), vec2(0.28, 0.26), seed + 3.0, aa));
    col = mix(uLeaf, uGrass, 0.4 + 0.4 * vari) * (0.75 + 0.5 * vn(uv * 9.0 + seed * 7.0));
    shadeLow = 0.5;
  } else if (type == 2 || type == 8 || type == 9) {       // broadleaf / palm / acacia
    float trunk = step(abs(uv.x - 0.5 - (type == 8 ? 0.06 * (uv.y - 0.3) : 0.0)), type == 8 ? 0.028 : (type == 9 ? 0.03 : 0.04)) * step(uv.y, type == 9 ? 0.72 : (type == 8 ? 0.82 : 0.5));   // (a palm's trunk runs right up into its fronds)
    float crown = 0.0;
    vec3 leaf = mix(uLeaf, uGrass, 0.25 * vari);
    float twigs = 0.0;
    if (type == 2) {
      crown = max(blob(uv, vec2(0.5, 0.68), vec2(0.34, 0.30), seed, aa),
              max(blob(uv, vec2(0.33, 0.58), vec2(0.22, 0.2), seed + 2.0, aa), blob(uv, vec2(0.67, 0.6), vec2(0.22, 0.2), seed + 5.0, aa)));
      leaf *= 0.7 + 0.6 * vn(uv * 11.0 + seed * 9.0);
      if (uLeafCover < 0.98) {                              // a season without full leaf: the crown thins to holes, and bare twigs show where it was
        float env = crown;
        float rim = length((uv - vec2(0.5, 0.66)) / vec2(0.46, 0.40));                  // 0 in the middle of the crown, 1 at its edge
        float score = 0.55 * (0.65 * vn(uv * 9.0 + seed * 7.0) + 0.35 * vn(uv * 21.0 + seed * 3.0)) + 0.45 * (1.0 - rim) + 0.15 * (uv.y - 0.5);
        crown *= smoothstep(1.0 - uLeafCover, 1.0 - uLeafCover + 0.05, score);          // leaves go from the rim and the underside first, in clumps (not pinholes)
        twigs = bareBranches(uv, seed, aa) * (1.0 - smoothstep(0.55, 0.95, uLeafCover));
      }
    } else if (type == 9) {
      crown = max(blob(uv, vec2(0.5, 0.82), vec2(0.5, 0.11), seed, aa), blob(uv, vec2(0.3, 0.74), vec2(0.26, 0.07), seed + 4.0, aa));
      leaf *= 0.8 + 0.4 * vn(uv * 12.0 + seed * 9.0);
    } else {                                              // palm: drooping fronds out of the crown
      vec2 q = uv - vec2(0.53, 0.80);
      for (int k = 0; k < 6; k++) {
        float fk = float(k);
        float sd = (fk - 2.0 * floor(fk * 0.5) < 0.5) ? 1.0 : -1.0;
        float s = q.x * sd / (0.30 + 0.16 * hh(seed, fk));
        float rise = 0.20 + 0.16 * hh(seed, fk + 5.0);
        float droop = 0.30 + 0.35 * hh(seed, fk + 9.0);
        if (s > 0.0 && s < 1.0) {
          float yc = rise * s - droop * s * s;
          crown = max(crown, cover(abs(q.y - yc) - 0.030 * (1.0 - 0.6 * s), aa * 2.0));
        }
      }
      crown = max(crown, cover(abs(q.x) - 0.02, aa) * step(0.0, q.y) * step(q.y, 0.1));
      leaf = mix(uLeaf, vec3(0.2, 0.5, 0.15), 0.5);
    }
    a = max(max(crown, trunk), twigs);
    col = crown > 0.0 ? leaf : vec3(0.20, 0.14, 0.09);
    shadeLow = 0.35;
  } else if (type == 3) {                                 // conifer: ragged stacked cones
    float v = uv.y;
    float wdt = 0.40 * (1.0 - (v - 0.08) / 0.92) * (1.0 + 0.22 * sin(v * 34.0 + seed * 6.0));
    a = step(0.08, v) * cover(abs(uv.x - 0.5) - wdt, aa * 2.0) + step(abs(uv.x - 0.5), 0.025) * step(v, 0.1);
    a = clamp(a, 0.0, 1.0);
    col = uConifer * (0.7 + 0.5 * vn(uv * vec2(8.0, 14.0) + seed * 5.0));
    shadeLow = 0.4;
  } else if (type >= 12 && type <= 14) {                  // the yard-cutout nativity (12), the wise men on camels (13), and on a boat (14): painted cutouts from data/xmas.png, floodlit once it is dark
    vec4 tx;
    if (type == 12) tx = texture(uXmas, vec2(uv.x * 0.5, (1.0 - uv.y) * 0.39355));
    else if (type == 13) tx = texture(uXmas, vec2(uv.x * 0.9375, 0.39941 + (1.0 - uv.y) * 0.44141));
    else {                                                // aboard: the procession lifted onto the deck, the hull over their feet
      float ky = (uv.y - 0.06) / 0.94;
      tx = ky >= 0.0 ? texture(uXmas, vec2(uv.x * 0.9375, 0.39941 + (1.0 - ky) * 0.44141)) : vec4(0.0);
      if (uv.y < 0.2287) {
        vec4 hl = texture(uXmas, vec2(uv.x * 0.9375, 0.84766 + (1.0 - uv.y / 0.2287) * 0.10742));
        tx = vec4(mix(tx.rgb, hl.rgb, hl.a), tx.a + hl.a * (1.0 - tx.a));
      }
    }
    col = tx.rgb * tx.rgb * (0.5 + 0.5 * tx.rgb);         // (sRGB paint to the linear-ish albedo the lighting expects)
    a = tx.a;
    emit += tx.rgb * 0.5 * uLights * tx.a;
    shadeLow = 0.25;
    if (type == 12) {                                     // the star above the roof (a real glow, in place of the model's flat one) and its beam down on the stable
      vec2 sd = (uv - vec2(0.5, 0.915)) * vec2(1.271, 1.0);
      float star = smoothstep(0.035, 0.014, length(sd)) + 0.6 * smoothstep(0.006, 0.0, min(abs(sd.x), abs(sd.y) * 0.6)) * smoothstep(0.11, 0.0, length(sd));
      float beam = exp(-pow((uv.x - 0.5) * 7.0, 2.0)) * smoothstep(0.55, 0.9, uv.y) * 0.14 * step(uv.y, 0.9);
      emit += vec3(1.0, 0.88, 0.5) * (star * 2.0 + beam);
      a = clamp(max(a, max(star, beam)), 0.0, 1.0);
    }
  } else if (type == 15) {                                // the Christmas star over the sea, with a faint beam down to the water
    vec2 sd = (uv - vec2(0.5, 0.92)) * vec2(0.5, 1.0);
    float st = smoothstep(0.06, 0.02, length(sd)) + 0.7 * smoothstep(0.012, 0.0, min(abs(sd.x), abs(sd.y) * 0.5)) * smoothstep(0.25, 0.0, length(sd));
    float halo = exp(-dot(sd, sd) / 0.004);
    float beam = exp(-pow((uv.x - 0.5) * 9.0, 2.0)) * smoothstep(0.0, 0.9, uv.y) * 0.16 * step(uv.y, 0.9);
    col = vec3(0.0);
    emit += vec3(1.0, 0.88, 0.5) * (st * 2.2 + halo * 0.7 + beam);
    a = clamp(max(max(st, halo * 0.7), beam), 0.0, 1.0);
    shadeLow = 0.0;
  } else if (type == 16) {                                // a sheep: a woolly cloud of a body, a dark face and legs
    float face = 1.0;                                     // it looks right (the vertex shader mirrors it to the way it walks)
    vec2 p = vec2((uv.x - 0.5) * 1.3 * face, uv.y);
    float wool = ell(p, vec2(-0.02, 0.45), vec2(0.30, 0.20), aa);
    wool = max(wool, ell(p, vec2(-0.14, 0.58), vec2(0.15, 0.13), aa));
    wool = max(wool, ell(p, vec2(0.08, 0.60), vec2(0.15, 0.12), aa));
    float head = ell(p, vec2(0.33, 0.50), vec2(0.075, 0.09), aa) + ell(p, vec2(0.27, 0.61), vec2(0.05, 0.03), aa);
    float legs = max(cover(max(abs(p.x + 0.17) - 0.018, abs(uv.y - 0.15) - 0.15), aa), max(cover(max(abs(p.x + 0.05) - 0.018, abs(uv.y - 0.15) - 0.15), aa), max(cover(max(abs(p.x - 0.1) - 0.018, abs(uv.y - 0.15) - 0.15), aa), cover(max(abs(p.x - 0.2) - 0.018, abs(uv.y - 0.15) - 0.15), aa))));
    head = clamp(head, 0.0, 1.0);
    col = mix(vec3(0.07, 0.06, 0.05), uv.y > 0.1 ? vec3(0.62, 0.58, 0.50) * (0.8 + 0.4 * vn(uv * 18.0 + seed * 9.0)) : vec3(0.1), wool);
    col = mix(col, vec3(0.09, 0.07, 0.06), head);
    a = clamp(max(max(wool, head), legs), 0.0, 1.0);
    shadeLow = 0.45;
  } else if (type >= 10) {                                // Christmas tree (10) and its reflection (11), with twinkling lights
    float v = uv.y;
    float tier = fract((v - 0.10) * 3.2);
    float wdt = 0.44 * (1.0 - (v - 0.10) / 0.86) * (0.78 + 0.22 * tier);        // stepped tiers of boughs
    float body = step(0.10, v) * step(v, 0.96) * cover(abs(uv.x - 0.5) - wdt, aa * 2.0);
    float trunk = step(abs(uv.x - 0.5), 0.035) * step(v, 0.12) * step(0.03, v);
    float raft = uOcean > 0.5 ? cover(length((uv - vec2(0.5, 0.022)) / vec2(0.46, 0.026)) - 1.0, aa * 2.0) : 0.0;   // a float under it at sea
    a = clamp(body + trunk + raft, 0.0, 1.0);
    col = body > 0.05 ? uConifer * 2.4 * (0.8 + 0.5 * vn(uv * vec2(10.0, 18.0) + 7.0)) + vec3(0.0, 0.025, 0.0) : (trunk > 0.5 ? vec3(0.18, 0.11, 0.06) : vec3(0.14, 0.10, 0.08));
    shadeLow = 0.2;
    float glowA = 0.0;
    vec3 near = vec3(0.0);
    for (int k = 0; k < 40; k++) {                        // a spiral string of bulbs
      float fk = float(k), t = (fk + 0.5) / 40.0;
      float bv = 0.14 + 0.78 * t;
      float bw = 0.44 * (1.0 - (bv - 0.10) / 0.86) * 0.9;
      vec2 d = (uv - vec2(0.5 + bw * 0.82 * sin(fk * 2.4 + 0.7), bv)) * vec2(0.62, 1.0);   // the sprite is 0.62 as wide as tall: keep bulbs round
      float r = length(d);
      float tw = 0.55 + 0.45 * sin(uTime * (1.6 + 0.5 * hh(fk, 1.0)) + fk * 1.9);
      float core = smoothstep(0.016, 0.006, r), halo = exp(-r * r / 0.00045);
      emit += bulbColor(k - 5 * (k / 5)) * (core * 1.6 + halo * 0.7) * tw;
      near += bulbColor(k - 5 * (k / 5)) * exp(-r * r / 0.004) * tw;
      glowA = max(glowA, max(core, halo * 0.8 * tw));
    }
    emit += (0.25 * vec3(0.05, 0.35, 0.10) + 0.22 * near) * body;       // the boughs are lit by their own bulbs
    vec2 sd = (uv - vec2(0.5, 0.975)) * vec2(0.62, 1.0);  // the star on top
    float star = smoothstep(0.03, 0.012, length(sd)) + 0.6 * smoothstep(0.006, 0.0, min(abs(sd.x), abs(sd.y) * 0.6)) * smoothstep(0.075, 0.0, length(sd));
    emit += vec3(1.0, 0.85, 0.45) * star * 1.8;
    a = clamp(max(a, max(glowA, star)), 0.0, 1.0);
    if (type == 11) { a *= 0.38 * (1.0 - 0.5 * uv.y); emit *= 0.6; }
  } else if (type == 4) {                                 // cactus with two arms
    float body = cover(abs(uv.x - 0.5) - 0.085, aa) * step(uv.y, 0.93) + cover(length((uv - vec2(0.5, 0.93)) * vec2(1.0, 1.0)) - 0.085, aa);
    float armL = cover(abs(uv.y - 0.42) - 0.065, aa) * step(0.22, uv.x) * step(uv.x, 0.5) + cover(abs(uv.x - 0.24) - 0.065, aa) * step(0.4, uv.y) * step(uv.y, 0.7);
    float armR = cover(abs(uv.y - 0.55) - 0.065, aa) * step(0.5, uv.x) * step(uv.x, 0.78) + cover(abs(uv.x - 0.76) - 0.065, aa) * step(0.52, uv.y) * step(uv.y, 0.8);
    a = clamp(body + armL * step(0.5, seed) + armR * step(0.25, seed), 0.0, 1.0);
    col = mix(vec3(0.07, 0.17, 0.09), vec3(0.11, 0.22, 0.10), 0.5 + 0.5 * sin(uv.x * 60.0));
    shadeLow = 0.25;
  } else {                                                // rock
    float n = vn(uv * 5.0 + seed * 11.0);
    a = cover(length((uv - vec2(0.5, 0.32)) / vec2(0.5, 0.34 + 0.1 * n)) - 1.0, aa * 2.0) * step(0.0, uv.y);
    col = uRock * (0.65 + 0.6 * vn(uv * 14.0 + seed * 3.0)) * (0.7 + 0.5 * uv.y);
    shadeLow = 0.2;
  }
  if (uLights > 0.01 && (type == 2 || type == 3 || type == 4 || type == 8 || type == 9)) {   // Christmas lights on the trees once it is dark enough (uLights is 0 out of the season)
    vec4 tl = treeLights(uv, type, seed);
    emit += tl.rgb * uLights;
    a = max(a, tl.a * 0.8 * uLights);
  }
  if (a < 0.02) discard;

  // snow settles on the upper parts of plants and rocks
  float snow = uSnowCover * smoothstep(0.1, 0.55, uv.y + 0.2 * (hh(seed, 3.0) - 0.5)) * (type == 3 ? 0.55 : 0.9);
  col = mix(col, vec3(0.82, 0.85, 0.9), snow);
  col *= 1.0 - 0.3 * uWet;
  col = mix(col, vec3(0.86, 0.93, 1.0), uRime * (0.35 + 0.35 * hh(seed, 5.0)) * (0.5 + 0.5 * smoothstep(0.0, 0.5, uv.y)));       // rime: a white frost on every blade and leaf
  col = mix(col, vec3(0.66, 0.52, 0.31), uSand * 0.65 * (1.0 - smoothstep(0.0, 0.55, uv.y)));       // sand piled round the foot of every plant

  // lighting: the lit side faces the sun on screen; plants against the sun are mostly silhouettes
  float side = clamp(0.5 + 0.5 * vSunSide.x * (uv.x * 2.0 - 1.0) * 1.8, 0.0, 1.0);
  float backlit = smoothstep(0.15, 0.95, vSunSide.y);
  float sunTerm = mix(mix(0.35, 1.0, side), 0.18, backlit * 0.7);
  float ao = 1.0 - shadeLow * (1.0 - smoothstep(0.0, 0.6, uv.y));
  vec3 L = col * ao * (vSunL * sunTerm + vAmbL) / 3.14159265;
  L = mix(L, vHaze, vFog);
  // lit bulbs are added after exposure (display-referred), so they look equally lit at night and at dusk
  oColor = vec4(toDisplay(L, vExpo, emit * 0.7 * (1.0 - vFog)), a);
}`;
