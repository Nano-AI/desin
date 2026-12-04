import type { Effect } from './pack';

// GLSL put in front of the bodies that use it.
// A fixed value in 0..1 for each pixel (interleaved gradient noise). A blur's taps are shifted or turned by it, so a long
// blur with too few taps shows a fine, still grain rather than repeated copies; it is the same at a pixel every frame.
const IGN = `float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;
// How much a tap counts in an average: 1, rising to 1 + 24 lights toward white, so bright points keep their light along a
// streak instead of fading into the dark round them.
const WEIGH = `float weigh(vec3 c, float lights) { return 1.0 + 24.0 * lights * smoothstep(0.5, 1.0, dot(c, LUMA)); }
`;
// The picture averaged over a disc r pixels in radius: n taps on a golden-angle spiral, spread evenly over its area and
// turned by turn (0..1 of a circle). At r = 0 every tap is this pixel, so the picture comes back as it was.
const disc = (n: number) => `vec3 disc(vec2 uv, float r, float turn) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${n}; i++) {
    float d = sqrt((float(i) + 0.5) / ${n}.0) * r;
    float a = float(i) * 2.39996323 + turn * 6.28318531;
    sum += texture(uTex, uv + d * vec2(cos(a), sin(a)) / uRes).rgb;
  }
  return sum / ${n}.0;
}
`;

// ponytail: one pass of 48 taps; at the longest settings small lights streak as grain, a two-pass blur if that shows
export const blurs = {
  // taps spread evenly along a line size pixels long through this pixel
  motion: { group: 'blur', hint: 'The picture streaks along one direction.',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 0, 240, 1, 60], ['angle', -180, 180, 1, 0], ['lights', 0, 1, 0.01, 0.5]],
    glsl: `${IGN}${WEIGH}const int TAPS = 48;
void main() {
  float amount = P_amount;
  float len = P_size * uScale;
  float a = radians(P_angle);
  float lights = P_lights;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 along = vec2(cos(a), sin(a)) * len / uRes;
  float j = ign(gl_FragCoord.xy);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < TAPS; i++) {
    vec3 c = texture(uTex, uv + ((float(i) + j) / float(TAPS) - 0.5) * along).rgb;
    float w = weigh(c, lights);
    sum += c * w;
    total += w;
  }
  outColor = opaque(clamp(mix(texture(uTex, uv).rgb, sum / total, amount), 0.0, 1.0));
}` },

  // taps from this pixel in toward the point, size of the way there, so each light streaks outward
  zoomblur: { group: 'blur', label: 'zoom blur', hint: 'The picture streaks out from a point.',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 0, 1, 0.01, 0.3], ['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.5], ['lights', 0, 1, 0.01, 0.5]],
    glsl: `${IGN}${WEIGH}const int TAPS = 48;
void main() {
  float amount = P_amount;
  float size = P_size;
  vec2 at = vec2(P_x, P_y);
  float lights = P_lights;
  vec2 uv = gl_FragCoord.xy / uRes;
  float j = ign(gl_FragCoord.xy);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < TAPS; i++) {
    vec3 c = texture(uTex, at + (uv - at) * (1.0 - size * (float(i) + j) / float(TAPS))).rgb;
    float w = weigh(c, lights);
    sum += c * w;
    total += w;
  }
  outColor = opaque(clamp(mix(texture(uTex, uv).rgb, sum / total, amount), 0.0, 1.0));
}` },

  // taps on an arc of angle degrees round the point, turned in pixels so the arcs are round at any shape of picture
  spin: { group: 'blur', hint: 'The picture blurs in circles round a point.',
    sliders: [['amount', 0, 1, 0.01, 1], ['angle', 0, 90, 1, 12], ['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.5], ['lights', 0, 1, 0.01, 0.5]],
    glsl: `${IGN}${WEIGH}const int TAPS = 48;
void main() {
  float amount = P_amount;
  float arc = radians(P_angle);
  vec2 at = vec2(P_x, P_y) * uRes;
  float lights = P_lights;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = gl_FragCoord.xy - at;
  float j = ign(gl_FragCoord.xy);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float t = ((float(i) + j) / float(TAPS) - 0.5) * arc;
    vec3 c = texture(uTex, (at + mat2(cos(t), sin(t), -sin(t), cos(t)) * p) / uRes).rgb;
    float w = weigh(c, lights);
    sum += c * w;
    total += w;
  }
  outColor = opaque(clamp(mix(texture(uTex, uv).rgb, sum / total, amount), 0.0, 1.0));
}` },

  // band and soft in picture heights: sharp within band / 2 of the middle line, the whole size of blur soft further out
  tiltshift: { group: 'blur', label: 'tilt shift', hint: 'A sharp band, blurred above and below.',
    sliders: [['size', 0, 40, 1, 14], ['y', 0, 1, 0.01, 0.5], ['band', 0, 1, 0.01, 0.3], ['soft', 0, 1, 0.01, 0.25], ['angle', -90, 90, 1, 0]],
    glsl: `${IGN}${disc(48)}void main() {
  float size = P_size * uScale;
  float y = P_y;
  float band = P_band;
  float soft = max(P_soft, 1.0 / uRes.y);
  float a = radians(P_angle);
  vec2 uv = gl_FragCoord.xy / uRes;
  // this pixel's distance from the band's middle line, across it, in picture heights
  float d = abs(dot(gl_FragCoord.xy / uRes.y - vec2(0.5 * uRes.x / uRes.y, y), vec2(-sin(a), cos(a))));
  float r = size * smoothstep(0.5 * band, 0.5 * band + soft, d);
  outColor = opaque(disc(uv, r, ign(gl_FragCoord.xy)));
}` },

  // a disc of taps where the bright ones count up to 1 + 60 lights times as much, so a light fills the whole disc
  bokeh: { group: 'blur', hint: 'Out of focus, bright points become round spots.',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 0, 40, 1, 16], ['lights', 0, 1, 0.01, 0.7], ['level', 0, 0.95, 0.01, 0.6]],
    glsl: `${IGN}const int TAPS = 48;
