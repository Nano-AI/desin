import type { Effect } from './pack';

// The looks still missing (Task 6 of the release plan), one or more for each group they belong in. Pixel sizes are
// measured on a picture 720 high and multiplied by uScale.

// the brightness slope at p (in pixels), from reads r pixels either side: 1 across a step from black to white
const GRAD = `vec2 grad(vec2 p, float r) {
  return vec2(dot(texture(uTex, (p + vec2(r, 0.0)) / uRes).rgb - texture(uTex, (p - vec2(r, 0.0)) / uRes).rgb, LUMA),
    dot(texture(uTex, (p + vec2(0.0, r)) / uRes).rgb - texture(uTex, (p - vec2(0.0, r)) / uRes).rgb, LUMA));
}
`;

export const more = {
  // cells of two by four round dots, as braille characters, each dot lit where the picture under it passes the level
  braille: {
    group: 'look',
    sliders: [['size', 8, 48, 1, 16], ['threshold', 0, 1, 0.01, 0.3], ['colour', 0, 1, 0.01, 0], ['hue', 0, 360, 1, 140]],
    hint: 'The picture as braille dots, lit where it is bright.',
    glsl: `void main() {
  // a cell's height snaps to whole pixels, as ascii's; four rows of dots down it, two across, a little apart from the next
  float h = max(4.0, floor(P_size * uScale + 0.5));
  float threshold = P_threshold;
  float colour = P_colour;
  float hue = P_hue;
  vec2 cell = vec2(h * 0.6, h);
  vec2 at = floor(gl_FragCoord.xy / cell);
  vec2 f = fract(gl_FragCoord.xy / cell);
  // the nearest of the cell's eight dots, in pixels, and the picture there
  vec2 spot = (at + vec2(f.x < 0.5 ? 0.3 : 0.7, (floor(f.y * 4.0) + 0.5) / 4.0)) * cell;
  vec3 c = texture(uTex, spot / uRes).rgb;
  float lit = step(threshold, dot(c, LUMA));
  // round, with a gap between dots of a third of their width, and an edge a pixel soft
  float ink = lit * clamp(0.09 * h + 0.5 - length(gl_FragCoord.xy - spot), 0.0, 1.0);
  vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.05);
  outColor = opaque(ink * mix(hsv(hue, 0.7, 1.0), own, colour));
}`,
  },

  // Broken compression without an earlier frame: clusters of blocks dragged back along the angle and smeared from their
  // trailing side, their colour running on further than their brightness; a new break speed times a second.
  mosh: {
    group: 'look',
    sliders: [['amount', 0, 1, 0.01, 0.6], ['size', 4, 64, 1, 16], ['angle', 0, 360, 1, 0], ['speed', 0, 12, 0.1, 3]],
    hint: 'Blocks of the picture drag and smear, as broken video.',
    glsl: `void main() {
  float amount = P_amount;
  float b = max(P_size * uScale, 2.0);   // a block's side, in pixels
  float a = radians(P_angle);
  float speed = P_speed;
  // + 0.125, as glitch's: a time on a step's start lands on that step
  float t = floor(uTime * speed + 0.125);
  vec2 px = gl_FragCoord.xy;
  vec2 d = vec2(cos(a), sin(a));
  vec2 blk = floor(px / b);
  // blocks break in clusters three blocks square, more of them as amount grows; the clusters' grid shifts each step
  vec2 shift = floor(3.0 * vec2(lattice(vec3(t, 1.0, 7.0)), lattice(vec3(t, 2.0, 7.0))));
  float broke = step(1.0 - 0.6 * amount, lattice(vec3(floor((blk + shift) / 3.0), t + 0.5)));
  vec3 h = vec3(lattice(vec3(blk, t + 0.25)), lattice(vec3(blk, t + 0.75)), lattice(vec3(blk, t + 0.125)));
  // a broken block reads from one to six blocks back along the angle, and further back the further across it a pixel
  // is from its trailing side, so its first pixels stretch over it
  float slide = b * (1.0 + 5.0 * h.x) * amount;
  float along = dot(px - (blk + 0.5) * b, d) + 0.5 * b * (abs(d.x) + abs(d.y));
  vec2 from = px - d * (slide + mix(0.4, 1.0, h.y) * along) * broke;
  vec3 c = texture(uTex, from / uRes).rgb;
  // the colour runs on past the shapes: hue from further back, brightness from here
  vec3 bleed = texture(uTex, (from - d * b * (0.5 + 1.5 * amount) * broke) / uRes).rgb;
  c = bleed + dot(c - bleed, LUMA);
  // and one broken block in five keeps a single colour, as if only its average came through
  vec3 still = texture(uTex, ((blk + 0.5) * b - d * slide) / uRes).rgb;
  c = mix(c, still, broke * step(0.8, h.z));
  outColor = opaque(clamp(c, 0.0, 1.0));
}`,
  },

  // a grid's nodes marked where the picture has an edge or a corner, neighbouring marks joined along the grid
  schematic: {
    group: 'look',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 8, 80, 1, 24], ['threshold', 0, 1, 0.01, 0.15], ['hue', 0, 360, 1, 185]],
    hint: 'A technical drawing of marks and lines over the picture.',
    glsl: `${GRAD}// how surely node n of a grid g pixels apart is on an edge: 0 to 1 as the slope there passes level
float mark(vec2 n, float g, float level) { return smoothstep(level, level + 0.05, length(grad(n * g, 0.35 * g))); }
void main() {
  float amount = P_amount;
  float g = max(P_size * uScale, 4.0);
  float level = P_threshold;
  float hue = P_hue;
  vec2 px = gl_FragCoord.xy;
  vec3 c = texture(uTex, px / uRes).rgb;
  vec2 near = floor(px / g + 0.5);   // the nearest node
  vec2 lo = floor(px / g);           // the node below and to the left
  vec2 o = abs(px - near * g);       // from the nearest node, in pixels
  float s = 0.18 * g;                // half a mark's side
  float w = 0.5 * max(uScale, 1.0);  // half a line's width
  // a small hollow square on each marked node
  float box = mark(near, g, level) * clamp(w + 0.5 - abs(max(o.x, o.y) - s), 0.0, 1.0);
  // a straight line to the next node along the row, and along the column, where both ends are marked; it stops at
  // the squares
  float row = min(mark(vec2(lo.x, near.y), g, level), mark(vec2(lo.x + 1.0, near.y), g, level))
    * clamp(w + 0.5 - o.y, 0.0, 1.0) * clamp(o.x - s + 0.5, 0.0, 1.0);
  float col = min(mark(vec2(near.x, lo.y), g, level), mark(vec2(near.x, lo.y + 1.0), g, level))
    * clamp(w + 0.5 - o.x, 0.0, 1.0) * clamp(o.y - s + 0.5, 0.0, 1.0);
  float ink = max(box, max(row, col));
  outColor = opaque(clamp(mix(c, c * 0.25 + ink * hsv(hue, 0.55, 1.0), amount), 0.0, 1.0));
}`,
  },

  // outlines, and diagonal hatching that thickens through the tones lighter than the threshold, in white on blue
  blueprint: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 0.5, 4, 0.1, 1.2], ['threshold', 0, 1, 0.01, 0.4], ['grain', 0, 1, 0.01, 0.4]],
    hint: 'White linework on deep blue, like a blueprint.',
    glsl: `${GRAD}const vec3 GROUND = vec3(0.05, 0.19, 0.46);
const vec3 CHALK = vec3(0.9, 0.95, 1.0);
void main() {
  float amount = P_amount;
  float wt = P_size * uScale;   // a line's weight, in pixels
  float level = min(P_threshold, 0.95);   // smoothstep needs its edges apart
  float grain = P_grain;
  vec2 px = gl_FragCoord.xy;
  vec3 c = texture(uTex, px / uRes).rgb;
  float l = clamp(dot(c, LUMA), 0.0, 1.0);
  // outlines: the slope of the brightness over the weight either side, so heavier lines draw wider
  float edge = smoothstep(0.06, 0.2, length(grad(px, max(wt, 0.5))));
  // the light tones: hatching four weights apart, its lines growing from nothing at the threshold (a line thinner than
  // a pixel fades rather than staying half on)
  float pitch = max(4.0 * wt, 2.5);
  float dist = abs(fract(dot(px, vec2(0.70710678)) / pitch) - 0.5) * pitch;
  float hw = 0.45 * pitch * smoothstep(level, 1.0, l);
  float hatch = clamp(min(hw + 0.5 - dist, 2.0 * hw), 0.0, 1.0);
  // the paper's grain: specks a pixel or two across, in the ground and through the lines
  float speck = lattice(vec3(floor(px / (1.5 * uScale)), 5.0));
  float ink = max(edge, hatch) * (1.0 - 0.4 * grain * speck);
  vec3 look = mix(GROUND * (1.0 + 0.35 * grain * (speck - 0.5)), CHALK, ink);
  outColor = opaque(mix(c, look, amount));
}`,
  },

  // flat planes of the picture's colour on paper, a faint wood grain in the dark ones, and uneven carved outlines
  woodcut: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['levels', 2, 6, 1, 3], ['size', 0.5, 6, 0.1, 2], ['angle', 0, 180, 1, 30]],
    hint: 'A woodblock print: flat colours and carved outlines.',
    glsl: `${GRAD}const vec3 PAPER = vec3(0.93, 0.89, 0.8);
const vec3 INK = vec3(0.09, 0.07, 0.06);
void main() {
  float amount = P_amount;
  float levels = floor(P_levels + 0.5);
  float wt = P_size * uScale;
  float a = radians(P_angle);
  vec2 px = gl_FragCoord.xy;
  vec3 c = texture(uTex, px / uRes).rgb;
  // the planes: brightness (square-rooted, so a night picture keeps its middle) cut into flat bands, the darkest bare
  // ink and the rest the picture's colour printed on paper, lighter band by band
  float v = sqrt(clamp(dot(c, LUMA), 0.0, 1.0));
  float band = min(floor(v * levels), levels - 1.0) / (levels - 1.0);
  vec3 hue = mix(vec3(1.0), c / max(max(c.r, max(c.g, c.b)), 0.05), 0.75);
  vec3 plane = mix(INK, PAPER * hue, band);
  // along the angle and across it, in pixels of a picture 720 high
  vec2 d = vec2(cos(a), sin(a));
  float along = dot(px, d) / uScale;
  float across = dot(px, vec2(-d.y, d.x)) / uScale;
  // the grain: lines three pixels apart along the angle, wandering as wood does and broken into the gouge's cuts; a
  // little lighter than the dark planes they cross, and gone where the picture is black, so black stays black
  float wave = across + 2.0 * sin(along * 0.031 + across * 0.045) + 1.2 * sin(along * 0.083 - across * 0.021);
  float gap = abs(fract(wave / 3.0) - 0.5) * 3.0 * uScale;   // pixels to the nearest grain line
  float cut = step(0.35, lattice(vec3(floor(along / 24.0), floor(wave / 3.0), 3.0)));
  float grain = clamp(0.45 * uScale + 0.5 - gap, 0.0, 1.0) * cut * (1.0 - smoothstep(0.0, 0.6, band)) * smoothstep(0.04, 0.3, v);
  plane *= 1.0 + 0.6 * grain;
  // the outlines, carved by hand: up to twice as heavy in some places as in others
  float heavy = 0.55 + 0.9 * (0.5 + 0.5 * sin(along * 0.021 + 2.0 * sin(across * 0.017)));
  float line = smoothstep(0.1, 0.22, length(grad(px, max(wt * heavy, 0.5))));
  outColor = opaque(mix(c, mix(plane, INK, line), amount));
}`,
  },

  // n by n copies; each copy's brightness in two or three flat bands, inked in its own colours, every other one with
  // its darks and lights the other way round
  popart: {
    group: 'tone',
    sliders: [['repeat', 1, 4, 1, 2], ['levels', 2, 3, 1, 3], ['hue', 0, 360, 1, 330], ['amount', 0, 1, 0.01, 1]],
    hint: 'The picture repeated in bold screen-print colours.',
    glsl: `void main() {
  float n = floor(P_repeat + 0.5);
  float levels = floor(P_levels + 0.5);
  float hue = P_hue;
  float amount = P_amount;
  // each copy the whole picture n times smaller; i counts them from the top left
  vec2 cell = floor(gl_FragCoord.xy / uRes * n);
  vec2 uv = fract(gl_FragCoord.xy / uRes * n);
  float i = cell.x + (n - 1.0 - cell.y) * n;
  vec3 c = texture(uTex, uv).rgb;
  // brightness over a few pixels, so grain does not speckle the flat colours; square-rooted, as the print looks do
  vec2 o = 1.5 * uScale * n / uRes;
  float l = (4.0 * dot(c, LUMA) + dot(texture(uTex, uv + vec2(o.x, 0.0)).rgb + texture(uTex, uv - vec2(o.x, 0.0)).rgb
    + texture(uTex, uv + vec2(0.0, o.y)).rgb + texture(uTex, uv - vec2(0.0, o.y)).rgb, LUMA)) / 8.0;
  float band = min(floor(sqrt(clamp(l, 0.0, 1.0)) * levels), levels - 1.0);
  if (mod(cell.x + cell.y, 2.0) > 0.5) band = levels - 1.0 - band;   // as on a chessboard
  // a near-black, a strong colour and a light one, each copy's further round the colour wheel
  float h = hue + 360.0 * fract(i * 0.618034);
  vec3 look = band < 0.5 ? hsv(h + 200.0, 0.7, 0.14) : band < 1.5 ? hsv(h, 0.9, 1.0) : hsv(h + 55.0, 0.4, 1.0);
  outColor = opaque(mix(c, look, amount));
}`,
  },

  swatches: {
    group: 'tone',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 8, 160, 1, 48], ['gap', 0, 24, 0.5, 6], ['soft', 0, 1, 0.01, 0.15]],
    hint: 'The picture as a sheet of boxed colour swatches.',
    glsl: `void main() {
  float amount = P_amount;
  float s = max(P_size * uScale, 4.0);   // a swatch and its share of the gap, in pixels
  float gap = P_gap * uScale;
  float soft = P_soft;
  vec2 px = gl_FragCoord.xy;
  vec2 at = floor(px / s);
  // the average colour of the area, from 16 reads spread over it
  vec3 sum = vec3(0.0);
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) sum += texture(uTex, (at + (vec2(float(i), float(j)) + 0.5) / 4.0) * s / uRes).rgb;
  }
  vec3 col = sum / 16.0;
  // the box: the area less the gap, its corners rounded as far as soft says, its edge a pixel soft
  vec2 hb = vec2(0.5 * max(s - gap, 1.0));
  float r = soft * 0.5 * hb.x;
  vec2 q = abs(px - (at + 0.5) * s) - hb + r;
  float outside = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  float inside = clamp(0.5 - outside, 0.0, 1.0);
  // a lighter band along the box's foot, a seventh of its height, as for a name on a colour chip
  float up = px.y - (at.y + 0.5) * s + hb.y;
  float foot = clamp(0.28 * hb.y - up + 0.5, 0.0, 1.0);
  vec3 chip = mix(col, mix(col, vec3(1.0), 0.55), foot);
  // the boxes sit on black
  outColor = opaque(mix(texture(uTex, px / uRes).rgb, chip * inside, amount));
}`,
  },

  // each tile two quarter circles round opposite corners, turned to run along the picture's edges there; the bands as
  // wide as the picture is bright where they pass, which neighbouring tiles share at their meeting, so they run on
  truchet: {
    group: 'tiles',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 6, 96, 1, 28], ['colour', 0, 1, 0.01, 1], ['soft', 0, 1, 0.01, 0.1]],
    hint: 'Curving bands on tiles, as wide as the picture is bright.',
    glsl: `${GRAD}void main() {
  float amount = P_amount;
  float s = max(P_size * uScale, 4.0);   // a tile's side, in pixels
  float colour = P_colour;
  float soft = P_soft;
  vec2 x = gl_FragCoord.xy / s;
  vec2 n = floor(x);
  vec2 f = x - n;
  // the arcs round the bottom left and top right corners run from top left to bottom right: the way to go where the
  // brightness slopes up toward the top right (a little chance decides where the picture is flat)
  vec2 g = grad((n + 0.5) * s, 0.5 * s);
  bool turn = g.x * g.y + 0.002 * (lattice(vec3(n, 1.0)) - 0.5) > 0.0;
  vec2 ca = turn ? vec2(0.0) : vec2(1.0, 0.0);
  vec2 cb = 1.0 - ca;
  vec2 da = f - ca;
  vec2 db = f - cb;
  bool first = abs(length(da) - 0.5) < abs(length(db) - 0.5);
  vec2 o = first ? da : db;
  float dist = abs(length(o) - 0.5);   // from the nearer arc, in tiles
  // the picture at the nearest point of that arc
  vec2 on = n + (first ? ca : cb) + 0.5 * o / max(length(o), 1e-4);
  vec3 c = texture(uTex, on * s / uRes).rgb;
  float l = clamp(dot(c, LUMA), 0.0, 1.0);
  float w = 0.23 * sqrt(l);   // half the band's width, in tiles
  float px = 1.0 / s;         // a pixel, in tiles
  float e = max(0.15 * soft, px);
  // a band thinner than a pixel fades out rather than staying half on
  float band = (1.0 - smoothstep(w - e, w + e, dist)) * clamp(w / px, 0.0, 1.0);
  vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.05);
  vec3 ink = mix(vec3(1.0), own, colour) * (0.35 + 0.65 * sqrt(l));
  outColor = opaque(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, band * ink, amount));
}`,
  },

  // two sets of strips at right angles, each passing over one strip of the other set and under the next, pushed aside
  // by the light round them
  lattice: {
    group: 'tiles',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 6, 96, 1, 26], ['angle', 0, 90, 1, 45], ['bend', 0, 1, 0.01, 0.4]],
    hint: 'Strips woven over and under, bent by the picture.',
    glsl: `const float PI = 3.14159265;
void main() {
  float amount = P_amount;
  float s = max(P_size * uScale, 4.0);   // from one strip to the next, in pixels
  float a = radians(P_angle);
  float bend = P_bend;
  vec2 px = gl_FragCoord.xy;
  vec2 uv = px / uRes;
  vec3 c = texture(uTex, uv).rgb;
  // the light round here, half a strip off
  float l = 0.0;
  for (int i = 0; i < 8; i++) {
    float t = float(i) * 0.78539816;
    l += dot(texture(uTex, uv + 0.5 * s * vec2(cos(t), sin(t)) / uRes).rgb, LUMA);
  }
  l /= 8.0;
  // this pixel on the turned grid, in strips, from the picture's middle; the light pushes both sets of strips aside
  mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec2 g = transpose(turn) * (px - 0.5 * uRes) / s + bend * 0.6 * (l - 0.5);
  vec2 k = floor(g);
  vec2 f = fract(g) - 0.5;   // across each strip: f.y across one running along x, f.x across one running along y
  float hw = 0.36;           // half a strip's width, in strips
  float aa = 0.75 / s;
  float onX = 1.0 - smoothstep(hw - aa, hw + aa, abs(f.y));
  float onY = 1.0 - smoothstep(hw - aa, hw + aa, abs(f.x));
  // how high each strip lies: up over one crossing, down under the next, the two sets out of step
  float hx = cos(PI * (g.x - 0.5 + k.y));
  float hy = -cos(PI * (g.y - 0.5 + k.x));
  // round across and lit from above, darker where it dips; the picture's own colour, lifted a little so a dark strip
  // still shows its shape
  vec3 sx = (c + 0.05) * (0.55 + 0.45 * hx) * (0.35 + 0.8 * sqrt(max(1.0 - f.y * f.y / (hw * hw), 0.0)));
  vec3 sy = 0.85 * (c + 0.05) * (0.55 + 0.45 * hy) * (0.35 + 0.8 * sqrt(max(1.0 - f.x * f.x / (hw * hw), 0.0)));
  // the lower strip, then the higher over it, on the dark between
  bool xTop = hx > hy;
  vec3 look = mix(0.12 * c, xTop ? sy : sx, xTop ? onY : onX);
  look = mix(look, xTop ? sx : sy, xTop ? onX : onY);
  outColor = opaque(clamp(mix(c, look, amount), 0.0, 1.0));
}`,
  },

  // Line integral convolution: smooth noise, about a line spacing across, averaged along the streamline through each
  // pixel (the way the brightness changes least), followed length each way; where the average leans high, a line.
  // 45 reads a pixel.
  threads: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 3, 24, 0.5, 6], ['length', 0, 1, 0.01, 0.5], ['speed', 0, 2, 0.01, 0.3]],
    hint: 'Flowing lines that trace the picture\'s shapes.',
    glsl: `const int STEPS = 5;
${GRAD}// smooth noise about one unit across: the lattice's values blended between whole q
float fibre(vec2 q) {
  vec2 i = floor(q);
  vec2 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lattice(vec3(i, 11.0)), lattice(vec3(i.x + 1.0, i.y, 11.0)), f.x),
    mix(lattice(vec3(i.x, i.y + 1.0, 11.0)), lattice(vec3(i + 1.0, 11.0)), f.x), f.y);
}
void main() {
  float amount = P_amount;
  float sp = max(P_size * uScale, 1.0);              // between lines, in pixels
  float reach = (8.0 + 112.0 * P_length) * uScale;   // how far each way a line is followed, in pixels
  float speed = P_speed;
  vec2 px = gl_FragCoord.xy;
  vec3 c = texture(uTex, px / uRes).rgb;
  float h = reach / float(2 * STEPS);                // between noise reads along the line
  // the noise slides slowly under the lines, so they drift
  vec2 drift = uTime * speed * 10.0 * uScale * vec2(0.8, 0.6);
  // the way along the shapes is across the slope, measured over a line and a half so it turns smoothly
  float r = 1.5 * sp;
  vec2 g0 = grad(px, r);
  vec2 v0 = length(g0) > 1e-4 ? normalize(vec2(-g0.y, g0.x)) : vec2(1.0, 0.0);
  float sum = fibre((px + drift) / sp);
  for (int side = 0; side < 2; side++) {
    vec2 v = side == 0 ? v0 : -v0;
    vec2 p = px;
    for (int k = 0; k < STEPS; k++) {
      p += v * h;
      sum += fibre((p + drift) / sp);
      // turn with the shapes, keeping on the way it was going
      vec2 g = grad(p, r);
      vec2 w = vec2(-g.y, g.x);
      w = dot(w, v) < 0.0 ? -w : w;
      v = length(w) > 1e-4 ? normalize(w) : v;
      p += v * h;
      sum += fibre((p + drift) / sp);
    }
  }
  // the average strays from one half by about 0.18 over the root of the number of noise cells it has crossed (no more
  // than the reads); scaled back by that, lines are where it strays up
  float cells = min(2.0 * reach / sp, float(4 * STEPS + 1)) + 1.0;
  float z = (sum / float(4 * STEPS + 1) - 0.5) * sqrt(cells) / 0.18;
  float line = smoothstep(0.3, 1.3, z);
  // bright on dark, in the picture's colours, none where it is black
  float l = clamp(dot(c, LUMA), 0.0, 1.0);
  vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.05);
  vec3 look = 0.12 * c + line * own * (0.2 + 0.8 * sqrt(l)) * smoothstep(0.01, 0.08, l);
  outColor = opaque(clamp(mix(c, look, amount), 0.0, 1.0));
}`,
  },

  // three layers of specks, one at most in each square of a layer, the nearer layers larger, sparser and faster; each
  // speck comes in above a brightness of its own, so all are there over white and a quarter over black. A speck is a
  // soft core with a halo 2.5 times as wide, added to the picture. 13 reads a pixel.
  dust: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 0.8], ['size', 0.5, 8, 0.1, 3], ['speed', 0, 2, 0.01, 0.5], ['colour', 0, 1, 0.01, 0.4]],
    hint: 'Glowing specks of dust drift over the bright parts.',
    glsl: `const float TAU = 6.28318531;
void main() {
  float amount = P_amount;
  float r = P_size * uScale;   // a middle-sized speck's radius, in pixels
  float t = uTime * P_speed;
  float colour = P_colour;
  vec2 px = gl_FragCoord.xy;
  vec3 c = texture(uTex, px / uRes).rgb;
  vec3 dust = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float rho = r * (0.5 + 0.35 * fk);
    // a square at least four halos wide (a speck is up to 1.4 rho, its halo 2.5 times that), so a speck in a square
    // past the four nearest has faded before it reaches here
    float cell = max((18.0 + 14.0 * fk) * uScale, 14.0 * rho);
    vec2 slide = t * (0.5 + 0.35 * fk) * vec2(0.3, 0.8);   // in squares
    vec2 base = floor(px / cell + slide - 0.5);   // the lower left of the four squares nearest this pixel
    for (int j = 0; j < 2; j++) {
      for (int i = 0; i < 2; i++) {
        vec2 n = base + vec2(float(i), float(j));
        vec3 hsh = vec3(lattice(vec3(n, 1.0 + fk)), lattice(vec3(n, 4.0 + fk)), lattice(vec3(n, 7.0 + fk)));
        // each speck wanders a little round its place, in the middle half of its square
        vec2 at = 0.25 + 0.5 * hsh.xy + 0.06 * sin(TAU * fract(hsh.yx + t * 0.15 * (0.5 + hsh.xy)));
        vec2 spot = (n + at - slide) * cell;   // where it is, in pixels
        vec3 b = texture(uTex, spot / uRes).rgb;
        float l = clamp(dot(b, LUMA), 0.0, 1.0);
        float on = smoothstep(0.0, 0.1, 0.25 + 0.75 * l - hsh.z);
        float rad = rho * (0.6 + 0.8 * hsh.x);
        vec2 dd = px - spot;
        float d2 = dot(dd, dd) / (rad * rad);
        float glow = exp(-d2) + 0.35 * exp(-d2 / 6.25);
        float twinkle = 0.75 + 0.25 * sin(TAU * fract(0.5 * t + 3.0 * hsh.z));
        // the picture's colour at full strength; over near-black, warm white
        float top = max(b.r, max(b.g, b.b));
        vec3 tint = mix(vec3(1.0, 0.95, 0.85), b / max(top, 0.05), colour * smoothstep(0.03, 0.2, top));
        dust += on * mix(0.5, 1.2, l) * twinkle * glow * tint;
      }
    }
  }
  outColor = opaque(clamp(c + amount * dust, 0.0, 1.0));
}`,
  },

  // what a blur over size leaves, and what keeping only each 8 x 8 block's average leaves (as compression does), shown
  // in heat colours over a dim grey copy
  forensic: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 1, 8, 0.5, 2], ['threshold', 0, 1, 0.01, 0.05], ['colour', 0, 1, 0.01, 1]],
    hint: 'Hidden detail glows in heat colours over a dark copy.',
    glsl: `// cold to hot: black, dark blue, violet, red, yellow, then white
vec3 heat(float t) { return hsv(240.0 + 180.0 * t, 1.0 - 0.8 * smoothstep(0.7, 1.0, t), smoothstep(0.0, 0.3, t)); }
void main() {
  float amount = P_amount;
  float d = P_size * uScale;   // the scale of the detail pulled out, in pixels
  float level = min(P_threshold, 0.95);
  float colour = P_colour;
  vec2 px = gl_FragCoord.xy;
  vec3 c = texture(uTex, px / uRes).rgb;
  vec3 mean = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.78539816;
    mean += texture(uTex, (px + d * vec2(cos(a), sin(a))) / uRes).rgb;
  }
  mean /= 8.0;
  float b = 8.0 * uScale;
  vec2 at = (floor(px / b) + 0.5) * b;
  vec3 block = 0.25 * (texture(uTex, (at + vec2(-0.25, -0.25) * b) / uRes).rgb + texture(uTex, (at + vec2(0.25, -0.25) * b) / uRes).rgb
    + texture(uTex, (at + vec2(-0.25, 0.25) * b) / uRes).rgb + texture(uTex, (at + vec2(0.25, 0.25) * b) / uRes).rgb);
  float e = 3.0 * length(c - mean) + 0.6 * length(c - block);
  float t = clamp((e - level) / (1.0 - level), 0.0, 1.0);
  vec3 glow = mix(vec3(t), heat(t), colour);
  outColor = opaque(clamp(mix(c, 0.2 * vec3(dot(c, LUMA)) + glow, amount), 0.0, 1.0));
}`,
  },

  // each point moved along the axis by amount times how far it is across it from the middle; tile 0 holds the edge
  // pixels past the sides, 1 repeats the picture
  shear: {
    group: 'warp',
    sliders: [['amount', -1, 1, 0.01, 0.3], ['angle', 0, 180, 1, 0], ['tile', 0, 1, 1, 1]],
    hint: 'The picture slanted along one axis, about its middle.',
    glsl: `void main() {
  float amount = P_amount;
  float a = radians(P_angle);
  float tile = P_tile;   // a wired tile between its marks fades the repeats in, as move's does
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec2 p = (gl_FragCoord.xy / uRes - 0.5) * aspect;   // from the middle, in picture heights
  vec2 d = vec2(cos(a), sin(a));
  p -= amount * dot(p, vec2(-d.y, d.x)) * d;
  vec2 uv = p / aspect + 0.5;
  vec3 edge = texture(uTex, clamp(uv, 0.5 / uRes, 1.0 - 0.5 / uRes)).rgb;
  vec3 rep = texture(uTex, fract(uv)).rgb;
  outColor = opaque(mix(edge, rep, tile));
}`,
  },

  // a ball as depth's ball draws it, covered in rows of square mirrors, each one flat: the picture at its middle, lit by
  // its own facing; it flashes when it turns the light toward the camera. A bloom over where the light shines, and round
  // the ball.
  mirrorball: {
    group: 'depth',
    sliders: [['size', 0.2, 1.6, 0.01, 0.85], ['tiles', 8, 64, 1, 28], ['speed', -1, 1, 0.01, 0.1], ['sparkle', 0, 1, 0.01, 0.6]],
    hint: 'The picture on a turning ball of little mirrors.',
    glsl: `const float F = 1.5;
const float PI = 3.14159265;
const float TAU = 6.28318531;
void main() {
  float size = P_size;
  float n = floor(P_tiles + 0.5);   // mirrors round the middle
  float speed = P_speed;
  float sparkle = P_sparkle;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  // a ball of radius 1, the camera far enough off that it looks size picture heights across
  float dist = sqrt(1.0 + (2.0 * F / size) * (2.0 * F / size));
  vec3 view = normalize(vec3(p, F));
  vec3 ro = vec3(0.0, 0.0, -dist);
  float b = dot(ro, view);
  float d = sqrt(max(dot(ro, ro) - b * b, 0.0));   // how near the ray passes the centre
  float on = clamp((1.0 - d) / max(fwidth(d), 1e-6) + 0.5, 0.0, 1.0);
  vec3 nrm = normalize(ro + (-b - sqrt(max(1.0 - d * d, 0.0))) * view);
  // into the ball's frame, turned about its upright by speed turns a second
  float s = TAU * fract(speed * uTime);
  float cs = cos(s);
  float sn = sin(s);
  vec3 q = vec3(cs * nrm.x - sn * nrm.z, nrm.y, sn * nrm.x + cs * nrm.z);
  // latitude, and longitude round the upright (0 toward the camera); at the poles atan needs a direction
  vec2 around = vec2(-q.z, q.x);
  around.x += step(dot(around, around), 1e-12);
  float lat = asin(clamp(q.y, -1.0, 1.0));
  float lon = atan(around.y, around.x);
  // rows of mirrors up the ball, each row with as many as fit round it
  float rows = floor(0.5 * n + 0.5);
  float v = (lat / PI + 0.5) * rows;
  float row = min(floor(v), rows - 1.0);
  float latC = ((row + 0.5) / rows - 0.5) * PI;
  float cols = max(3.0, floor(n * cos(latC) + 0.5));
  float u = (lon / TAU + 0.5) * cols;
  float lonC = ((floor(u) + 0.5) / cols - 0.5) * TAU;
  // how far in from the mirror's nearest edge, in mirror heights
  float edge = min(min(fract(u), 1.0 - fract(u)) * cos(lat) * TAU / cols, min(v - row, 1.0 - (v - row)) * PI / rows) * rows / PI;
  // the mirror's own facing, back out of the ball's frame
  vec3 m = vec3(cos(latC) * sin(lonC), sin(latC), -cos(latC) * cos(lonC));
  vec3 mw = vec3(cs * m.x + sn * m.z, m.y, -sn * m.x + cs * m.z);
  // the picture at the mirror's middle, wrapped as ball wraps it: the front half, and its mirror image behind
  vec3 pic = texture(uTex, vec2(lonC, latC) / PI + 0.5).rgb;
  // a key light from the upper left and a dimmer one from the right; a mirror flashes when it turns one to the camera
  vec3 light = normalize(vec3(-0.5, 0.6, -0.65));
  vec3 bounce = reflect(view, mw);
  float glint = pow(max(dot(bounce, light), 0.0), 80.0) + 0.6 * pow(max(dot(bounce, normalize(vec3(0.7, 0.2, -0.7))), 0.0), 80.0);
  float diff = max(dot(mw, light), 0.0);
  // a thin dark gap between the mirrors, a bright line just inside each one's edge
  float aa = max(fwidth(edge), 1e-4);
  float glass = smoothstep(0.05 - aa, 0.05 + aa, edge);
  float rim = glass * (1.0 - smoothstep(0.05 + aa, 0.12 + 2.0 * aa, edge));
  vec3 mirror = (pic + 0.04) * (0.3 + 0.8 * diff) + 0.35 * rim + 2.0 * sparkle * glint;
  // the bloom: soft over the spot where a smooth ball would shine, with a thin cross through it, and round the ball
  vec3 hn = normalize(light + vec3(0.0, 0.0, -1.0));
  vec2 dp = p - hn.xy * F / (dist + hn.z);
  float r = 0.5 * size;   // the ball's radius on the picture, about
  float star = exp(-abs(dp.y) / 0.004 - abs(dp.x) / (0.6 * r)) + exp(-abs(dp.x) / 0.004 - abs(dp.y) / (0.6 * r));
  float bloom = sparkle * (0.3 * exp(-dot(dp, dp) / (0.12 * r * r)) + 0.5 * star);
  float halo = (0.15 + 0.2 * sparkle) * exp(-8.0 * max(d - 1.0, 0.0)) * (1.0 - on);
  vec3 c = mix(vec3(0.02), mirror, glass) * on + (bloom + halo) * vec3(1.0, 0.95, 0.88);
  outColor = opaque(clamp(c, 0.0, 1.0));
}`,
  },

  // Task 9 (the audit's two). Print holds twelve already, so cmyk is in Combine: four inks laid over each other.
  // Four dot screens, one per ink, each at its own angle; each dot as big as the picture needs of that ink at its
  // middle; the inks multiplied over the paper, so their overlaps rebuild the colours and the screens form rosettes.
  cmyk: {
    group: 'blend',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 3, 48, 1, 9], ['angle', 0, 90, 1, 0], ['soft', 0, 1, 0.01, 0.2], ['paper', 0, 1, 0.01, 0.3]],
    hint: 'Cyan, magenta, yellow and black dots printed on paper.',
    glsl: `const float PI = 3.14159265;
// the four inks a colour needs: cyan, magenta and yellow for its hue, black for its darkness
vec4 inks(vec3 c) {
  float black = 1.0 - max(c.r, max(c.g, c.b));
  return vec4(clamp((1.0 - c - black) / max(1.0 - black, 1e-4), 0.0, 1.0), black);
}
// how much of this pixel one ink's screen covers: the screen turned by a, its dots cell pixels apart, each as big as
// the ink (picked from the four by pick) the picture needs at its middle, its edge e pixels soft; a dot smaller than
// the edge fades rather than staying half on
float screen(float a, float cell, float e, vec4 pick) {
  mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
  vec2 q = transpose(turn) * gl_FragCoord.xy;
  vec2 at = (floor(q / cell) + 0.5) * cell;
  float r = cell * sqrt(dot(inks(texture(uTex, turn * at / uRes).rgb), pick) / PI);
  return clamp(min((r - length(q - at)) / e + 0.5, 2.0 * r / e), 0.0, 1.0);
}
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 2.0);
  float a = radians(P_angle);
  float e = max(P_soft * 0.4 * cell, 1.0);
  vec3 paper = mix(vec3(0.98, 0.98, 0.96), vec3(0.95, 0.9, 0.78), P_paper);   // white to warm
  // the usual screen angles: cyan 15, magenta 75, yellow 0 and black 45 degrees
  float cy = screen(a + 0.26179939, cell, e, vec4(1.0, 0.0, 0.0, 0.0));
  float mg = screen(a + 1.30899694, cell, e, vec4(0.0, 1.0, 0.0, 0.0));
  float ye = screen(a, cell, e, vec4(0.0, 0.0, 1.0, 0.0));
  float bk = screen(a + 0.78539816, cell, e, vec4(0.0, 0.0, 0.0, 1.0));
  // each ink takes away the light it does not pass, over the paper
  vec3 look = paper * mix(vec3(1.0), vec3(0.0, 0.68, 0.94), cy) * mix(vec3(1.0), vec3(0.93, 0.0, 0.55), mg)
    * mix(vec3(1.0), vec3(1.0, 0.92, 0.0), ye) * mix(vec3(1.0), vec3(0.12, 0.11, 0.13), bk);
  outColor = opaque(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, look, amount));
}`,
  },

  // Strokes on tracks. Each square of a grid (size pixels across) holds the end of one track, a point in the middle
  // half of the square; a track is the way the wind blows into that point, a length and a half long. Along it a stroke
  // a length long slides down toward the point over its life, its head bright and its tail fading, then starts again
  // at the top. The wind follows the picture's large shapes where they are clear and a slow breeze where it is flat:
  // its slope is read at the corners of a coarse grid (three tracks apart) and blended between them, so the field is
  // smooth and the same for every pixel, however fine the picture's detail. From each pixel the way downstream is
  // followed in 12 steps (none longer than a square, so a stroke is at most 8 squares long); where it passes within half
  // a stroke of a track's end, the pixel is on that track. 26 reads a pixel, and the 4 sliders' maps. (`flow` is
  // taken, by the liquid drift.)
  // ponytail: about 130 transcendentals and 5 thousand other operations a pixel, the heaviest of the looks bar dither's
  // error diffusion; one breeze per two steps would save a tenth more but bend the second step off the shared field
  wind: {
    group: 'liquid',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 8, 64, 1, 20], ['length', 0, 1, 0.01, 0.5], ['speed', 0, 2, 0.01, 0.3]],
    hint: 'Thin strokes blow across the picture and round its shapes.',
    glsl: `const float PI = 3.14159265;
// the brightness at the four corners of square n of a grid g pixels across: n, n + x, n + y, n + 1
vec4 corners(vec2 n, float g) {
  return vec4(dot(texture(uTex, n * g / uRes).rgb, LUMA), dot(texture(uTex, (n + vec2(1.0, 0.0)) * g / uRes).rgb, LUMA),
    dot(texture(uTex, (n + vec2(0.0, 1.0)) * g / uRes).rgb, LUMA), dot(texture(uTex, (n + 1.0) * g / uRes).rgb, LUMA));
}
// the slope of the brightness blended between those corners, at f (0..1 across the square): 1 across a square from
// black to white
vec2 wide(vec4 b, vec2 f) { return vec2(mix(b.y - b.x, b.w - b.z, f.y), mix(b.z - b.x, b.w - b.y, f.x)); }
// the breeze where the picture is flat: an angle from slow crossing waves, p in pixels of a picture 720 high
vec2 breeze(vec2 p, float t) {
  float a = 1.3 * sin(0.0041 * p.x + 0.0017 * p.y + 0.31 * t) + 1.1 * sin(0.0053 * p.y - 0.0023 * p.x - 0.23 * t + 1.7)
    + 0.6 * sin(0.0091 * (p.x + p.y) + 0.17 * t + 4.1);
  return vec2(cos(a), sin(a));
}
// the light the stroke on square n's track gives this pixel (x), and the track's end (yz, in squares), when this
// pixel's way downstream runs from a to b (in squares, a step h pixels long) after before pixels; s the square's side,
// len a stroke's length, w half its width
vec3 stroke(vec2 n, vec2 a, vec2 b, float before, float h, float s, float len, float t, float w) {
  vec3 r = vec3(lattice(vec3(n, 3.0)), lattice(vec3(n, 5.0)), lattice(vec3(n, 8.0)));
  vec2 end = n + 0.25 + 0.5 * r.xy;
  vec2 ab = b - a;
  float k = clamp(dot(end - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  float dist = length(a + k * ab - end) * s;   // pixels between the way and the track's end
  float phase = fract(0.15 * t + r.z);
  // 0 at the stroke's head, 1 at its tail's end: the head is (1 - phase) half a length up the track
  float rel = (before + k * h - (1.0 - phase) * 0.5 * len) / len;
  float on = step(0.45, fract(13.0 * r.z)) * step(0.0, rel) * step(rel, 1.0);
  float hw = w * (1.0 + 0.7 * (1.0 - smoothstep(0.0, 0.08, rel)));   // a little wider at the head
  return vec3(on * sin(PI * phase) * pow(max(1.0 - rel, 0.0), 1.5) * clamp(hw + 0.5 - dist, 0.0, 1.0), end);
}
// the brighter of two strokes' lights, with its track's end
vec3 brighter(vec3 x, vec3 y) { return y.x > x.x ? y : x; }
void main() {
  float amount = P_amount;
  float s = max(P_size * uScale, 4.0);
  float len = s * mix(3.0, 8.0, P_length);   // a stroke's length: 3 to 8 squares
  float t = uTime * P_speed;
  vec2 px = gl_FragCoord.xy;
  vec3 c = texture(uTex, px / uRes).rgb;
  float h = 1.5 * len / 12.0;   // at most a square: 1.5 times 8 squares over 12 steps
  float w = 0.5 * max(uScale, 1.0);
  float big = 3.0 * s;   // the field's grid
  vec3 lit = vec3(0.0, px / s);   // the brightest stroke's light here, and its track's end
  vec2 p = px;
  vec2 v = breeze(px / uScale, t);
  for (int k = 0; k < 6; k++) {
    // the corners of the field's square here, read once for two steps (a step is a third of that square at most, so
    // the second may run a little past it, the blend carried on)
    vec2 n = floor(p / big);
    vec4 cn = corners(n, big);
    for (int j = 0; j < 2; j++) {
      // the way on: along the large shapes' contours where the wide slope is clear, with the breeze where it is flat
      vec2 g = wide(cn, p / big - n);
      vec2 air = breeze(p / uScale, t);
      vec2 along = vec2(-g.y, g.x);
      along = dot(along, air) < 0.0 ? -along : along;
      vec2 dir = normalize(mix(air, along / max(length(along), 1e-4), smoothstep(0.04, 0.2, length(g))));
      dir = dot(dir, v) < 0.0 ? -dir : dir;
      v = dir;
      vec2 q = p + dir * h;
      vec2 a = p / s;
      vec2 b = q / s;
      float before = float(2 * k + j) * h;
      // a step no longer than a square passes a track's end only in the squares of its two ends or of its middle
      // (each square once: the same square twice gives the same light)
      vec2 na = floor(a);
      vec2 nb = floor(b);
      vec2 nm = floor(0.5 * (a + b));
      lit = brighter(lit, stroke(na, a, b, before, h, s, len, t, w));
      if (any(notEqual(nb, na))) lit = brighter(lit, stroke(nb, a, b, before, h, s, len, t, w));
      if (any(notEqual(nm, na)) && any(notEqual(nm, nb))) lit = brighter(lit, stroke(nm, a, b, before, h, s, len, t, w));
      p = q;
    }
  }
  // a stroke takes one colour, mostly the picture's at its track's end, so it reads as one line over fine detail: the
  // picture's own colour where it has one, a soft white over black, on the picture darkened
  vec3 e = mix(c, texture(uTex, lit.yz * s / uRes).rgb, 0.7);
  float l = clamp(dot(e, LUMA), 0.0, 1.0);
  float top = max(e.r, max(e.g, e.b));
  vec3 tint = mix(vec3(0.85), e / max(top, 0.05), smoothstep(0.03, 0.25, top)) * (0.65 + 0.6 * sqrt(l));
  outColor = opaque(clamp(mix(c, 0.15 * c + lit.x * tint, amount), 0.0, 1.0));
}`,
  },
} satisfies Record<string, Effect>;
