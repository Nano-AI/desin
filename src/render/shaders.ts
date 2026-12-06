import { PACK, type PackType } from '../effects';
import type { Effect } from '../effects/pack';
import { REGISTRY } from '../model/registry';
import type { PictureType } from '../model/types';

export type ShaderType = Exclude<PictureType, 'source' | 'out'>;

// a set as ten characters from dark to bright: a shorter one repeats its characters to fill ten
const ten = (s: string) => Array.from({ length: 10 }, (_, i) => [...s][Math.floor((i * [...s].length) / 10)]).join('');
// ascii's character sets: the first set, then blocks, dots, binary, lines and slashes. The engine draws its atlas a row
// of ten a set, top row first. A set added later goes in SETS2, drawn in a second atlas of its own: a seventh row here
// would change the first atlas's mip levels, and with them what every set draws in small cells, in old projects too.
export const SETS = [' .:-=+*#%@', ' ░▒▓█', ' .·•●', ' 01', ' -=≡#', ' ./\\X'].map(ten);
// set 6 on: a ramp mixing characters of the first sets
export const SETS2 = [' .:░=+▒#▓█'].map(ten);

// No source here starts with `#version`: three.js prepends `#version 300 es` for a RawShaderMaterial with glslVersion GLSL3.
export const VERTEX = `in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// source: letterboxes a frame of size uSrc. out and present: copies a picture (uSrc = uRes).
export const FIT = `precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform vec2 uSrc;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float ca = uRes.x / uRes.y;
  float sa = uSrc.x / uSrc.y;
  uv = (uv - 0.5) * (sa > ca ? vec2(1.0, sa / ca) : vec2(ca / sa, 1.0)) + 0.5;
  vec3 c = texture(uTex, uv).rgb;
  bool inside = all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)));
  outColor = vec4(inside ? c : vec3(0.0), 1.0);
}`;

const HEAD = `precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uTime;
uniform float uBeat;
// pixel sizes are measured on a picture 720 high; uScale = height / 720 keeps them a fixed fraction of the picture
uniform float uScale;
out vec4 outColor;
const vec3 LUMA = vec3(0.299, 0.587, 0.114);
float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
// a value in 0..1 for each lattice point: hash without sine (Dave Hoskins), steady for large coordinates
float lattice(vec3 q) {
  q = fract(q * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}
// h in degrees
vec3 hsv(float h, float s, float v) {
  vec3 k = clamp(abs(mod(h / 60.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, s);
}
// every effect ends here; the zero term keeps uTime, uBeat and uScale in use where the effect ignores them
vec4 opaque(vec3 c) { return vec4(c, 1.0 + 0.0 * (uTime + uBeat + uScale)); }
`;

const glsl = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

// The shared header, then per slider its value u_, its span s_ and its map m_, read through P_ (the map's brightness
// at this pixel moves the slider from u_ by up to s_, kept in the slider's range); per map input its picture m_,
// and k_ = 1 when one is wired. The engine compiles prelude(type) + SHADERS[type].
export function prelude(type: ShaderType): string {
  return HEAD + REGISTRY[type].params.map(({ name: n, min, max, map }) => (map
    ? `uniform sampler2D m_${n};\nuniform float k_${n};\n`
    : `uniform float u_${n};\nuniform float s_${n};\nuniform sampler2D m_${n};\n`
      + `#define P_${n} (clamp(u_${n} + s_${n} * dot(texture(m_${n}, gl_FragCoord.xy / uRes).rgb, LUMA), ${glsl(min)}, ${glsl(max)}))\n`)).join('');
}

// Bodies read each slider once, at the top of main, into a local.
export const SHADERS: Record<ShaderType, string> = {
  ascii: `uniform sampler2D uAtlas;
uniform sampler2D uAtlas2;
const float COUNT = 10.0;
const float ROWS = ${SETS.length + 1}.0;   // the sets and a blank row under the first
const float ROWS2 = ${SETS2.length}.0;   // the second atlas: a row for each later set
void main() {
  // the cell height snaps to whole pixels so glyph rows stay crisp; at 720 high a whole size is unchanged.
  // A size map is read at this pixel, so cells may differ in size from place to place.
  float h = max(1.0, floor(P_size * uScale + 0.5));
  float green = P_green;
  float set = floor(P_set + 0.5);
  float row = set + step(0.5, set);   // the atlas row, 0 at its top: set 0, then past the blank row, sets 1 to 5
  float later = set - ${SETS.length}.0;   // from set ${SETS.length} on, the row in the second atlas, 0 at its top
  vec2 cell = vec2(h * 0.6, h);
  vec2 at = floor(gl_FragCoord.xy / cell);
  vec2 centre = (at + 0.5) * cell / uRes;
  vec3 c = texture(uTex, centre).rgb;
  float l = dot(c, LUMA);
  float idx = floor(clamp(l, 0.0, 0.999) * COUNT);
  vec2 f = fract(gl_FragCoord.xy / cell);
  // explicit gradients: fract() jumps at cell edges would otherwise pick the wrong mip level. The atlas is uploaded
  // flipped, so v runs up from its bottom row; at set 0 this is the top row, at the texels per pixel of the one-row atlas.
  // A later set reads the second atlas the same way, at the same texels per pixel.
  float ink = later < 0.0
    ? textureGrad(uAtlas, vec2((idx + f.x) / COUNT, (ROWS - 1.0 - row + f.y) / ROWS),
      vec2(1.0 / (cell.x * COUNT), 0.0), vec2(0.0, 1.0 / (cell.y * ROWS))).r
    : textureGrad(uAtlas2, vec2((idx + f.x) / COUNT, (ROWS2 - 1.0 - later + f.y) / ROWS2),
      vec2(1.0 / (cell.x * COUNT), 0.0), vec2(0.0, 1.0 / (cell.y * ROWS2))).r;
  vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.05);
  vec3 tint = mix(own, vec3(64.0, 255.0, 115.0) / 255.0, green);
  // a wired colour map inks each glyph with the map's colour at the centre of its cell
  tint = mix(tint, texture(m_colour, centre).rgb, k_colour);
  outColor = opaque(tint * min(1.0, ink * 1.7));
}`,

  glitch: `void main() {
  float amount = P_amount;
  vec2 uv = gl_FragCoord.xy / uRes;
  // + 0.125: a time on a step's start, rounded to a float, can fall just under it and floor would take the step before
  float t = floor(uTime * 10.0 + 0.125);
  float band = floor(uv.y * mix(5.0, 36.0, hash(t * 1.7)));
  float on = step(1.0 - amount * 0.7, hash(band * 13.1 + t));
  float shift = (hash(band * 5.3 + t * 3.7) - 0.5) * 0.5 * amount * on;
  vec2 block = floor(uv * vec2(8.0, 5.0));
  float jump = hash(block.x * 7.0 + block.y * 31.0 + t * 1.3);
  if (jump > 1.0 - amount * 0.12) uv += (vec2(hash(jump * 9.0), hash(jump * 5.0)) - 0.5) * 0.3 * amount;
  uv.x += shift;
  float split = 0.012 * amount + abs(shift) * 0.25;
  vec3 c = vec3(texture(uTex, uv + vec2(split, 0.0)).r, texture(uTex, uv).g, texture(uTex, uv - vec2(split, 0.0)).b);
  c += (hash(floor(uv.y * uRes.y * 0.5 / uScale) + t) - 0.5) * 0.3 * amount * on;
  outColor = opaque(c);
}`,

  crt: `void main() {
  float amount = P_amount;
  vec2 p = gl_FragCoord.xy / uRes * 2.0 - 1.0;
  p *= 1.0 + amount * 0.09 * p.yx * p.yx;
  vec2 uv = p * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { outColor = opaque(vec3(0.0)); return; }
  float fringe = 0.0025 * amount;
  vec3 c = vec3(texture(uTex, uv + vec2(fringe, 0.0)).r, texture(uTex, uv).g, texture(uTex, uv - vec2(fringe, 0.0)).b);
  vec3 halo = texture(uTex, uv + vec2(0.004, 0.0)).rgb + texture(uTex, uv - vec2(0.004, 0.0)).rgb
            + texture(uTex, uv + vec2(0.0, 0.006)).rgb + texture(uTex, uv - vec2(0.0, 0.006)).rgb;
  c += halo * 0.12 * amount;
  c *= 1.0 - amount * 0.35 * (0.5 + 0.5 * sin(gl_FragCoord.y * 1.5708 / uScale));
  c *= 1.0 - amount * 0.25 * dot(p, p);
  outColor = opaque(c * (1.0 + 0.25 * amount));
}`,

  // a size map gives each pixel its own block size
  pixelate: `void main() {
  float block = P_size * uScale;
  vec2 at = floor(gl_FragCoord.xy / block);
  outColor = opaque(texture(uTex, (at + 0.5) * block / uRes).rgb);
}`,

  // a gain of 2^(2 brightness), a quarter to four times (1 at 0), then contrast about mid-grey; at the defaults every
  // value comes back as it was, to well within the 8 bits a picture is kept in
  exposure: `void main() {
  float gain = exp2(2.0 * P_brightness);
  float contrast = P_contrast;
  vec3 c = texture(uTex, gl_FragCoord.xy / uRes).rgb * gain;
  outColor = opaque(clamp((c - 0.5) * contrast + 0.5, 0.0, 1.0));
}`,

  colour: `void main() {
  float a = radians(P_hue);
  float saturation = P_saturation;
  float steps = P_levels - 1.0;
  vec3 c = texture(uTex, gl_FragCoord.xy / uRes).rgb;
  // rotate about the grey axis
  vec3 k = vec3(0.57735027);
  c = c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a));
  c = clamp(mix(vec3(dot(c, LUMA)), c, saturation), 0.0, 1.0);
  outColor = opaque(floor(c * steps + 0.5) / steps);
}`,

  // ponytail: one pass of 16 taps on a golden-angle spiral; a separable two-pass blur if large sizes look grainy
  glow: `const int TAPS = 16;
// what lifts: from no light at the threshold to full at white
vec3 bright(vec2 uv, float threshold) {
  vec3 c = texture(uTex, uv).rgb;
  return c * smoothstep(threshold, 1.0, dot(c, LUMA));
}
void main() {
  float amount = P_amount;
  float radius = P_size * uScale;
  float threshold = min(P_threshold, 0.99);   // smoothstep needs its edges apart
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * radius;
    float a = float(i) * 2.39996323;
    sum += bright(uv + r * vec2(cos(a), sin(a)) / uRes, threshold);
  }
  outColor = opaque(texture(uTex, uv).rgb + amount * sum / float(TAPS));
}`,

  rgbsplit: `void main() {
  float a = radians(P_angle);
  float amount = P_amount;
  float radial = P_radial;
  vec2 uv = gl_FragCoord.xy / uRes;
  if (radial < 0.5) {
    vec2 d = vec2(cos(a), sin(a)) * amount * 0.03 * uRes.x / uRes;
    outColor = opaque(vec3(texture(uTex, uv + d).r, texture(uTex, uv).g, texture(uTex, uv - d).b));
  } else {
    // red and blue scaled the two ways about the middle, as a lens does: nothing there, at the sides of the picture as
    // far apart as one way gives everywhere, half as far again in the corners
    vec2 o = (uv - 0.5) * amount * 0.06 * (0.5 + 2.0 * dot(uv - 0.5, uv - 0.5));
    outColor = opaque(vec3(texture(uTex, uv + o).r, texture(uTex, uv).g, texture(uTex, uv - o).b));
  }
}`,

  mirror: `const float TAU = 6.28318531;
void main() {
  // whole segments, rounded down as before, so a slider moving between its marks steps where it always did
  float n = floor(P_segments);
  vec2 uv = gl_FragCoord.xy / uRes;
  if (n < 2.0) {
    uv.x = min(uv.x, 1.0 - uv.x);
  } else {
    vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
    float w = TAU / n;
    float a = mod(atan(p.y, p.x), w);
    a = min(a, w - a);
    uv = length(p) * vec2(cos(a), sin(a)) * vec2(uRes.y / uRes.x, 1.0) + 0.5;
  }
  outColor = opaque(texture(uTex, uv).rgb);
}`,

  mix: `uniform sampler2D uTexB;
void main() {
  float amount = P_amount;
  int m = int(P_mode);
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 a = texture(uTex, uv).rgb;
  vec3 b = texture(uTexB, uv).rgb;
  vec3 blend = m == 0 ? b : m == 1 ? a + b : m == 2 ? a * b : abs(a - b);
  outColor = opaque(mix(a, blend, amount));
}`,

  switch: `uniform sampler2D uTexB;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 a = texture(uTex, uv).rgb;
  vec3 b = texture(uTexB, uv).rgb;
  outColor = opaque(P_pick >= 0.5 ? b : a);
}`,

  // the map's brightness moves each pixel along the angle: white the whole amount one way, black the other, mid-grey not at all
  // with soft, the map is smoothed first, so a hard-edged map bends the picture smoothly instead of tearing it
  displace: `// the map's brightness round node n of a grid g pixels apart: nine reads half a square apart, the middle counting most
float node(vec2 n, float g) {
  float sum = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      float w = (2.0 - abs(float(i))) * (2.0 - abs(float(j)));
      sum += w * dot(texture(m_by, (n + 0.5 * vec2(float(i), float(j))) * g / uRes).rgb, LUMA);
    }
  }
  return sum / 16.0;
}
void main() {
  float amount = P_amount * uScale;
  float a = radians(P_angle);
  float soft = P_soft;
  vec2 uv = gl_FragCoord.xy / uRes;
  float push = (dot(texture(m_by, uv).rgb, LUMA) - 0.5) * 2.0 * k_by;
  if (soft > 0.0) {
    // the map smoothed: read round the four corners of a square of a grid up to 32 pixels apart, and blended between
    // them; the corners stay put as this pixel moves, so the push changes smoothly however hard the map's edges are
    float g = max(soft * 32.0 * uScale, 1.0);
    vec2 x = gl_FragCoord.xy / g;
    vec2 n = floor(x);
    vec2 f = x - n;
    float m = mix(mix(node(n, g), node(n + vec2(1.0, 0.0), g), f.x), mix(node(n + vec2(0.0, 1.0), g), node(n + 1.0, g), f.x), f.y);
    push = (m - 0.5) * 2.0 * k_by;
  }
  outColor = opaque(texture(uTex, uv + push * amount * vec2(cos(a), sin(a)) / uRes).rgb);
}`,

  // ponytail: one pass of 16 taps on a golden-angle spiral, as glow; a separable two-pass blur if large sizes look grainy
  blur: `const int TAPS = 16;
void main() {
  float radius = P_size * uScale;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * radius;
    float a = float(i) * 2.39996323;
    sum += texture(uTex, uv + r * vec2(cos(a), sin(a)) / uRes).rgb;
  }
  outColor = opaque(sum / float(TAPS));
}`,

  // a Sobel of brightness, its taps size pixels apart
  edge: `float lum(vec2 uv) { return dot(texture(uTex, uv).rgb, LUMA); }
void main() {
  float amount = P_amount;
  float d = P_size * uScale;
  float colour = P_colour;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 dx = vec2(d / uRes.x, 0.0);
  vec2 dy = vec2(0.0, d / uRes.y);
  float tl = lum(uv - dx + dy), tr = lum(uv + dx + dy), bl = lum(uv - dx - dy), br = lum(uv + dx - dy);
  vec2 g = vec2(tr + 2.0 * lum(uv + dx) + br - tl - 2.0 * lum(uv - dx) - bl, tl + 2.0 * lum(uv + dy) + tr - bl - 2.0 * lum(uv - dy) - br);
  float e = min(1.0, length(g));
  vec3 c = texture(uTex, uv).rgb;
  // a line takes the colour of its brighter side (g points that way), at full strength as ascii's glyphs do
  vec3 lit = texture(uTex, uv + g / max(length(g), 0.0001) * d / uRes).rgb;
  vec3 own = lit / max(max(lit.r, max(lit.g, lit.b)), 0.05);
  outColor = opaque(mix(c, e * mix(vec3(1.0), own, colour), amount));
}`,

  // round dots on a grid turned by the angle, each covering as much of its cell as the cell's centre is bright; with
  // paper, ink dots on a paper ground, each covering as much as the centre is dark
  halftone: `const float PI = 3.14159265;
const vec3 PAPER = vec3(0.97, 0.96, 0.93);
const vec3 INK = vec3(0.07, 0.07, 0.08);
void main() {
  float cell = P_size * uScale;
  float a = radians(P_angle);
  float colour = P_colour;
  float paper = P_paper;
  mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec2 q = transpose(turn) * gl_FragCoord.xy;   // this pixel on the turned grid
  vec2 at = (floor(q / cell) + 0.5) * cell;      // the centre of its cell there
  vec3 c = texture(uTex, turn * at / uRes).rgb;
  if (paper < 0.5) {
    // dot area = brightness * cell area, with a soft edge one pixel wide
    float r = cell * sqrt(clamp(dot(c, LUMA), 0.0, 1.0) / PI);
    float ink = clamp(r - length(q - at) + 0.5, 0.0, 1.0);
    vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.05);
    outColor = opaque(ink * mix(vec3(1.0), own, colour));
  } else {
    // dot area = darkness * cell area; the ink black, or the picture's own colour
    float r = cell * sqrt(clamp(1.0 - dot(c, LUMA), 0.0, 1.0) / PI);
    float ink = clamp(r - length(q - at) + 0.5, 0.0, 1.0);
    vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.05);
    outColor = opaque(mix(PAPER, mix(INK, own, colour), ink));
  }
}`,

  // ordered dither on a 4 x 4 Bayer matrix, each dot size pixels square
  dither: `// the 2 x 2 Bayer matrix (0 2 / 3 1) / 4 at a whole position, repeating
float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
// the 4 x 4 one, 0..15 / 16: the 2 x 2 one times four within each 2 x 2 block, plus the block's own place
float bayer4(vec2 a) { return bayer2(a) + 0.25 * bayer2(0.5 * a); }
// Kinds 3 and 4: error diffusion, true within each tile of 4 x 4 dots. Every dot of a tile runs the same pass, in
// reading order (rows from the top, each from the left), from 3 rows above the tile and 3 columns either side of it,
// and keeps its own dot's result, so a tile's dots are one error diffusion with its real order (checkerboards in the
// mid-greys, short diagonal runs, lone dots in the lights and darks); errors from before that run are dropped and each
// tile starts afresh. A window per dot does not work: error diffusion keeps its errors rather than letting them fade,
// so every dot's window would start in the same phase (a flat grey turns all black). Floyd–Steinberg's weights, or
// Atkinson's (an eighth to each of six dots; the quarter left over is dropped, so lights and darks come out clean).
// The tone is each dot's colour, read as the other kinds read it (grey unless colour), quantised per channel; dots
// past the picture read as its edge.
// ponytail: up to 70 reads a dot (7 rows of 10), on these two kinds only; tiles of 6 (108 reads) were a little closer
// to the unbounded texture in tests, not visibly
const int TILE = 4;
const int WARM = 3;
const int SPAN = 10;   // TILE + 2 WARM columns
vec3 diffuse(vec2 at, float px, float steps, float colour, bool atkinson) {
  vec3 e0[SPAN];   // the errors carried to this row, the next and the one after, by column
  vec3 e1[SPAN];
  vec3 e2[SPAN];
  for (int j = 0; j < SPAN; j++) {
    e0[j] = vec3(0.0);
    e1[j] = vec3(0.0);
    e2[j] = vec3(0.0);
  }
  vec2 tile = floor(at / float(TILE)) * float(TILE);   // its lower left dot
  float top = tile.y + float(TILE + WARM - 1);        // the first row run (rows run down the picture, so y falls)
  float left = tile.x - float(WARM);
  // the shares of the error to the dot after, the one after that and the one back in the row below; and to the dot
  // below, the one after it and the one two rows below
  vec3 wa = atkinson ? vec3(0.125) : vec3(0.4375, 0.0, 0.1875);
  vec3 wb = atkinson ? vec3(0.125) : vec3(0.3125, 0.0625, 0.0);
  vec3 last = vec3(0.0);
  for (int r = 0; r < TILE + WARM; r++) {
    float y = top - float(r);
    if (y < at.y) break;
    for (int j = 0; j < SPAN; j++) {
      float x = left + float(j);
      if (y == at.y && x > at.x) break;
      vec3 c = textureLod(uTex, clamp((vec2(x, y) + 0.5) * px, vec2(0.5), uRes - 0.5) / uRes, 0.0).rgb;
      vec3 v = mix(vec3(dot(c, LUMA)), c, colour) + e0[j];
      vec3 o = clamp(floor(v * steps + 0.5) / steps, 0.0, 1.0);
      vec3 d = v - o;
      if (j + 1 < SPAN) {
        e0[j + 1] += wa.x * d;
        e1[j + 1] += wb.y * d;
      }
      if (j + 2 < SPAN) e0[j + 2] += wa.y * d;
      if (j > 0) e1[j - 1] += wa.z * d;
      e1[j] += wb.x * d;
      e2[j] += wb.z * d;
      last = o;
    }
    for (int j = 0; j < SPAN; j++) {
      e0[j] = e1[j];
      e1[j] = e2[j];
      e2[j] = vec3(0.0);
    }
  }
  return last;
}
void main() {
  // whole pixels per dot, so dots stay square and crisp; at 720 high a whole size is unchanged
  float px = max(1.0, floor(P_size * uScale + 0.5));
  float steps = floor(P_levels + 0.5) - 1.0;
  float colour = P_colour;   // a wired colour between its marks blends the two, on purpose, as gradient's radial does
  float kind = floor(P_kind + 0.5);
  vec2 at = floor(gl_FragCoord.xy / px);
  vec3 c = texture(uTex, (at + 0.5) * px / uRes).rgb;
  c = mix(vec3(dot(c, LUMA)), c, colour);
  if (kind < 0.5) {
    outColor = opaque(clamp(floor(c * steps + bayer4(at) + 0.5 / 16.0) / steps, 0.0, 1.0));
  } else if (kind < 2.5) {
    // 1: interleaved gradient noise, even and with no grid; 2: thresholds rising across diagonal lines four dots apart,
    // so tones are lines of a width
    float t = kind < 1.5 ? fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715))))
      : (mod(at.x + at.y, 4.0) + 0.5) / 4.0;
    outColor = opaque(clamp(floor(c * steps + t) / steps, 0.0, 1.0));
  } else {
    // 3: Floyd–Steinberg; 4: Atkinson
    outColor = opaque(diffuse(at, px, steps, colour, kind > 3.5));
  }
}`,

  // rows shifted along the angle by a sine running across them, travelling at speed cycles a second
  wave: `const float TAU = 6.28318531;
void main() {
  float amount = P_amount * uScale;
  float len = P_size * uScale;
  float speed = P_speed;
  float a = radians(P_angle);
  vec2 along = vec2(cos(a), sin(a));
  // the phase in whole cycles is wrapped, so sin keeps its precision however long the clip runs
  float shift = amount * sin(TAU * fract(dot(gl_FragCoord.xy, vec2(-along.y, along.x)) / len - speed * uTime));
  outColor = opaque(texture(uTex, (gl_FragCoord.xy + shift * along) / uRes).rgb);
}`,

  // zoomed and turned about the picture's centre, keeping its shape, then moved by x picture widths and y heights
  move: `void main() {
  float zoom = P_zoom;
  float a = radians(P_turn);
  vec2 shift = vec2(P_x, P_y);
  float tile = P_tile;   // a wired tile between its marks fades the repeats in, on purpose, as gradient's radial does
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  // back from this pixel to where it was in the picture: from the centre in picture heights, so turning keeps the shape
  vec2 p = (gl_FragCoord.xy / uRes - 0.5 - shift) * aspect;
  p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / zoom;
  vec2 uv = p / aspect + 0.5;
  // the repeats and the black outside are made here, whatever the texture's wrap mode
  vec3 c = texture(uTex, fract(uv)).rgb;
  bool inside = all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)));
  outColor = opaque(mix(inside ? c : vec3(0.0), c, tile));
}`,

  // a tape played back: colour smeared sideways, a band of tracking noise rolling up, rows jittering, grain. All of it
  // is a hash of position and time, and grows with amount. Sizes below are in pixels of a picture 720 high, at amount 0.6.
  vhs: `const int TAPS = 8;
void main() {
  float amount = P_amount;
  // + 0.125: an export frame's time, i / 30 as a float, can fall just under frame i and floor would take the one before
  float frame = floor(uTime * 30.0 + 0.125);
  vec2 cell = floor(gl_FragCoord.xy / uScale);   // the pixel of a picture 720 high this one falls in
  vec2 uv = gl_FragCoord.xy / uRes;
  // the tracking band, 8% of the height (whole across 6%, gone by 10%), rolling up the picture every four seconds;
  // a quarter of the way up at time 0, so a still picture shows it
  float band = 1.0 - smoothstep(0.03, 0.05, abs(uv.y - (fract(uTime * 0.25 + 0.3) * 1.2 - 0.1)));
  // every row off sideways by up to 3, the band's rows torn by up to 30
  float tear = (lattice(vec3(-1.0, cell.y, frame)) - 0.5) * 2.0;
  uv.x += tear * amount * mix(5.0, 50.0, band) * uScale / uRes.x;
  // brightness from this pixel, colour from the run of 14 pixels to its left
  vec3 c = texture(uTex, uv).rgb;
  vec3 smear = vec3(0.0);
  for (int i = 0; i < TAPS; i++) smear += texture(uTex, uv - vec2((float(i) + 1.0) / float(TAPS) * 24.0 * amount * uScale / uRes.x, 0.0)).rgb;
  smear /= float(TAPS);
  c = smear + dot(c - smear, LUMA);
  // grain of up to 8% of full brightness; in the band, streaks of white over the torn rows
  c += (lattice(vec3(cell, frame)) - 0.5) * 0.267 * amount;
  float streak = smoothstep(0.45, 0.85, lattice(vec3(floor(cell.x / 6.0), cell.y, frame + 0.5)));
  c = mix(c, vec3(1.0), streak * min(1.0, 1.4 * amount * band));
  outColor = opaque(c);
}`,

  // brightness l picks the colours map's colour at (l, l), on its diagonal from the bottom-left corner (dark) to the
  // top-right (bright), so a ramp left to right and one bottom to top (a new gradient, angle 90) both work
  palette: `void main() {
  float amount = P_amount * k_colours;
  vec3 c = texture(uTex, gl_FragCoord.xy / uRes).rgb;
  float l = clamp(dot(c, LUMA), 0.0, 1.0);
  vec3 pick = texture(m_colours, vec2(l)).rgb;
  outColor = opaque(mix(c, pick, amount));
}`,

  // The makers draw from nothing. Every size is measured in picture heights, so a picture looks the same at any
  // resolution, and white is 1 so the picture works as a map.
  fill: `void main() {
  outColor = opaque(hsv(P_hue, P_saturation, P_brightness));
}`,

  gradient: `void main() {
  float a = radians(P_angle);
  float radial = P_radial;
  float n = floor(P_repeat + 0.5);
  float colour = P_colour;
  float from = P_hue;
  float to = P_hue2;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;   // from the centre, in picture heights
  vec2 corner = 0.5 * vec2(uRes.x / uRes.y, 1.0);
  vec2 d = vec2(cos(a), sin(a));
  // 0 on one edge of the picture to 1 on the opposite one, along the angle; or 0 at the centre to 1 at the corners
  float along = clamp(0.5 + dot(p, d) / (2.0 * dot(corner, abs(d))), 0.0, 1.0);
  float t = mix(along, length(p) / length(corner), radial);
  // n ramps, each 0 to 1, with 1 kept at the far end
  t *= n;
  t -= min(floor(t), n - 1.0);
  outColor = opaque(mix(vec3(t), hsv(mix(from, to, t), 1.0, 1.0), colour));
}`,

  shape: `const float TAU = 6.28318531;
void main() {
  float sides = floor(P_sides + 0.5);
  float r = 0.5 * P_size;
  float soft = P_soft;
  float ring = P_ring;
  vec2 at = vec2(P_x, P_y);
  float n = floor(P_repeat + 0.5);
  // n by n tiles, each the picture made n times smaller; p runs from the shape's centre, in tile heights
  vec2 p = (fract(gl_FragCoord.xy / uRes * n) - at) * vec2(uRes.x / uRes.y, 1.0);
  // how far out from the centre: a circle, or the furthest of the polygon's edges (a flat one at the bottom)
  float d = length(p);
  if (sides > 0.5) {
    d = -p.y;
    for (int k = 1; k < 12; k++) {
      if (float(k) >= sides) break;
      float e = TAU * float(k) / sides;
      d = max(d, dot(p, vec2(sin(e), -cos(e))));
    }
  }
  d -= r;
  // an outline ring * r thick, inside the edge; at 1 it is the whole shape (an inner edge of no size would leave a dot)
  if (ring > 0.0 && ring < 1.0) d = abs(d + 0.5 * ring * r) - 0.5 * ring * r;
  // soft is the width of the blurred edge; at least a pixel, so a hard edge is still smooth
  float w = max(0.5 * soft, n / uRes.y);
  outColor = opaque(vec3(1.0 - smoothstep(-w, w, d)));
}`,

  noise: `// value noise, smoothly blended between the lattice points around q
float smooth3(vec3 q) {
  vec3 i = floor(q);
  vec3 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(1.0, 0.0);
  return mix(
    mix(mix(lattice(i), lattice(i + e.xyy), f.x), mix(lattice(i + e.yxy), lattice(i + e.xxy), f.x), f.y),
    mix(mix(lattice(i + e.yyx), lattice(i + e.xyx), f.x), mix(lattice(i + e.yxx), lattice(i + e.xxx), f.x), f.y),
    f.z);
}
void main() {
  float octaves = floor(P_detail + 0.5);
  // scale cells across the height; time is the third axis, so the noise moves through itself at speed
  vec3 q = vec3(gl_FragCoord.xy / uRes.y * P_scale, uTime * P_speed);
  float sum = 0.0;
  float amp = 1.0;
  float total = 0.0;
  for (int k = 0; k < 6; k++) {
    if (float(k) >= octaves) break;
    sum += amp * smooth3(q);
    total += amp;
    amp *= 0.5;
    q = q * 2.0 + 19.19;   // each octave finer, and shifted so the lattices do not line up
  }
  outColor = opaque(vec3(sum / total));
}`,

  // the packs' bodies (src/effects)
  ...(Object.fromEntries(Object.entries(PACK as Record<string, Effect>).map(([type, e]) => [type, e.glsl])) as Record<PackType, string>),
};
