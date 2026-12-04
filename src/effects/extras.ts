import type { Effect } from './pack';

// GLSL shared by more than one body below.
// The brightness gradient at a pixel, a Sobel with its taps d pixels apart; its length is 4 across a step from black to white.
const SOBEL = `float lumAt(vec2 px) { return dot(texture(uTex, px / uRes).rgb, LUMA); }
vec2 sobel(vec2 px, float d) {
  float tl = lumAt(px + vec2(-d, d)), t = lumAt(px + vec2(0.0, d)), tr = lumAt(px + vec2(d, d));
  float l = lumAt(px - vec2(d, 0.0)), r = lumAt(px + vec2(d, 0.0));
  float bl = lumAt(px - vec2(d, d)), b = lumAt(px - vec2(0.0, d)), br = lumAt(px + vec2(d, -d));
  return vec2(tr + 2.0 * r + br - tl - 2.0 * l - bl, tl + 2.0 * t + tr - bl - 2.0 * b - br);
}`;
// How near a colour is to a hue (degrees): 1 within range of it, falling to 0 over a width that grows with soft.
// Greys, whites and near-blacks have no hue to speak of and count as far.
const NEAR = `float near(vec3 c, float hue, float range, float soft) {
  float hi = max(c.r, max(c.g, c.b));
  float chroma = hi - min(c.r, min(c.g, c.b));
  float k = max(chroma, 1e-4);
  float h = hi == c.r ? (c.g - c.b) / k : hi == c.g ? 2.0 + (c.b - c.r) / k : 4.0 + (c.r - c.g) / k;
  float off = abs(mod(h * 60.0 - hue + 180.0, 360.0) - 180.0);
  return (1.0 - smoothstep(range, range + 2.0 + 60.0 * soft, off)) * smoothstep(0.02, 0.06 + 0.2 * soft, chroma);
}`;
// Lines of a mask's main: m, its selection (sel, of a colour c) averaged over a disc that widens with the local soft
// (12 taps on a golden-angle spiral, out to 10 pixels), so lone specks fade and the edge is soft; then turned inside out
// as far as the local invert says.
const spread = (sel: string) => `  float radius = soft * 10.0 * uScale;
  float m = 0.0;
  for (int i = 0; i < 12; i++) {
    float r = sqrt((float(i) + 0.5) / 12.0) * radius;
    float a = float(i) * 2.39996323;
    vec3 c = texture(uTex, (gl_FragCoord.xy + r * vec2(cos(a), sin(a))) / uRes).rgb;
    m += ${sel};
  }
  m /= 12.0;
  outColor = opaque(vec3(mix(m, 1.0 - m, invert)));`;

