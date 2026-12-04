import type { Effect } from './pack';

// Irregular cells, for shards and stained: each lattice square holds one point, and a pixel belongs to the nearest.
const CELLS = `// a lattice square's point, somewhere inside it, so floor() of it gives the square back
vec2 seed(vec2 id) { return id + 0.5 + 0.9 * (vec2(lattice(vec3(id, 3.0)), lattice(vec3(id, 5.0))) - 0.5); }
// the distance (in cells) from q to the nearest border, with this cell's point and the point across that border
float cells(vec2 q, out vec2 own, out vec2 other) {
  vec2 n = floor(q);
  float best = 8.0;
  own = q;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = seed(n + vec2(float(i), float(j)));
    float d = dot(o - q, o - q);
    if (d < best) { best = d; own = o; }
  }
  // the border with another point is half way to it, square to the line between them
  float edge = 8.0;
  other = own;
  vec2 m = floor(own);
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 r = seed(m + vec2(float(i), float(j))) - own;
    float len = length(r);
    float d = dot(0.5 * r - (q - own), r / max(len, 1e-4));
    if (len > 1e-4 && d < edge) { edge = d; other = own + r; }
  }
  return edge;
}
// how much of a pixel a line covers, the pixel d from the line's middle and the line hw to each side of it
float cover(float d, float hw) { return clamp(min(d + 0.5, hw) - max(d - 0.5, -hw), 0.0, 1.0); }
`;

// For facets and bevel, whose faces meet at hard edges: four points inside a pixel (a turned grid), averaged.
// ponytail: four points give an edge five grey levels; eight if edges look stepped
const SUB = 'const vec2 SUB[4] = vec2[4](vec2(-0.125, -0.375), vec2(0.375, -0.125), vec2(0.125, 0.375), vec2(-0.375, 0.125));';

