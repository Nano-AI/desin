import type { PictureType } from '../model/types';

export type ShaderType = Exclude<PictureType, 'source' | 'out'>;

// ascii glyphs from dark to bright; the engine draws its atlas in this order
export const GLYPHS = ' .:-=+*#%@';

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
// every effect ends here; the zero term keeps uTime, uBeat and uScale in use where the effect ignores them
vec4 opaque(vec3 c) { return vec4(c, 1.0 + 0.0 * (uTime + uBeat + uScale)); }
`;

export const SHADERS: Record<ShaderType, string> = {
  ascii: HEAD + `uniform sampler2D uAtlas;
uniform float u_size;
uniform float u_green;
const float COUNT = ${GLYPHS.length}.0;
void main() {
  // the cell height snaps to whole pixels so glyph rows stay crisp; at 720 high a whole size is unchanged
  float h = max(1.0, floor(u_size * uScale + 0.5));
  vec2 cell = vec2(h * 0.6, h);
  vec2 at = floor(gl_FragCoord.xy / cell);
  vec3 c = texture(uTex, (at + 0.5) * cell / uRes).rgb;
  float l = dot(c, LUMA);
  float idx = floor(clamp(l, 0.0, 0.999) * COUNT);
  vec2 f = fract(gl_FragCoord.xy / cell);
  // explicit gradients: fract() jumps at cell edges would otherwise pick the wrong mip level
  float ink = textureGrad(uAtlas, vec2((idx + f.x) / COUNT, f.y), vec2(1.0 / (cell.x * COUNT), 0.0), vec2(0.0, 1.0 / cell.y)).r;
  vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.05);
  vec3 tint = mix(own, vec3(64.0, 255.0, 115.0) / 255.0, u_green);
  outColor = opaque(tint * min(1.0, ink * 1.7));
}`,

  glitch: HEAD + `uniform float u_amount;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float t = floor(uTime * 10.0);
  float band = floor(uv.y * mix(5.0, 36.0, hash(t * 1.7)));
  float on = step(1.0 - u_amount * 0.7, hash(band * 13.1 + t));
  float shift = (hash(band * 5.3 + t * 3.7) - 0.5) * 0.5 * u_amount * on;
  vec2 block = floor(uv * vec2(8.0, 5.0));
  float jump = hash(block.x * 7.0 + block.y * 31.0 + t * 1.3);
  if (jump > 1.0 - u_amount * 0.12) uv += (vec2(hash(jump * 9.0), hash(jump * 5.0)) - 0.5) * 0.3 * u_amount;
  uv.x += shift;
  float split = 0.012 * u_amount + abs(shift) * 0.25;
  vec3 c = vec3(texture(uTex, uv + vec2(split, 0.0)).r, texture(uTex, uv).g, texture(uTex, uv - vec2(split, 0.0)).b);
  c += (hash(floor(uv.y * uRes.y * 0.5 / uScale) + t) - 0.5) * 0.3 * u_amount * on;
  outColor = opaque(c);
}`,

  crt: HEAD + `uniform float u_amount;
void main() {
  vec2 p = gl_FragCoord.xy / uRes * 2.0 - 1.0;
  p *= 1.0 + u_amount * 0.09 * p.yx * p.yx;
  vec2 uv = p * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { outColor = opaque(vec3(0.0)); return; }
  float fringe = 0.0025 * u_amount;
  vec3 c = vec3(texture(uTex, uv + vec2(fringe, 0.0)).r, texture(uTex, uv).g, texture(uTex, uv - vec2(fringe, 0.0)).b);
  vec3 halo = texture(uTex, uv + vec2(0.004, 0.0)).rgb + texture(uTex, uv - vec2(0.004, 0.0)).rgb
            + texture(uTex, uv + vec2(0.0, 0.006)).rgb + texture(uTex, uv - vec2(0.0, 0.006)).rgb;
  c += halo * 0.12 * u_amount;
  c *= 1.0 - u_amount * 0.35 * (0.5 + 0.5 * sin(gl_FragCoord.y * 1.5708 / uScale));
  c *= 1.0 - u_amount * 0.25 * dot(p, p);
  outColor = opaque(c * (1.0 + 0.25 * u_amount));
}`,

  pixelate: HEAD + `uniform float u_size;
void main() {
  float block = u_size * uScale;
  vec2 at = floor(gl_FragCoord.xy / block);
  outColor = opaque(texture(uTex, (at + 0.5) * block / uRes).rgb);
}`,

  colour: HEAD + `uniform float u_hue;
uniform float u_saturation;
uniform float u_levels;
void main() {
  vec3 c = texture(uTex, gl_FragCoord.xy / uRes).rgb;
  // rotate about the grey axis
  vec3 k = vec3(0.57735027);
  float a = radians(u_hue);
  c = c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a));
  c = clamp(mix(vec3(dot(c, LUMA)), c, u_saturation), 0.0, 1.0);
  float steps = u_levels - 1.0;
  outColor = opaque(floor(c * steps + 0.5) / steps);
}`,

  // ponytail: one pass of 16 taps on a golden-angle spiral; a separable two-pass blur if large sizes look grainy
  glow: HEAD + `uniform float u_amount;
uniform float u_size;
const int TAPS = 16;
vec3 bright(vec2 uv) {
  vec3 c = texture(uTex, uv).rgb;
  return c * smoothstep(0.5, 1.0, dot(c, LUMA));
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * u_size * uScale;
    float a = float(i) * 2.39996323;
    sum += bright(uv + r * vec2(cos(a), sin(a)) / uRes);
  }
  outColor = opaque(texture(uTex, uv).rgb + u_amount * sum / float(TAPS));
}`,

  rgbsplit: HEAD + `uniform float u_amount;
uniform float u_angle;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float a = radians(u_angle);
  vec2 d = vec2(cos(a), sin(a)) * u_amount * 0.03 * uRes.x / uRes;
  outColor = opaque(vec3(texture(uTex, uv + d).r, texture(uTex, uv).g, texture(uTex, uv - d).b));
}`,

  mirror: HEAD + `uniform float u_segments;
const float TAU = 6.28318531;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float n = floor(u_segments);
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

  mix: HEAD + `uniform sampler2D uTexB;
uniform float u_amount;
uniform float u_mode;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 a = texture(uTex, uv).rgb;
  vec3 b = texture(uTexB, uv).rgb;
  int m = int(u_mode);
  vec3 blend = m == 0 ? b : m == 1 ? a + b : m == 2 ? a * b : abs(a - b);
  outColor = opaque(mix(a, blend, u_amount));
}`,

  switch: HEAD + `uniform sampler2D uTexB;
uniform float u_every;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 a = texture(uTex, uv).rgb;
  vec3 b = texture(uTexB, uv).rgb;
  outColor = opaque(mod(floor(uBeat / u_every), 2.0) < 0.5 ? a : b);
}`,
};