// filled by Task 9 of docs/superpowers/plans/2026-12-03-desin-effects-library.md
export const extras = {
  // Each line's height at a column is its own row's brightness there. Lines lower down are nearer and their ridges are
  // solid, hiding the lines behind, so a pixel looks at the lines that can reach it, nearest first.
  lines: {
    group: 'look',
    sliders: [['size', 3, 40, 1, 10], ['height', 0, 16, 0.1, 6], ['width', 0.5, 6, 0.1, 1.5], ['colour', 0, 1, 0.01, 1]],
    hint: 'The picture as stacked lines that rise where it is bright.',
    glsl: `const int ROWS = 24;
void main() {
  float s = max(P_size * uScale, 1.0);   // the gap between lines, in pixels
  float lift = P_height * s;             // how far white rises: height gaps, so ROWS lines always reach
  float hw = 0.5 * P_width * uScale;     // half a line's width
  float colour = P_colour;
  vec2 at = gl_FragCoord.xy;
  float d = max(uScale, 0.5);            // half the step a line's slope is measured over
  vec3 c = vec3(0.0);
  float cover = 0.0;                     // how much of this pixel the lines in front already hide
  // the lowest line that can rise this high, then each one up to the line just above this pixel
  float first = ceil((at.y - lift - hw - 1.0) / s - 0.5);
  for (int k = 0; k < ROWS; k++) {
    float base = (first + float(k) + 0.5) * s;
    if (base > at.y + hw + 1.0) break;
    // textureLod: this loop ends at a different step from pixel to pixel
    vec3 a = textureLod(uTex, vec2(at.x - d, base) / uRes, 0.0).rgb;
    vec3 b = textureLod(uTex, vec2(at.x + d, base) / uRes, 0.0).rgb;
    float la = dot(a, LUMA), lb = dot(b, LUMA);
    float h = base + lift * 0.5 * (la + lb);
    float slope = lift * (lb - la) / (2.0 * d);
    // the distance across the line, not straight down to it, so steep peaks stay as thick as the flats
    float dist = (at.y - h) / sqrt(1.0 + slope * slope);
    float ink = clamp(hw + 0.5 - abs(dist), 0.0, 1.0);
    float solid = max(ink, clamp(0.5 - dist, 0.0, 1.0) * clamp(at.y - base + 0.5, 0.0, 1.0));
    // the picture's own colour at full strength; where it is nearly black, white
    vec3 own = 0.5 * (a + b);
    float m = max(own.r, max(own.g, own.b));
    vec3 tint = mix(vec3(1.0), own / max(m, 1e-3), colour * smoothstep(0.02, 0.15, m));
    c += (1.0 - cover) * ink * tint;
    cover += (1.0 - cover) * solid;
  }
  outColor = opaque(clamp(c, 0.0, 1.0));
}`,
  },

  negative: {
    group: 'tone',
    sliders: [['amount', 0, 1, 0.01, 1], ['level', 0, 1, 0.01, 0], ['colour', 0, 1, 0.01, 1]],
    hint: 'The colours turned inside out, like a film negative.',
    glsl: `void main() {
  float amount = P_amount;
  float level = P_level;
  float colour = P_colour;
  vec3 c = texture(uTex, gl_FragCoord.xy / uRes).rgb;
  float l = dot(c, LUMA);
  // every colour to its opposite, or only the brightness turned over with the colours kept
  vec3 inv = mix(c + 1.0 - 2.0 * l, 1.0 - c, colour);
  // only what is brighter than level turns over (a solarised print); at 0, everything
  float k = amount * smoothstep(level - 0.05, level, l);
  outColor = opaque(clamp(mix(c, inv, k), 0.0, 1.0));
}`,
  },

  leak: {
    group: 'tone',
    sliders: [['amount', 0, 1, 0.01, 0.8], ['angle', 0, 360, 1, 20], ['size', 0.05, 2, 0.01, 0.6], ['hue', 0, 360, 1, 25],
      ['speed', 0, 2, 0.01, 0.3]],
    hint: 'A warm glow of light leaking in from one edge.',
    glsl: `// smooth value noise along a line, from the lattice, so it stays steady however far x runs
float drift(float x, float seed) {
  float i = floor(x);
  float f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(lattice(vec3(i, seed, 0.0)), lattice(vec3(i + 1.0, seed, 0.0)), f);
}
void main() {
  float amount = P_amount;
  float a = radians(P_angle);
  float size = max(P_size, 0.01);
  float hue = P_hue;
  float t = uTime * P_speed;
  vec3 c = texture(uTex, gl_FragCoord.xy / uRes).rgb;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;   // from the centre, in picture heights
  vec2 d = vec2(cos(a), sin(a));                      // toward the edge the light comes in from
  // how far in from that edge (0 on it), and where along it, in picture heights
  float depth = dot(0.5 * vec2(uRes.x / uRes.y, 1.0), abs(d)) - dot(p, d);
  float across = dot(p, vec2(-d.y, d.x));
  // it reaches further in at some places along the edge than others, and drifts and breathes over time
  float reach = size * (0.5 + drift(across * 2.0 + t, 1.0)) * (0.75 + 0.5 * drift(t * 0.5, 2.0));
  float glow = exp(-2.5 * depth / reach) * (0.4 + 0.6 * drift(across * 3.5 - t * 0.7, 3.0));
  // pale and hot at the edge, deeper further in; laid on as light (screen), so it never clips
  vec3 tint = mix(hsv(hue - 20.0, 1.0, 1.0), hsv(hue + 25.0, 0.45, 1.0), glow);
  outColor = opaque(1.0 - (1.0 - c) * (1.0 - clamp(1.2 * amount * glow * tint, 0.0, 1.0)));
}`,
  },

  isolate: {
    group: 'tone',
    sliders: [['hue', 0, 360, 1, 0], ['range', 0, 180, 1, 25], ['soft', 0, 1, 0.01, 0.3], ['amount', 0, 1, 0.01, 1]],
    hint: 'One colour kept, everything else turned grey.',
    glsl: `${NEAR}
void main() {
  float hue = P_hue;
  float range = P_range;
  float soft = P_soft;
  float amount = P_amount;
  vec3 c = texture(uTex, gl_FragCoord.xy / uRes).rgb;
  float keep = near(c, hue, range, soft);
  outColor = opaque(mix(c, vec3(dot(c, LUMA)), amount * (1.0 - keep)));
}`,
  },

  // The picture as it is, with light added: its outlines, crisp; a glow round them, from how much the brightness
  // varies near each pixel (highest on an outline, growing with its contrast); and a flare where the outlines are
  // strongest: that variation squared, over a disc (bloom) and along the row (streak). 49 reads a pixel.
  // ponytail: 12 streak taps each side, up to 10 size apart; a light smaller than that gap can flicker in the streak
  // as it moves. More taps if the controller's contact sheet shows it.
  aura: {
    group: 'tone',
    sliders: [['amount', 0, 1, 0.01, 0.6], ['size', 2, 64, 1, 16], ['flare', 0, 1, 0.01, 0.6], ['hue', 0, 360, 1, 300],
      ['spread', 0, 360, 1, 90], ['speed', -1, 1, 0.01, 0.15]],
    hint: 'Glowing coloured outlines over the picture, with a flare.',
    glsl: `const int RING = 16;
const int STREAK = 12;
${SOBEL}
void main() {
  float amount = P_amount;
  float size = max(P_size * uScale, 1.0);
  float flare = P_flare;
  float hue = P_hue;
  float spread = P_spread;
  float speed = P_speed;
  vec2 at = gl_FragCoord.xy;
  vec3 c = texture(uTex, at / uRes).rgb;
  float here = dot(c, LUMA);
  float line = smoothstep(0.03, 0.2, 0.25 * length(sobel(at, 1.5 * uScale)));
  // a disc of size: weighted toward the middle for the glow, evenly for the wider bloom
  float gw = 0.0, g1 = 0.0, g2 = 0.0, e1 = 0.0, e2 = 0.0;
  for (int i = 0; i < RING; i++) {
    float u = (float(i) + 0.5) / float(RING);   // the share of the disc inside this tap's radius
    float a = float(i) * 2.39996323;
    float v = lumAt(at + sqrt(u) * size * vec2(cos(a), sin(a)));
    float w = exp(-4.0 * u);
    gw += w; g1 += w * v; g2 += w * v * v;
    e1 += v; e2 += v * v;
  }
  g1 /= gw;
  e1 /= float(RING);
  float glow = smoothstep(0.04, 0.7, 2.0 * sqrt(max(g2 / gw - g1 * g1, 0.0)));
  float bloom = 4.0 * max(e2 / float(RING) - e1 * e1, 0.0);
  // along this row, out to 2 to 10 times size each way as flare grows, nearer taps counting more
  float reach = size * (2.0 + 8.0 * flare);
  float sw = 1.0, s1 = here, s2 = here * here;
  for (int i = 0; i < STREAK; i++) {
    float u = (float(i) + 0.5) / float(STREAK);
    float w = 1.0 - u;
    float v1 = lumAt(at + vec2(u * reach, 0.0));
    float v2 = lumAt(at - vec2(u * reach, 0.0));
    sw += 2.0 * w; s1 += w * (v1 + v2); s2 += w * (v1 * v1 + v2 * v2);
  }
  s1 /= sw;
  float streak = 4.0 * max(s2 / sw - s1 * s1, 0.0);
  // the hue drifts across the picture (spread degrees a picture height) and round the colour wheel over time
  vec2 p = (at - 0.5 * uRes) / uRes.y;
  float h = hue + spread * dot(p, vec2(0.8, 0.6)) + 360.0 * fract(speed * uTime);
  vec3 light = hsv(h, 0.7, 1.0) * line + hsv(h, 1.0, 1.0) * 0.8 * glow
             + flare * (mix(hsv(h, 1.0, 1.0), vec3(1.0), 0.4) * bloom + hsv(h + 40.0, 0.8, 1.0) * 1.5 * streak);
  // amount squared: 0.6 lays the outlines on, 1 nearly three times as bright, so a beat makes them flash
  outColor = opaque(clamp(c + 4.0 * amount * amount * light, 0.0, 1.0));
}`,
  },

  // The masks: white where the picture is selected, black elsewhere, to wire into any slider or into mix's amount.
  bycolour: {
    group: 'blend',
    label: 'by colour',
    sliders: [['hue', 0, 360, 1, 0], ['range', 0, 180, 1, 25], ['soft', 0, 1, 0.01, 0.3], ['invert', 0, 1, 1, 0]],
    hint: 'White where the picture is near one colour.',
    glsl: `${NEAR}
void main() {
  float hue = P_hue;
  float range = P_range;
  float soft = P_soft;
  float invert = P_invert;
${spread('near(c, hue, range, soft)')}
}`,
  },

  bylight: {
    group: 'blend',
    label: 'by light',
    sliders: [['low', 0, 1, 0.01, 0.6], ['high', 0, 1, 0.01, 1], ['soft', 0, 1, 0.01, 0.2], ['invert', 0, 1, 1, 0]],
    hint: 'White where the picture is between two brightnesses.',
    glsl: `// 1 between lo and hi, fading to 0 over f beyond each
float band(float l, float lo, float hi, float f) { return smoothstep(lo - f, lo, l) * (1.0 - smoothstep(hi, hi + f, l)); }
void main() {
  float low = P_low;
  float high = P_high;
  float soft = P_soft;
  float invert = P_invert;
  // whichever way round the two levels are
  float lo = min(low, high);
  float hi = max(low, high);
  float f = 0.01 + 0.2 * soft;
${spread('band(dot(c, LUMA), lo, hi, f)')}
}`,
  },

  byedge: {
    group: 'blend',
    label: 'by edges',
    sliders: [['size', 1, 16, 0.5, 2], ['level', 0, 1, 0.01, 0.1], ['soft', 0, 1, 0.01, 0.3], ['invert', 0, 1, 1, 0]],
    hint: 'White on the outlines of the picture, black elsewhere.',
    glsl: `${SOBEL}
void main() {
  float d = P_size * uScale;
  float level = P_level;
  float soft = P_soft;
  float invert = P_invert;
  // an outline's strength: 1 across a step from black to white; level is how strong one must be to count
  float e = 0.25 * length(sobel(gl_FragCoord.xy, d));
  float m = smoothstep(level, level + 0.01 + 0.4 * soft, e);
  outColor = opaque(vec3(mix(m, 1.0 - m, invert)));
}`,
  },

  // The makers below draw white or coloured on black, to be laid over a picture with mix in add mode.
  meter: {
    group: 'make',
    inputs: 0,
    sliders: [['value', 0, 1, 0.01, 0.6], ['segments', 0, 32, 1, 10], ['size', 0.05, 1.5, 0.01, 0.5], ['angle', 0, 360, 1, 0],
      ['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.12]],
    hint: 'A bar gauge that fills with its value.',
    glsl: `void main() {
  float value = P_value;
  float n = floor(P_segments + 0.5);
  float len = 0.5 * P_size * uRes.y;   // half the bar's length, in pixels
  float a = radians(P_angle);
  vec2 at = vec2(P_x, P_y);
  // this pixel in the bar's own frame: along it from its middle, and across
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * (gl_FragCoord.xy - at * uRes);
  float thick = max(len / 12.0, uScale);   // half its thickness
  float box = max(abs(q.x) - len, abs(q.y) - thick);
  float along = q.x + len;
  // solid (0 segments) filling smoothly, or n segments with gaps, the one at the fill's end part lit
  float d = box;
  float lit = clamp(value * 2.0 * len - along + 0.5, 0.0, 1.0);
  if (n >= 1.0) {
    float pitch = 2.0 * len / n;
    float cell = floor(along / pitch);
    d = max(box, abs(along - (cell + 0.5) * pitch) - 0.35 * pitch);
    lit = clamp(value * n - cell, 0.0, 1.0);
  }
  float body = clamp(0.5 - d, 0.0, 1.0);
  // the empty part shows dim, and a thin frame runs round the whole bar
  float frame = clamp(0.5 - abs(box - 3.0 * uScale) + 0.5 * uScale, 0.0, 1.0);
  outColor = opaque(vec3(max(body * mix(0.15, 1.0, lit), 0.5 * frame)));
}`,
  },

  target: {
    group: 'make',
    inputs: 0,
    sliders: [['size', 0.02, 1, 0.01, 0.3], ['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.5], ['angle', 0, 360, 1, 0],
      ['speed', -1, 1, 0.01, 0], ['width', 0.5, 8, 0.1, 2]],
    hint: 'An aiming mark: corner brackets and a crosshair.',
    glsl: `const float TAU = 6.28318531;
// the distance from p to the segment from a to b
float toSeg(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  return length(p - a - ab * clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0));
}
void main() {
  float s = 0.5 * P_size * uRes.y;   // half the side of the square the brackets mark, in pixels
  vec2 at = vec2(P_x, P_y);
  // turned by angle, and by speed turns a second
  float a = radians(P_angle) + TAU * fract(P_speed * uTime);
  float hw = 0.5 * P_width * uScale;   // half a line's width
  vec2 p = mat2(cos(a), -sin(a), sin(a), cos(a)) * (gl_FragCoord.xy - at * uRes);
  // folded into one quarter, as all four are alike: a bracket at the corner, an arm of the crosshair along each axis
  // with a gap at the middle
  vec2 f = abs(p);
  float arm = 0.35 * s;
  float d = min(toSeg(f, vec2(s - arm, s), vec2(s)), toSeg(f, vec2(s, s - arm), vec2(s)));
  d = min(d, min(toSeg(f, vec2(0.25 * s, 0.0), vec2(0.7 * s, 0.0)), toSeg(f, vec2(0.0, 0.25 * s), vec2(0.0, 0.7 * s))));
  // and a dot at the centre
  d = min(d, length(p) - 0.5 * hw);
  outColor = opaque(vec3(clamp(hw + 0.5 - d, 0.0, 1.0)));
}`,
  },

  // A camera one unit above a floor, looking straight down at tilt 0 (a flat grid on the screen) and level with the
  // floor at tilt 1 (the horizon across the middle). The grid's cells are size units; it scrolls toward the viewer.
  grid: {
    group: 'make',
    inputs: 0,
    sliders: [['size', 0.02, 1, 0.01, 0.2], ['tilt', 0, 1, 0.01, 0.9], ['speed', -4, 4, 0.01, 1], ['width', 0.5, 6, 0.1, 1.5],
      ['glow', 0, 1, 0.01, 0.6], ['hue', 0, 360, 1, 300]],
    hint: 'A glowing line grid, flat or tilted back to a horizon.',
    glsl: `// one axis of the grid: a sharp line and its glow, fading to their average where cells are too small to draw
float gridLine(float g, float hw, float glow) {
  float fw = max(fwidth(g), 1e-4);       // grid units a pixel
  float d = abs(fract(g + 0.5) - 0.5);   // to the nearest line, in grid units
  float k = 0.02 + 0.1 * glow;           // the glow's reach, in grid units
  float drawn = clamp(hw + 0.5 - d / fw, 0.0, 1.0) + glow * exp(-d / k);
  float average = min(1.0, 2.0 * hw * fw) + glow * 2.0 * k;
  return mix(drawn, average, smoothstep(0.15, 0.5, fw));
}
void main() {
  float size = max(P_size, 0.01);
  float b = radians(90.0 * (1.0 - P_tilt));   // how far the camera looks down from level
  float speed = P_speed;
  float hw = 0.5 * P_width * uScale;
  float glow = P_glow;
  float hue = P_hue;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;   // from the centre, in picture heights
  vec3 ray = vec3(p.x, p.y * cos(b) - sin(b), p.y * sin(b) + cos(b));
  // how far along the ray the floor is; at and above the horizon, as good as never
  float t = 1.0 / max(-ray.y, 1e-4);
  vec2 g = vec2(ray.x, ray.z) * t / size;
  g.y += fract(speed * uTime);
  float lit = max(gridLine(g.x, hw, glow), gridLine(g.y, hw, glow));
  // the floor fades into the distance; a glow lies along the horizon
  float fade = exp(-0.06 * (t - 1.0));
  float horizon = glow * exp(-25.0 * abs(ray.y));
  outColor = opaque(clamp(hsv(hue, 0.85, 1.0) * (lit * fade + horizon), 0.0, 1.0));
}`,
  },
} satisfies Record<string, Effect>;