// filled by Task 5 of docs/superpowers/plans/2026-12-03-desin-effects-library.md
export const glass = {
  reeds: {
    group: 'glass',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 8, 200, 1, 40], ['angle', -90, 90, 1, 0], ['shine', 0, 1, 0.01, 0.5], ['speed', -4, 4, 0.01, 0]],
    hint: 'Ribbed glass: upright ribs, each bending the picture.',
    glsl: `void main() {
  float amount = P_amount;
  float w = P_size * uScale;
  float a = radians(P_angle);
  float shine = P_shine * amount;
  float speed = P_speed;
  vec2 across = vec2(cos(a), sin(a));   // at angle 0 the ribs stand upright, so across them is along x
  vec2 p = gl_FragCoord.xy;
  // 0..1 across this rib; the ribs slide sideways at speed ribs a second
  float f = fract(dot(p, across) / w + fract(speed * uTime));
  float x = f - 0.5;
  // a rib is a lens: at amount 1 it shows a strip twice its width, turned round
  float k = 3.0 * amount * w;
  vec3 c = texture(uTex, (p - k * x * across) / uRes).rgb;
  // on a seam, half the next rib's picture, so the seam is smooth
  vec3 next = texture(uTex, (p - k * (x < 0.0 ? x + 1.0 : x - 1.0) * across) / uRes).rgb;
  c = mix(c, next, 0.5 - 0.5 * smoothstep(0.0, uScale, min(f, 1.0 - f) * w));
  // light on the glass: a bright line beside each rib's middle, darker toward its edges
  float h = (x + 0.18) / 0.07;
  c = c * (1.0 - 8.0 * shine * x * x * x * x) + shine * exp(-h * h) * (0.08 + 0.5 * c);
  outColor = opaque(clamp(c, 0.0, 1.0));
}`,
  },

  frost: {
    group: 'glass',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 1, 60, 1, 14], ['grain', 1, 8, 1, 1], ['haze', 0, 1, 0.01, 0.3]],
    hint: 'Frosted glass scatters the picture into grain.',
    // ponytail: a grain over 1 shows square blocks; irregular cells if that looks too digital
    glsl: `const int TAPS = 12;
const float TAU = 6.28318531;
void main() {
  float amount = P_amount;
  float r = P_size * uScale * amount;
  float grain = P_grain * uScale;
  float haze = P_haze * amount;
  vec2 p = gl_FragCoord.xy;
  // each grain of the glass shows the picture from its own point up to r away (round, as this is in pixels),
  // the same point every frame
  vec2 cell = floor(p / grain);
  float d = r * sqrt(lattice(vec3(cell, 11.0)));
  float a = TAU * lattice(vec3(cell, 29.0));
  vec3 c = texture(uTex, (p + d * vec2(cos(a), sin(a))) / uRes).rgb;
  // haze: the same round area spread evenly, a soft blur, and a milky lift
  vec3 soft = vec3(0.0);
  for (int i = 0; i < TAPS; i++) {
    float rr = sqrt((float(i) + 0.5) / float(TAPS)) * r;
    float aa = float(i) * 2.39996323;
    soft += texture(uTex, (p + rr * vec2(cos(aa), sin(aa))) / uRes).rgb;
  }
  c = mix(c, soft / float(TAPS), haze);
  c += haze * 0.08 * (1.0 - c);
  outColor = opaque(clamp(c, 0.0, 1.0));
}`,
  },

  shards: {
    group: 'glass',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 24, 400, 1, 140], ['crack', 0, 1, 0.01, 0.7], ['speed', 0, 2, 0.01, 0]],
    hint: 'Broken glass: shifted pieces with bright cracks.',
    glsl: `const float TAU = 6.28318531;
${CELLS}
// what one piece shows: the picture moved its own way by up to a sixth of a piece, a little lighter or darker
vec3 piece(vec2 p, vec2 id, float size, float amount, float spin) {
  vec3 h = vec3(lattice(vec3(id, 21.0)), lattice(vec3(id, 22.0)), lattice(vec3(id, 23.0)));
  float a = TAU * fract(h.x + spin * (h.z - 0.5) * 2.0);
  vec2 shift = amount * size * 0.18 * (0.3 + 0.7 * h.y) * vec2(cos(a), sin(a));
  return texture(uTex, (p + shift) / uRes).rgb * (1.0 + amount * (h.z - 0.5) * 0.5);
}
void main() {
  float amount = P_amount;
  float size = P_size * uScale;
  float crack = P_crack * amount;
  float spin = P_speed * uTime;   // each piece's shift turns, up to speed turns a second
  vec2 p = gl_FragCoord.xy;
  vec2 own, other;
  float edge = cells(p / size, own, other) * size / uScale;   // pixels (on a picture 720 high) to the nearest crack
  vec3 c = piece(p, floor(own), size, amount, spin);
  // on the crack itself, half each side's picture, so the break is smooth
  c = mix(c, piece(p, floor(other), size, amount, spin), 0.5 - 0.5 * smoothstep(0.0, 1.0, edge));
  // a crack: a bright hairline with a faint glow, some stretches catching more light than others
  float catchlight = 0.4 + 0.6 * lattice(vec3(floor(own) + floor(other), 31.0));
  c += crack * catchlight * (0.9 * cover(edge, 0.75) + 0.25 * exp(-edge / 6.0));
  outColor = opaque(clamp(c, 0.0, 1.0));
}`,
  },

  orb: {
    group: 'glass',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 0.05, 1.5, 0.01, 0.6], ['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.5], ['shine', 0, 1, 0.01, 0.6]],
    hint: 'A glass ball that enlarges and flips what is behind.',
    glsl: `void main() {
  float amount = P_amount;
  float r = 0.5 * P_size;   // in picture heights
  vec2 at = vec2(P_x, P_y);
  float shine = P_shine * amount;
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (uv - at) * aspect;   // from the ball's centre, in picture heights, so the ball is round
  float len = length(p);
  float d = min(len / r, 1.0);
  float z = sqrt(max(1.0 - d * d, 0.0));   // how far the ball's face stands out: 1 in the middle, 0 at the rim
  // through the ball the picture is upside down: twice as big in the middle, squeezed toward the rim
  float k = mix(1.0, -0.5 - 1.5 * (1.0 - z), amount);
  vec3 ball = texture(uTex, at + k * p / aspect).rgb;
  ball *= mix(1.0, 0.45 + 0.65 * z, amount);
  // a soft window of light on the top left, and a bright rim
  vec2 s = p / r - vec2(-0.35, 0.4);
  ball += shine * (0.7 * exp(-12.0 * dot(s, s)) + 0.4 * pow(d, 10.0));
  // inside the ball, with an edge one pixel wide
  float inside = clamp((r - len) * uRes.y / uScale + 0.5, 0.0, 1.0);
  outColor = opaque(clamp(mix(texture(uTex, uv).rgb, ball, inside), 0.0, 1.0));
}`,
  },

  facets: {
    group: 'glass',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 8, 200, 1, 56], ['angle', 0, 90, 1, 45], ['shine', 0, 1, 0.01, 0.5], ['speed', -2, 2, 0.01, 0.2]],
    hint: 'A grid of small cut gems, each a tiny lens.',
    glsl: `const float TAU = 6.28318531;
${SUB}
// one point of the gem grid: which face it is on, what that face shows, how it is lit
vec3 gem(vec2 p, mat2 turn, float cell, float amount, float shine, vec2 light) {
  vec2 q = transpose(turn) * p / cell;   // on the turned grid, in cells
  vec2 l = fract(q) - 0.5;
  vec2 ax = abs(l);
  float m = max(ax.x, ax.y);
  // a flat top in the middle, four sloped faces round it
  vec2 n = m < 0.2 ? vec2(0.0) : ax.x > ax.y ? vec2(sign(l.x), 0.0) : vec2(0.0, sign(l.y));
  // the gem turns over and enlarges what is under it, and a sloped face looks out past its side
  vec2 g = q + amount * (0.45 * n - 1.6 * l);
  vec3 c = texture(uTex, turn * g * cell / uRes).rgb;
  // faces toward the light brighter, with a glint; faces away darker; a dark line where gems meet
  float lit = dot(turn * n, light);
  c = c * (1.0 + 0.6 * shine * lit) + 0.25 * shine * max(lit, 0.0) * max(lit, 0.0);
  return c * (1.0 - 0.6 * amount * smoothstep(0.5 - 1.5 * uScale / cell, 0.5, m));
}
void main() {
  float amount = P_amount;
  float cell = P_size * uScale;
  float a = radians(P_angle);
  float shine = P_shine * amount;
  // the light comes from the top left and goes round at speed turns a second
  float t = TAU * fract(P_speed * uTime) + 2.35619449;
  mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec2 light = vec2(cos(t), sin(t));
  vec3 c = vec3(0.0);
  for (int k = 0; k < 4; k++) c += gem(gl_FragCoord.xy + SUB[k] * uScale, turn, cell, amount, shine, light);
  outColor = opaque(clamp(c * 0.25, 0.0, 1.0));
}`,
  },

  stained: {
    group: 'glass',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 16, 300, 1, 64], ['line', 0, 12, 0.1, 3], ['colour', 0, 2, 0.01, 1.4], ['light', 0, 1, 0.01, 0.35]],
    hint: 'Flat-coloured panes of glass with dark leading.',
    glsl: `${CELLS}
// a pane's colour: the picture at the pane's point, richer, and lit from behind so its darks glow a little
vec3 pane(vec2 point, float size, float colour, float light) {
  vec3 c = texture(uTex, point * size / uRes).rgb;
  c = clamp(mix(vec3(dot(c, LUMA)), c, colour), 0.0, 1.0);
  return pow(c, vec3(1.0 / (1.0 + 2.0 * light)));
}
void main() {
  float amount = P_amount;
  float size = P_size * uScale;
  float lead = P_line;
  float colour = P_colour;
  float light = P_light;
  vec2 p = gl_FragCoord.xy;
  vec2 own, other;
  float edge = cells(p / size, own, other) * size / uScale;   // pixels (on a picture 720 high) to the nearest border
  // on the border itself, half each pane's colour, so a border with no lead is smooth
  vec3 g = mix(pane(own, size, colour, light), pane(other, size, colour, light), 0.5 - 0.5 * smoothstep(0.0, 1.0, edge));
  // old glass is uneven: each pane a little brighter in its middle
  g *= 1.15 - 0.4 * min(length(p / size - own), 1.0);
  // the leading: dark lines, line pixels wide
  g = mix(g, vec3(0.02), cover(edge, 0.5 * lead));
  outColor = opaque(clamp(mix(texture(uTex, p / uRes).rgb, g, amount), 0.0, 1.0));
}`,
  },

  drops: {
    group: 'glass',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 6, 80, 1, 22], ['density', 0, 1, 0.01, 0.6], ['soft', 0, 40, 1, 14], ['speed', 0, 2, 0.01, 0]],
    hint: 'Raindrops on a window over a blurred picture.',
    // ponytail: at most one drop to a cell of each layer, so drops never touch; more layers if it looks too even
    glsl: `const int TAPS = 24;
// one layer of drops on a grid of cells cell pixels wide, at most one drop to a cell, sliding down by fall cells:
// the drop's colour, and how much of this pixel it covers
vec4 drop(vec2 p, float cell, float density, float fall, float seed) {
  vec2 q = p / cell;
  q.y += fall * (0.5 + lattice(vec3(floor(q.x), seed, 9.0)));   // each column slides at its own pace
  vec2 id = floor(q);
  vec4 h = vec4(lattice(vec3(id, seed)), lattice(vec3(id, seed + 1.0)), lattice(vec3(id, seed + 2.0)), lattice(vec3(id, seed + 3.0)));
  // a drop grows in as density passes its own share, so a wired density swells and shrinks the drops
  float rc = 0.4 * (0.45 + 0.55 * h.y) * clamp((density * 1.15 - h.x) / 0.15, 0.0, 1.0);
  vec2 centre = id + 0.5 + (h.zw - 0.5) * (0.96 - 2.0 * rc);
  vec2 o = (q - centre) * cell;   // pixels from the drop's middle
  float rpx = rc * cell;
  float cover = clamp((rpx - length(o)) / uScale + 0.5, 0.0, 1.0) * clamp(rpx / uScale, 0.0, 1.0);
  vec2 v = o / max(rpx, 1e-4);   // -1..1 across the drop
  float d = min(length(v), 1.0);
  // a drop is a tiny lens: it shows what is round it upside down, a tenth of the picture's height each way
  vec3 c = texture(uTex, (p - o - v * (0.8 + 0.5 * d * d) * 0.1 * uRes.y) / uRes).rgb;
  c *= 1.1 - 0.8 * smoothstep(0.55, 1.0, d);   // dark round its rim
  vec2 s = v - vec2(-0.3, 0.35);
  c += 0.5 * exp(-14.0 * dot(s, s));   // a glint of light on its top left
  return vec4(c, cover);
}
void main() {
  float amount = P_amount;
  float size = P_size * uScale;
  float density = P_density;
  float soft = P_soft * uScale * amount;
  float fall = P_speed * uTime;
  vec2 p = gl_FragCoord.xy;
  // the window's own picture, blurred: taps on a golden-angle spiral, as blur does
  vec3 c = vec3(0.0);
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * soft;
    float a = float(i) * 2.39996323;
    c += texture(uTex, (p + r * vec2(cos(a), sin(a))) / uRes).rgb;
  }
  c /= float(TAPS);
  vec4 beads = drop(p, size, density * 0.8, 0.0, 7.0);   // small beads that stay put
  vec4 big = drop(p, size * 2.5, density, fall, 1.0);    // larger drops, up to size pixels round, sliding down
  c = mix(c, beads.rgb, beads.a * amount);
  c = mix(c, big.rgb, big.a * amount);
  outColor = opaque(clamp(c, 0.0, 1.0));
}`,
  },

  bevel: {
    group: 'glass',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 16, 240, 1, 80], ['edge', 0.02, 0.5, 0.01, 0.16], ['shine', 0, 1, 0.01, 0.6], ['angle', 0, 360, 1, 135]],
    hint: 'Square glass blocks with bright bevelled edges.',
    glsl: `${SUB}
// one point of the wall of blocks: the face or the slope it is on, what that shows, how it is lit
vec3 brick(vec2 p, float cell, float edge, float amount, float shine, vec2 light) {
  vec2 q = p / cell;
  vec2 l = fract(q) - 0.5;
  vec2 ax = abs(l);
  float m = max(ax.x, ax.y);
  // the flat face, and four slopes edge of a block wide round it
  vec2 n = m < 0.5 - edge ? vec2(0.0) : ax.x > ax.y ? vec2(sign(l.x), 0.0) : vec2(0.0, sign(l.y));
  // the face enlarges the picture a little; a slope bends in the picture from further inside
  vec2 g = q - amount * (0.25 * l + 1.5 * edge * n);
  vec3 c = texture(uTex, g * cell / uRes).rgb;
  // slopes toward the light bright, slopes away dark; a dark seam between blocks
  float lit = dot(n, light);
  c = c * (1.0 + 0.8 * shine * lit) + 0.3 * shine * max(lit, 0.0);
  return c * (1.0 - 0.7 * amount * smoothstep(0.5 - 1.5 * uScale / cell, 0.5, m));
}
void main() {
  float amount = P_amount;
  float cell = P_size * uScale;
  float edge = P_edge;
  float shine = P_shine * amount;
  float a = radians(P_angle);   // where the light comes from
  vec2 light = vec2(cos(a), sin(a));
  vec3 c = vec3(0.0);
  for (int k = 0; k < 4; k++) c += brick(gl_FragCoord.xy + SUB[k] * uScale, cell, edge, amount, shine, light);
  outColor = opaque(clamp(c * 0.25, 0.0, 1.0));
}`,
  },

  prism: {
    group: 'glass',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 0, 160, 1, 36], ['angle', 0, 360, 1, 0], ['edges', 0, 1, 0.01, 0.6]],
    hint: 'A rainbow fringe along an angle, stronger at the edges.',
    glsl: `const int TAPS = 32;
void main() {
  float amount = P_amount;
  float size = P_size * uScale;
  float a = radians(P_angle);
  float edges = P_edges;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  // 0 in the middle, 1 in the corners: with edges at 1 the middle keeps no fringe at all
  float reach = length(p) / length(0.5 * vec2(uRes.x / uRes.y, 1.0));
  vec2 span = vec2(cos(a), sin(a)) * amount * size * mix(1.0, reach, edges) / uRes;
  // a fixed dither, so the copies of a bright light blend instead of showing as steps
  float jit = lattice(vec3(gl_FragCoord.xy, 3.0)) - 0.5;
  vec3 sum = vec3(0.0);
  vec3 weight = vec3(0.0);
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + 0.5 + jit) / float(TAPS);
    // red, yellow, green, cyan, blue along the fringe; each channel's weights are summed so white stays white
    vec3 w = clamp(1.0 - abs(3.0 * t - vec3(0.5, 1.5, 2.5)), 0.0, 1.0);
    sum += w * texture(uTex, uv + (t - 0.5) * span).rgb;
    weight += w;
  }
  outColor = opaque(clamp(sum / max(weight, vec3(1e-4)), 0.0, 1.0));
}`,
  },
} satisfies Record<string, Effect>;
