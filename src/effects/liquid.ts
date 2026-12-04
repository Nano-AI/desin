import type { Effect } from './pack';

// value noise, eased between the lattice points round q (as the noise maker's)
const VNOISE = `float vnoise(vec3 q) {
  vec3 i = floor(q);
  vec3 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(1.0, 0.0);
  return mix(
    mix(mix(lattice(i), lattice(i + e.xyy), f.x), mix(lattice(i + e.yxy), lattice(i + e.xxy), f.x), f.y),
    mix(mix(lattice(i + e.yyx), lattice(i + e.xyx), f.x), mix(lattice(i + e.yxx), lattice(i + e.xxx), f.x), f.y),
    f.z);
}
`;

// filled by Task 2 of docs/superpowers/plans/2026-12-03-desin-effects-library.md
export const liquid = {
  // traced back upstream along a current that swirls and never piles up; soft averages the way there into streaks
  flow: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 0.5], ['size', 20, 400, 1, 160], ['speed', 0, 2, 0.01, 0.3], ['soft', 0, 1, 0.01, 0.5]],
    hint: 'The picture drifts along a slow, curling current.',
    glsl: `const int STEPS = 12;
const float PI = 3.14159265;
// the current at q (a swirl is PI across) at phase s: the slope of four crossing waves turned a quarter, so it curls
vec2 current(vec2 q, float s) {
  vec2 g = vec2(1.0, 0.35) * cos(dot(q, vec2(1.0, 0.35)) + s)
    + vec2(-0.55, 1.15) * cos(dot(q, vec2(-0.55, 1.15)) - 1.3 * s + 1.7)
    + 0.5 * vec2(1.6, -1.1) * cos(dot(q, vec2(1.6, -1.1)) + 0.7 * s + 4.1)
    + 0.4 * vec2(0.9, 2.1) * cos(dot(q, vec2(0.9, 2.1)) - 1.1 * s + 2.3);
  return vec2(g.y, -g.x);
}
void main() {
  float amount = P_amount;
  float px = max(P_size * uScale, 1.0);
  float speed = P_speed;
  float soft = P_soft;
  float s = uTime * speed;
  vec2 q = gl_FragCoord.xy * PI / px;
  // at 1 the way back is about one swirl long
  float dt = amount * 2.0 / float(STEPS);
  // each step's tap lands a fixed fraction along it, different per pixel, so streaks from small lights have no gaps
  float j = lattice(vec3(floor(gl_FragCoord.xy), 5.0));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    vec2 v = current(q, s) * dt;
    sum += texture(uTex, (q - j * v) * px / PI / uRes).rgb;
    q -= v;
  }
  vec3 end = texture(uTex, q * px / PI / uRes).rgb;
  outColor = opaque(mix(end, sum / float(STEPS), soft));
}`,
  },

  // rings travel out from the point at speed wavelengths a second; the picture is pushed along each ring's slope
  ripple: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 0.5], ['size', 8, 200, 1, 48], ['speed', 0, 4, 0.01, 1], ['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.5],
      ['fade', 0, 1, 0.01, 0.3]],
    hint: 'Rings spread from a point and bend the picture like water.',
    glsl: `const float TAU = 6.28318531;
void main() {
  float amount = P_amount;
  float len = max(P_size * uScale, 1.0);
  float speed = P_speed;
  vec2 at = vec2(P_x, P_y) * uRes;
  float fade = P_fade;
  vec2 d = gl_FragCoord.xy - at;
  float r = max(length(d), 0.001);
  // the phase in whole cycles is wrapped, so sin keeps its precision however long the clip runs
  float phase = TAU * fract(r / len - speed * uTime);
  // rings die away with distance in picture heights, and come in over the first wavelength, where every direction meets
  float reach = exp(-fade * 4.0 * r / uRes.y) * smoothstep(0.0, len, r);
  float slope = cos(phase) * reach;
  vec3 c = texture(uTex, (gl_FragCoord.xy - d / r * amount * 0.5 * len * slope) / uRes).rgb;
  // light caught on the side of each ring that faces it
  float glint = max(slope, 0.0);
  glint *= glint;
  glint *= glint;
  outColor = opaque(clamp(c + 0.3 * amount * glint, 0.0, 1.0));
}`,
  },

  // each column falls by its own drip length, round at the tip, over a slow sag; bright things leave a trail back up
  melt: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 0.5], ['size', 4, 160, 1, 28], ['speed', 0, 2, 0.01, 0.25], ['drips', 0, 1, 0.01, 0.7]],
    hint: 'Columns of the picture sag and drip downward.',
    glsl: `const int TAPS = 12;
${VNOISE}void main() {
  float amount = P_amount;
  float w = max(P_size * uScale, 1.0);
  float speed = P_speed;
  float drips = P_drips;
  float s = uTime * speed;
  vec2 uv = gl_FragCoord.xy / uRes;
  float col = floor(gl_FragCoord.x / w);
  float u = fract(gl_FragCoord.x / w) * 2.0 - 1.0;
  // each column's drip eases from one length to the next on a clock of its own; cubed, so few are long
  float a = s + 10.0 * lattice(vec3(col, 3.0, 1.0));
  float f = fract(a);
  f = f * f * (3.0 - 2.0 * f);
  float h = mix(lattice(vec3(col, floor(a), 5.0)), lattice(vec3(col, floor(a) + 1.0, 5.0)), f);
  float drip = h * h * h * sqrt(max(1.0 - u * u, 0.0));
  // and a slow sag in waves six columns wide
  float sag = vnoise(vec3(gl_FragCoord.x / (6.0 * w), 0.5, 0.4 * s));
  // in picture heights; at 1 the longest drips fall half the picture
  float fall = amount * 0.5 * mix(sag, drip, drips);
  // above the top edge the top row runs down
  float top = 1.0 - 0.5 / uRes.y;
  vec3 c = texture(uTex, vec2(uv.x, min(uv.y + fall, top))).rgb;
  // the trail: what passed on the way down, fading toward where it was; a fixed offset per pixel fills the gaps
  float j = lattice(vec3(floor(gl_FragCoord.xy), 9.0));
  for (int i = 0; i < TAPS; i++) {
    float k = (float(i) + j) / float(TAPS);
    c = max(c, k * k * texture(uTex, vec2(uv.x, min(uv.y + fall * k, top))).rgb);
  }
  outColor = opaque(c);
}`,
  },

  // stirred again and again, each pass finer and weaker, x by y then y by x, as a comb drawn through paint
  swirl: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 0.6], ['size', 20, 600, 1, 200], ['speed', 0, 2, 0.01, 0.2], ['detail', 1, 6, 1, 4]],
    hint: 'The picture is stirred like marbled paint.',
    glsl: `const float PI = 3.14159265;
void main() {
  float amount = P_amount;
  float px = max(P_size * uScale, 1.0);
  float speed = P_speed;
  float detail = P_detail;
  float s = uTime * speed;
  vec2 q = gl_FragCoord.xy * PI / px;
  for (int i = 1; i < 7; i++) {
    float k = float(i);
    // a wired detail between whole passes fades the next pass in
    float w = 1.5 * amount * clamp(detail - k + 1.0, 0.0, 1.0) / k;
    q.x += w * sin(0.9 * k * q.y + (0.5 + 0.13 * k) * s + 1.7 * k);
    q.y += w * sin(1.1 * k * q.x - (0.4 + 0.11 * k) * s + 2.9 * k);
  }
  outColor = opaque(texture(uTex, q * px / PI / uRes).rgb);
}`,
  },

  // looks back along the angle for the brightest (or darkest) thing within size, fading with distance
  smear: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 8, 480, 1, 160], ['angle', 0, 360, 1, 0], ['threshold', 0, 1, 0.01, 0.5],
      ['dark', 0, 1, 0.01, 0]],
    hint: 'Bright or dark parts drag out into long streaks.',
    glsl: `const int TAPS = 48;
void main() {
  float amount = P_amount;
  float len = P_size * uScale;
  float a = radians(P_angle);
  float threshold = min(P_threshold, 0.99);   // smoothstep needs its edges apart
  float dark = P_dark;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 back = -vec2(cos(a), sin(a)) * len / uRes;
  // a fixed offset per pixel: the gaps between taps become fine grain, not dots
  float j = lattice(vec3(floor(gl_FragCoord.xy), 3.0));
  vec3 c = texture(uTex, uv).rgb;
  vec3 hi = c;
  vec3 lo = c;
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + j) / float(TAPS);
    vec3 b = texture(uTex, uv + back * t).rgb;
    float l = dot(b, LUMA);
    float tail = 1.0 - t;
    hi = max(hi, b * smoothstep(threshold, 1.0, l) * tail);
    lo = min(lo, 1.0 - (1.0 - b) * smoothstep(threshold, 1.0, 1.0 - l) * tail);
  }
  outColor = opaque(mix(c, mix(hi, lo, dark), amount));
}`,
  },

  // brightness, blurred smooth, is height; the view straight down bounces off it into a soft studio of light
  chrome: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 2, 48, 1, 12], ['depth', 0, 1, 0.01, 0.5], ['angle', 0, 360, 1, 90], ['colour', 0, 1, 0.01, 0.3]],
    hint: 'The picture turns to liquid metal, its lights raised.',
    glsl: `const int TAPS = 32;
float band(float e, float at, float w) {
  float x = (e - at) / w;
  return exp(-x * x);
}
// the studio seen in the metal, by e, how far the surface leans toward the light (-1..1): mid-dark straight on, a bright
// softbox leaning toward it and a dimmer one leaning away, rolling smoothly between; at most about 0.8
float studio(float e) {
  return 0.18 + 0.08 * e + 0.6 * band(e, 0.55, 0.22) + 0.25 * band(e, -0.6, 0.3);
}
void main() {
  float amount = P_amount;
  float r = max(P_size * uScale, 1.0);
  float depth = P_depth * 4.0;
  float a = radians(P_angle);
  float colour = P_colour;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  // the height is brightness blurred over radius r (Gaussian weights on a golden-angle spiral), and its slope the
  // weighted best-fit plane through the same taps, so the surface is smooth however grainy the picture
  vec3 sum = vec3(0.0);
  vec2 lean = vec2(0.0);
  vec2 drift = vec2(0.0);
  float spread = 0.0;
  float weight = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + 0.5) / float(TAPS);
    float turn = float(i) * 2.39996323;
    vec2 o = sqrt(t) * r * vec2(cos(turn), sin(turn));
    float k = exp(-3.0 * t);
    vec3 b = texture(uTex, uv + o / uRes).rgb;
    sum += k * b;
    weight += k;
    lean += k * dot(b, LUMA) * o;
    drift += k * o;
    spread += k * dot(o, o);
  }
  vec3 m = sum / max(weight, 0.0001);
  float h = dot(m, LUMA);
  vec2 slope = 2.0 * (lean - h * drift) / max(spread, 0.0001);
  // slope * r runs about 0..1 across an edge, so size smooths the surface without flattening it
  vec3 n = normalize(vec3(-slope * r * depth, 1.0));
  float e = dot(2.0 * n.z * n.xy, vec2(cos(a), sin(a)));
  // brighter parts are a little brighter metal; steel, tinted toward the picture's own colours by colour
  vec3 own = m / max(max(m.r, max(m.g, m.b)), 0.05);
  vec3 metal = (studio(e) + 0.25 * h) * mix(vec3(0.9, 0.95, 1.0), own, colour);
  outColor = opaque(clamp(mix(c, metal, amount), 0.0, 1.0));
}`,
  },

  // a thin film's colours by its thickness: bands round the picture's (softened) shapes, plus slow swirls
  oil: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 0.7], ['bands', 0, 10, 0.1, 3], ['soft', 0, 1, 0.01, 0.3], ['speed', 0, 2, 0.01, 0.2]],
    hint: 'A rainbow sheen like oil on water, following shapes.',
    glsl: `const int TAPS = 16;
const float TAU = 6.28318531;
${VNOISE}void main() {
  float amount = P_amount;
  float bands = P_bands;
  float r = P_soft * 24.0 * uScale;
  float speed = P_speed;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  // brightness softened over a disc of radius r, 16 taps on a golden-angle spiral
  float l = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float d = sqrt((float(i) + 0.5) / float(TAPS)) * r;
    float a = float(i) * 2.39996323;
    l += dot(texture(uTex, uv + d * vec2(cos(a), sin(a)) / uRes).rgb, LUMA);
  }
  l /= float(TAPS);
  vec2 p = gl_FragCoord.xy / uRes.y;
  float s = uTime * speed;
  float n = vnoise(vec3(p * 2.0, 0.25 * s));
  n = vnoise(vec3(p * 3.5 + 1.5 * n, 0.4 * s + 5.0));
  // the thickness in waves of red light; each colour cancels and returns at its own wavelength (650, 532, 450 nm)
  float film = 0.5 + bands * l + 1.5 * n;
  vec3 sheen = 0.5 - 0.5 * cos(TAU * film * vec3(1.0, 1.22, 1.44));
  sheen = clamp(mix(vec3(dot(sheen, LUMA)), sheen, 1.6), 0.0, 1.0);
  // screened over the picture, faint on the dark and strong on the bright
  float k = amount * (0.3 + 0.7 * l);
  outColor = opaque(1.0 - (1.0 - c) * (1.0 - sheen * k));
}`,
  },

  // threads where two drifting cells meet (the second-nearest point barely further than the nearest), in two webs
  caustics: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 0.6], ['size', 20, 400, 1, 120], ['speed', 0, 2, 0.01, 0.6], ['bend', 0, 1, 0.01, 0.3], ['soft', 0, 1, 0.01, 0.3]],
    hint: 'Moving threads of light, as on the floor of a pool.',
    glsl: `const float TAU = 6.28318531;
// how much further q's second-nearest cell point is than its nearest: 0 on the line between two cells
float web(vec2 q, float s, float seed) {
  vec2 i = floor(q);
  vec2 f = fract(q);
  float d1 = 9.0;
  float d2 = 9.0;
  for (int y = 0; y < 3; y++) {
    for (int x = 0; x < 3; x++) {
      vec2 o = vec2(float(x), float(y)) - 1.0;
      vec2 k = vec2(lattice(vec3(i + o, seed)), lattice(vec3(i + o, seed + 7.0)));
      // each cell's point circles inside its cell at a pace of its own
      vec2 at = o + 0.5 + 0.4 * vec2(sin(s * (0.6 + 0.8 * k.x) + TAU * k.y), cos(s * (0.6 + 0.8 * k.y) + TAU * k.x));
      float d = length(at - f);
      d2 = min(d2, max(d1, d));
      d1 = min(d1, d);
    }
  }
  return d2 - d1;
}
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 1.0);
  float speed = P_speed;
  float bend = P_bend;
  float soft = P_soft;
  float s = uTime * speed;
  vec2 q = gl_FragCoord.xy / cell;
  // the water bends the picture a little, in slow waves the size of the cells
  vec2 off = amount * bend * 0.25 * cell * vec2(sin(TAU * 0.7 * q.y + 1.1 * s), sin(TAU * 0.8 * q.x - 0.9 * s));
  vec3 c = texture(uTex, (gl_FragCoord.xy + off) / uRes).rgb;
  // thread width in cells, at least two pixels so the threads stay smooth; the second web is 1.6 times finer
  float w = mix(0.02, 0.25, soft);
  float one = 1.0 - smoothstep(0.0, max(w, 2.0 / cell), web(q, s, 1.0));
  float two = 1.0 - smoothstep(0.0, max(w, 3.2 / cell), web(mat2(0.8, 0.6, -0.6, 0.8) * q * 1.6 + 3.7, 1.3 * s, 11.0));
  float light = one * one + 0.6 * two * two;
  // a little darker between the threads; the threads brighter where the picture is
  float l = dot(c, LUMA);
  c = c * (1.0 - 0.35 * amount) + amount * light * (0.5 + l) * vec3(0.75, 0.95, 1.0);
  outColor = opaque(clamp(c, 0.0, 1.0));
}`,
  },

  // blurred, then cut at the threshold (the soft edge joins nearby lights), lit as glossy goo from the blur's slope,
  // over the blurred picture dimmed
  blobs: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 2, 120, 1, 24], ['threshold', 0, 1, 0.01, 0.25], ['soft', 0, 1, 0.01, 0.2], ['colour', 0, 1, 0.01, 1]],
    hint: 'The picture pulls together into soft, glossy blobs.',
    glsl: `const int TAPS = 48;
void main() {
  float amount = P_amount;
  float r = max(P_size * uScale, 1.0);
  float level = mix(0.03, 0.75, P_threshold);   // kept inside the range a blurred picture reaches
  float soft = P_soft;
  float colour = P_colour;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  // a disc blur of radius r on a golden-angle spiral, and the best-fit slope of its brightness over the same taps
  vec3 sum = vec3(0.0);
  vec2 lean = vec2(0.0);
  float spread = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float d = sqrt((float(i) + 0.5) / float(TAPS)) * r;
    float a = float(i) * 2.39996323;
    vec2 o = d * vec2(cos(a), sin(a));
    vec3 b = texture(uTex, uv + o / uRes).rgb;
    sum += b;
    lean += dot(b, LUMA) * o;
    spread += dot(o, o);
  }
  vec3 m = sum / float(TAPS);
  float l = dot(m, LUMA);
  vec2 g = 2.0 * lean / max(spread, 0.0001);
  // the edge: soft wide, or one pixel at the least
  float w = max(soft * 0.3, fwidth(l)) + 0.0001;
  float inside = smoothstep(level - w, level + w, l);
  // a rounded surface lit from the upper left, with a shine
  vec3 n = normalize(vec3(-g * r * 2.0, 1.0));
  vec3 sun = normalize(vec3(-0.4, 0.6, 0.7));
  float lit = max(dot(n, sun), 0.0);
  float shine = pow(max(dot(n, normalize(sun + vec3(0.0, 0.0, 1.0))), 0.0001), 32.0);
  // the goo keeps the picture's colours, lifted halfway to full strength; colour 0 turns them grey
  vec3 own = m / max(max(m.r, max(m.g, m.b)), 0.05);
  vec3 body = mix(m, own, 0.5);
  body = mix(vec3(dot(body, LUMA)), body, colour);
  vec3 goo = body * (0.45 + 0.55 * lit) + 0.5 * shine;
  // between the blobs the blurred picture stays, dimmed, so the frame never goes black
  outColor = opaque(clamp(mix(c, mix(0.6 * m, goo, inside), amount), 0.0, 1.0));
}`,
  },
} satisfies Record<string, Effect>;