void main() {
  float amount = P_amount;
  float r = P_size * uScale;
  float lights = P_lights;
  float level = P_level;   // at most 0.95, so smoothstep's edges stay apart
  vec2 uv = gl_FragCoord.xy / uRes;
  float turn = ign(gl_FragCoord.xy) * 6.28318531;
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float d = sqrt((float(i) + 0.5) / float(TAPS)) * r;
    float a = float(i) * 2.39996323 + turn;
    vec3 c = texture(uTex, uv + d * vec2(cos(a), sin(a)) / uRes).rgb;
    float s = smoothstep(level, 1.0, dot(c, LUMA));
    float w = 1.0 + 60.0 * lights * s * s;
    sum += c * w;
    total += w;
  }
  outColor = opaque(clamp(mix(texture(uTex, uv).rgb, sum / total, amount), 0.0, 1.0));
}` },

  // up to eight copies, each size pixels further along the angle and fade dimmer, shown where brighter than what is there
  ghost: { group: 'blur', hint: 'Fading copies of the picture trail off one way.',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 0, 160, 1, 28], ['angle', -180, 180, 1, 0], ['count', 1, 8, 1, 4], ['fade', 0, 1, 0.01, 0.5]],
    glsl: `const int COPIES = 8;
void main() {
  float amount = P_amount;
  float gap = P_size * uScale;
  float a = radians(P_angle);
  float count = P_count;
  float keep = 1.0 - 0.8 * P_fade;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 along = vec2(cos(a), sin(a)) * gap / uRes;
  vec3 c = texture(uTex, uv).rgb;
  float w = amount;
  for (int k = 0; k < COPIES; k++) {
    float n = float(k) + 1.0;
    w *= keep;
    // a count between whole numbers fades its last copy in
    vec3 echo = texture(uTex, uv - n * along).rgb;
    c = max(c, echo * w * clamp(count - n + 1.0, 0.0, 1.0));
  }
  outColor = opaque(c);
}` },

  // a blurred copy laid over the picture: mixed in for a soft focus, screened on for a glow
  soften: { group: 'blur', hint: 'A dreamy haze over the sharp picture.',
    sliders: [['amount', 0, 1, 0.01, 0.6], ['size', 0, 64, 1, 24], ['glow', 0, 1, 0.01, 0.5]],
    glsl: `${IGN}${disc(48)}void main() {
  float amount = P_amount;
  float r = P_size * uScale;
  float glow = P_glow;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  vec3 haze = disc(uv, r, ign(gl_FragCoord.xy));
  vec3 veil = mix(c, haze, amount);
  vec3 lit = 1.0 - (1.0 - c) * (1.0 - haze * amount);
  outColor = opaque(clamp(mix(veil, lit, glow), 0.0, 1.0));
}` },

  // area and soft in picture heights from the point, so the sharp part is round at any shape of picture
  focus: { group: 'blur', hint: 'Sharp round a point, blurring toward the edges.',
    sliders: [['size', 0, 40, 1, 16], ['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.5], ['area', 0, 1, 0.01, 0.25], ['soft', 0, 1, 0.01, 0.35]],
    glsl: `${IGN}${disc(48)}void main() {
  float size = P_size * uScale;
  vec2 at = vec2(P_x, P_y);
  float area = P_area;
  float soft = max(P_soft, 1.0 / uRes.y);
  vec2 uv = gl_FragCoord.xy / uRes;
  float d = length((uv - at) * vec2(uRes.x / uRes.y, 1.0));
  float r = size * smoothstep(area, area + soft, d);
  outColor = opaque(disc(uv, r, ign(gl_FragCoord.xy)));
}` },

  // an unsharp mask on brightness only (no colour fringes); differences under threshold, mostly grain, are left alone
  sharpen: { group: 'blur', hint: 'Crisper detail and edges.',
    sliders: [['amount', 0, 1, 0.01, 0.6], ['size', 0.5, 8, 0.1, 1.5], ['threshold', 0, 0.2, 0.01, 0.02]],
    glsl: `${disc(16)}void main() {
  float gain = 3.0 * P_amount;
  float r = P_size * uScale;
  float threshold = P_threshold;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  float d = dot(c - disc(uv, r, 0.0), LUMA);
  d = sign(d) * max(abs(d) - threshold, 0.0);
  outColor = opaque(clamp(c + gain * d, 0.0, 1.0));
}` },
} satisfies Record<string, Effect>;
