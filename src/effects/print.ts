import type { Effect } from './pack';

// Shared pieces of GLSL, spliced into the bodies that use them.

// value noise in 0..1, eased between whole q; z picks one of many fixed fields
const VN = `float vn(vec2 q, float z) {
  vec2 i = floor(q);
  vec2 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lattice(vec3(i, z)), lattice(vec3(i.x + 1.0, i.y, z)), f.x),
    mix(lattice(vec3(i.x, i.y + 1.0, z)), lattice(vec3(i + 1.0, z)), f.x), f.y);
}
`;
// how much of a pixel a line covers, hw pixels either side of its middle and dist pixels from it; a line thinner than
// a pixel fades out rather than staying half on
const INKLINE = `float inkline(float dist, float hw) { return clamp(min(hw + 0.5 - dist, 2.0 * hw), 0.0, 1.0); }
`;
// the picture's colour at full brightness (near-black stays dark)
const OWN = `vec3 own(vec3 c) { return c / max(max(c.r, max(c.g, c.b)), 0.05); }
`;
const PAPER = `const vec3 PAPER = vec3(0.96, 0.94, 0.88);
`;
// tone() (which the body defines first) at the 3 x 3 points d apart round uv: x and y its Sobel slope (8 times the
// change over one step of d), z their blurred mean
const SLOPE = `vec3 slope(vec2 uv, vec2 d) {
  float tl = tone(uv + vec2(-d.x, d.y));
  float t = tone(uv + vec2(0.0, d.y));
  float tr = tone(uv + d);
  float l = tone(uv - vec2(d.x, 0.0));
  float m = tone(uv);
  float r = tone(uv + vec2(d.x, 0.0));
  float bl = tone(uv - d);
  float b = tone(uv - vec2(0.0, d.y));
  float br = tone(uv + vec2(d.x, -d.y));
  return vec3(tr + 2.0 * r + br - tl - 2.0 * l - bl, tl + 2.0 * t + tr - bl - 2.0 * b - br,
    (4.0 * m + 2.0 * (t + l + r + b) + tl + tr + bl + br) / 16.0);
}
`;
// brightness over a stroke's width (five taps o apart), so lone specks of the picture draw nothing
const SPREAD = `float spread(vec2 uv, vec3 c, vec2 o) {
  return (4.0 * dot(c, LUMA) + dot(texture(uTex, uv + vec2(o.x, 0.0)).rgb + texture(uTex, uv - vec2(o.x, 0.0)).rgb
    + texture(uTex, uv + vec2(0.0, o.y)).rgb + texture(uTex, uv - vec2(0.0, o.y)).rgb, LUMA)) / 8.0;
}
`;

// Darkness for the ink looks is 1 - sqrt(brightness), as the eye sees it, so a night picture keeps its middle tones.
// filled by Task 7 of docs/superpowers/plans/2026-12-03-desin-effects-library.md
export const print = {
  // four sets of strokes, at the angle, across it and on the two diagonals between, each coming in as it darkens
  hatch: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 3, 24, 1, 7], ['angle', 0, 180, 1, 45], ['colour', 0, 1, 0.01, 0]],
    hint: 'Pen strokes that cross more where it is darker.',
    glsl: `${PAPER}const vec3 INK = vec3(0.07, 0.07, 0.09);
${VN}${INKLINE}${OWN}${SPREAD}// one set of pen strokes gap pixels apart along direction a, up to hw pixels either side of their middles: each
// stroke wanders a little, breaks off now and then and thins to its ends
float strokes(vec2 p, float a, float gap, float hw) {
  vec2 d = vec2(cos(a), sin(a));
  float across = dot(p, vec2(-d.y, d.x));
  float along = dot(p, d);
  float row = floor(across / gap + 0.5);
  // up to 0.15 gap off, so with hw at most 0.2 gap a stroke never reaches the row boundary
  float centre = (row + 0.3 * (vn(vec2(along / (gap * 5.0), row), a) - 0.5)) * gap;
  float f = fract(along / (gap * 12.0) + lattice(vec3(row, a, 1.0)));
  return inkline(abs(across - centre), hw * smoothstep(0.0, 0.08, f) * (1.0 - smoothstep(0.9, 1.0, f)));
}
void main() {
  float amount = P_amount;
  float gap = P_size * uScale;
  float a = radians(P_angle);
  float colour = P_colour;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  float dark = 1.0 - sqrt(clamp(spread(uv, c, 0.5 * gap / uRes), 0.0, 1.0));
  float clear = 1.0;
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float hw = 0.2 * gap * clamp((dark - 0.1 - 0.2 * fk) / 0.2, 0.0, 1.0);
    clear *= 1.0 - strokes(gl_FragCoord.xy, a + radians(90.0 * mod(fk, 2.0) + 45.0 * floor(fk / 2.0)), gap, hw);
  }
  vec3 look = mix(PAPER * mix(vec3(1.0), own(c), colour), INK, 1.0 - clear);
  outColor = opaque(mix(c, look, amount));
}`,
  },

  // one dot at most per cell, somewhere inside it; each dot has its own darkness at which it comes in, and grows from
  // nothing there, so dots do not pop as the picture changes. With ink, every cell has a dot, larger, in the picture's
  // colour at its middle, the dots overlapping on the paper as a pointillist's do.
  stipple: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 3, 16, 1, 5], ['dot', 0, 1, 0.01, 0.5], ['colour', 0, 1, 0.01, 0], ['ink', 0, 1, 1, 0]],
    hint: 'Ink dots, packed closer where it is darker.',
    glsl: `${PAPER}const vec3 INK = vec3(0.07, 0.07, 0.09);
${INKLINE}${OWN}void main() {
  float amount = P_amount;
  float gap = P_size * uScale;
  float most = mix(0.25, 0.7, P_dot) * gap;   // a dot's radius where the picture is black
  float colour = P_colour;
  float dyed = P_ink;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  // a dot sits within 0.35 gap of its cell's middle, its radius at most 0.7 gap, so only the cells next door reach here
  vec2 cell = floor(gl_FragCoord.xy / gap);
  if (dyed < 0.5) {
    float ink = 0.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = cell + vec2(float(i), float(j));
        vec2 at = (g + 0.15 + 0.7 * vec2(lattice(vec3(g, 1.0)), lattice(vec3(g, 2.0)))) * gap;
        float dark = 1.0 - sqrt(clamp(dot(texture(uTex, at / uRes).rgb, LUMA), 0.0, 1.0));
        float r = most * mix(0.5, 1.0, dark) * smoothstep(0.0, 0.15, dark - 0.85 * lattice(vec3(g, 3.0)));
        ink = max(ink, inkline(length(gl_FragCoord.xy - at), r));
      }
    }
    vec3 look = mix(PAPER * mix(vec3(1.0), own(c), colour), INK, ink);
    outColor = opaque(mix(c, look, amount));
  } else {
    // each cell's dot in the colour at its middle, a little richer, laid over the dots of the cells before it
    vec3 look = PAPER * mix(vec3(1.0), own(c), colour);
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = cell + vec2(float(i), float(j));
        vec2 at = (g + 0.15 + 0.7 * vec2(lattice(vec3(g, 1.0)), lattice(vec3(g, 2.0)))) * gap;
        vec3 d = texture(uTex, at / uRes).rgb;
        float dark = 1.0 - sqrt(clamp(dot(d, LUMA), 0.0, 1.0));
        float r = min(1.3 * most * mix(0.75, 1.0, dark), 0.7 * gap);
        look = mix(look, clamp(mix(vec3(dot(d, LUMA)), d, 1.3), 0.0, 1.0), inkline(length(gl_FragCoord.xy - at), r));
      }
    }
    outColor = opaque(mix(c, look, amount));
  }
}`,
  },

  // outlines where the brightness changes (measured against the brightness round it, so the dark parts of a night
  // picture still draw), found a little off as by an unsteady hand; light diagonal shading where it is darker
  sketch: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 0.5, 4, 0.1, 1], ['detail', 0, 1, 0.01, 0.5], ['shade', 0, 1, 0.01, 0.5],
      ['colour', 0, 1, 0.01, 0]],
    hint: 'A pencil drawing: soft outlines and light shading.',
    glsl: `${PAPER}const vec3 LEAD = vec3(0.2, 0.2, 0.23);
${VN}${OWN}float tone(vec2 uv) { return dot(texture(uTex, uv).rgb, LUMA); }
${SLOPE}void main() {
  float amount = P_amount;
  float d = P_size * uScale;
  float gain = mix(0.3, 3.0, P_detail);
  float shade = P_shade;
  float colour = P_colour;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = gl_FragCoord.xy / uScale;   // in pixels of a picture 720 high
  vec3 c = texture(uTex, uv).rgb;
  vec2 hand = (vec2(vn(p / 24.0, 1.0), vn(p / 24.0, 2.0)) - 0.5) * 3.0 * uScale / uRes;
  vec3 s = slope(uv + hand, d / uRes);
  float grain = vn(p / 1.5, 3.0);
  float line = smoothstep(0.8, 2.0, length(s.xy) / (s.z + 0.06) * gain) * mix(0.55, 1.0, grain);
  // long thin strokes on the diagonal
  float streak = vn(vec2((p.x + p.y) / 40.0, (p.y - p.x) / 2.2), 4.0);
  float shading = shade * (1.0 - sqrt(clamp(s.z, 0.0, 1.0))) * mix(0.3, 1.0, streak);
  float lead = 1.0 - (1.0 - 0.9 * line) * (1.0 - 0.7 * shading);
  vec3 pencil = mix(LEAD, own(c) * 0.55, colour);
  outColor = opaque(mix(c, mix(PAPER * (0.96 + 0.04 * grain), pencil, lead), amount));
}`,
  },

  // the picture's hue made bolder, its brightness lifted and cut into flat bands; dots on a 45 degree screen in the
  // darker half, growing as it darkens; the deepest shadows solid; outlines where the brightness changes
  comic: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['levels', 2, 6, 1, 3], ['size', 3, 20, 1, 6], ['ink', 0, 1, 0.01, 0.6]],
    hint: 'Inked outlines, flat colours and dot shading.',
    glsl: `const vec3 INK = vec3(0.05, 0.04, 0.08);
${INKLINE}float tone(vec2 uv) { return dot(texture(uTex, uv).rgb, LUMA); }
${SLOPE}void main() {
  float amount = P_amount;
  float levels = floor(P_levels + 0.5);
  float cell = P_size * uScale;
  float ink = P_ink;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  vec3 s = slope(uv, vec2(1.5 * uScale) / uRes);
  float line = smoothstep(1.0, 2.0, length(s.xy) / (s.z + 0.1) * 4.0 * ink);
  float top = max(c.r, max(c.g, c.b));
  float v = pow(max(top, 1e-4), 0.6);
  vec3 hue = c / max(top, 0.05);
  hue = clamp(mix(vec3(dot(hue, LUMA)), hue, 1.5), 0.0, 1.0);
  // the band, eased into the next over about a pixel
  float x = v * levels;
  float band = min(floor(x) + smoothstep(1.0 - clamp(fwidth(x), 0.02, 0.5), 1.0, fract(x)), levels - 1.0);
  vec3 plain = hue * (band + 1.0) / levels;
  vec2 q = mat2(0.70710678, -0.70710678, 0.70710678, 0.70710678) * gl_FragCoord.xy;
  vec2 at = (floor(q / cell) + 0.5) * cell;
  float dots = inkline(length(q - at), cell * sqrt((1.0 - smoothstep(0.15, 0.55, v)) / 3.14159265));
  float solid = 1.0 - smoothstep(0.1, 0.15, v);
  vec3 look = mix(mix(plain, INK, max(0.85 * dots, solid)), INK, line);
  outColor = opaque(mix(c, look, amount));
}`,
  },

  // two inks, each printed from its own sheet, the sheets shift pixels apart: the first where the picture lacks green,
  // the second (a third of the way back round the colour wheel) where it lacks red, so white is bare paper and black
  // is both inks over each other
  riso: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['hue', 0, 360, 1, 330], ['shift', 0, 24, 0.5, 4], ['grain', 0, 1, 0.01, 0.6]],
    hint: 'A grainy two-ink print, its inks slightly apart.',
    glsl: `${PAPER}${VN}// grain in 0..1 for one ink: specks about a pixel across, clumped a little
float speck(vec2 p, float z) { return 0.6 * lattice(vec3(floor(p / 1.3), z)) + 0.4 * vn(p / 5.0, z + 1.0); }
// how much of the paper an ink covers: its density, smooth at grain 0, broken into specks at 1
float cover(float density, float n, float grain) {
  float t = mix(0.5, n, grain);
  float w = mix(0.5, 0.06, grain);
  return smoothstep(t - w, t + w, density);
}
void main() {
  float amount = P_amount;
  float hue = P_hue;
  vec2 o = P_shift * uScale * vec2(0.8, -0.6) / uRes;
  float grain = P_grain;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = gl_FragCoord.xy / uScale;
  vec3 c = texture(uTex, uv).rgb;
  // at most 0.88, so even the solids show a few specks of paper
  float da = 0.88 * (1.0 - dot(texture(uTex, uv + o).rgb, vec3(0.15, 0.7, 0.15)));
  float db = 0.88 * (1.0 - dot(texture(uTex, uv - o).rgb, vec3(0.75, 0.25, 0.0)));
  vec3 look = PAPER * mix(vec3(1.0), hsv(hue, 0.72, 1.0), cover(da, speck(p, 3.0), grain))
    * mix(vec3(1.0), hsv(hue - 120.0, 0.85, 0.95), cover(db, speck(p, 9.0), grain));
  outColor = opaque(mix(c, look, amount));
}`,
  },

  // brightness (square-rooted, so dark parts keep some relief) as a height, up to depth at white, lit from the angle:
  // flat ground mid-grey, slopes facing the light brighter
  emboss: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['angle', 0, 360, 1, 135], ['size', 1, 10, 0.5, 3], ['depth', 0, 1, 0.01, 0.4],
      ['colour', 0, 1, 0.01, 0]],
    hint: 'The picture pressed into grey relief, lit from an angle.',
    glsl: `${OWN}float tone(vec2 uv) { return sqrt(dot(texture(uTex, uv).rgb, LUMA) + 0.01); }
${SLOPE}void main() {
  float amount = P_amount;
  float a = radians(P_angle);
  float d = P_size * uScale;
  float height = mix(4.0, 80.0, P_depth) * uScale;   // pixels high at white
  float colour = P_colour;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  vec3 s = slope(uv, vec2(d) / uRes);
  vec3 n = normalize(vec3(-s.xy * height / (8.0 * d), 1.0));
  vec3 sun = normalize(vec3(cos(a), sin(a), 0.7));
  float grey = clamp(0.5 * dot(n, sun) / sun.z, 0.0, 1.0);
  outColor = opaque(mix(c, grey * mix(vec3(1.0), own(c), colour), amount));
}`,
  },

  // Kuwahara: each pixel takes the mean colour of whichever of its four quadrants is most even, so edges stay sharp
  // between flat dabs; soft lets the other quadrants in by how nearly as even they are. With stroke, broad brush
  // strokes over the dabs, laid along the shapes, the paint dragged along each, a ridge of light on its round top.
  paint: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 2, 20, 1, 6], ['soft', 0, 1, 0.01, 0.25], ['canvas', 0, 1, 0.01, 0.3],
      ['stroke', 0, 1, 0.01, 0]],
    hint: 'Flat dabs of oil paint that keep edges sharp.',
    glsl: `// one quadrant round uv, on the side dir points to, r pixels across: its mean colour (rgb) and how much its
// brightness varies (a)
// ponytail: 3 x 3 taps a quadrant (36 reads), sparse at large sizes; 4 x 4 (64) if big dabs look grainy
vec4 quadrant(vec2 uv, vec2 dir, float r) {
  vec3 sum = vec3(0.0);
  float sq = 0.0;
  for (int j = 0; j < 3; j++) {
    for (int i = 0; i < 3; i++) {
      vec3 s = texture(uTex, uv + dir * (vec2(float(i), float(j)) + 0.5) * r / 3.0 / uRes).rgb;
      float l = dot(s, LUMA);
      sum += s;
      sq += l * l;
    }
  }
  vec3 m = sum / 9.0;
  float lm = dot(m, LUMA);
  return vec4(m, max(sq / 9.0 - lm * lm, 0.0));
}
void main() {
  float amount = P_amount;
  float r = P_size * uScale;
  float soft = P_soft;
  float canvas = P_canvas;
  float stroke = P_stroke;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  vec4 q0 = quadrant(uv, vec2(1.0, 1.0), r);
  vec4 q1 = quadrant(uv, vec2(-1.0, 1.0), r);
  vec4 q2 = quadrant(uv, vec2(-1.0, -1.0), r);
  vec4 q3 = quadrant(uv, vec2(1.0, -1.0), r);
  // the most even quadrant weighs 1, so the weights never sum to nothing
  float least = min(min(q0.a, q1.a), min(q2.a, q3.a));
  vec4 w = exp(-(vec4(q0.a, q1.a, q2.a, q3.a) - least) / max(soft * soft * 0.01, 1e-5));
  vec3 paint = (q0.rgb * w.x + q1.rgb * w.y + q2.rgb * w.z + q3.rgb * w.w) / (w.x + w.y + w.z + w.w);
  // oil colours run a little richer, and the weave of the canvas shows through
  paint = mix(vec3(dot(paint, LUMA)), paint, 1.2);
  if (stroke > 0.0) {
    // Brush strokes over the dabs: one to a square of a grid, each a band with round ends 1.5 size wide and up to
    // 5 to 10 sizes long as stroke grows, lying over its neighbours by a hash of its square. Each runs one way along
    // the field at its middle: the slope of the brightness blended between the nodes of a coarser grid (three squares
    // apart), so neighbouring strokes run alike, round the large shapes. 11 reads more than the dabs.
    float hw = 0.75 * r;                    // half a stroke's width, in pixels
    float hl = mix(2.5, 5.0, stroke) * r;   // half its length, at most
    // The grid is set by size alone, for the longest strokes (stroke 1), so the strokes stay put as stroke moves (it is
    // often driven by the music): stroke lengthens them, and lays them on, from nothing at 0. A stroke's middle is in
    // the middle half of its square, a quarter of a square in from its edges, so it reaches at most 5 r less that
    // (0.93 of a square) past them: never past the squares next door, but for its half-pixel soft edge at the
    // smallest sizes.
    float cell = 0.85 * 5.0 * r;
    float big = 3.0 * cell;
    vec2 sq = floor(gl_FragCoord.xy / cell);
    // the coarse grid's nodes round the nine squares here (which span at most two of its squares each way)
    vec2 base = floor((sq - 1.0) * cell / big);
    float b[9];
    for (int j = 0; j < 3; j++) {
      for (int i = 0; i < 3; i++) b[i + 3 * j] = dot(texture(uTex, (base + vec2(float(i), float(j))) * big / uRes).rgb, LUMA);
    }
    // the stroke on top here: its middle, its way, this pixel along and across it, its half length
    float best = -1.0;
    float cover = 0.0;
    vec2 mid = gl_FragCoord.xy;
    vec2 dir = vec2(1.0, 0.0);
    vec2 at = vec2(0.0);
    float reach = hl;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = sq + vec2(float(i), float(j));
        vec3 hsh = vec3(lattice(vec3(g, 21.0)), lattice(vec3(g, 22.0)), lattice(vec3(g, 23.0)));
        vec2 m = (g + 0.25 + 0.5 * hsh.xy) * cell;
        vec2 x = m / big - base;
        vec2 k = clamp(floor(x), 0.0, 1.0);
        vec2 f = x - k;
        int n0 = int(k.x) + 3 * int(k.y);
        vec2 sl = vec2(mix(b[n0 + 1] - b[n0], b[n0 + 4] - b[n0 + 3], f.y), mix(b[n0 + 3] - b[n0], b[n0 + 4] - b[n0 + 1], f.x));
        // along the contour where the slope is clear; where the picture is flat, a way of its own near the diagonal
        vec2 lean = vec2(cos(0.5 + 0.6 * hsh.z), sin(0.5 + 0.6 * hsh.z));
        vec2 along = vec2(-sl.y, sl.x);
        along = dot(along, lean) < 0.0 ? -along : along;
        vec2 d = normalize(mix(lean, along / max(length(along), 1e-4), smoothstep(0.02, 0.1, length(sl))));
        vec2 rel = gl_FragCoord.xy - m;
        float a = dot(rel, d);
        float e = dot(rel, vec2(-d.y, d.x));
        float len = hl * (0.75 + 0.25 * hsh.x);
        float cov = clamp(0.5 + hw - length(vec2(max(abs(a) - (len - hw), 0.0), e)), 0.0, 1.0);
        if (cov > 0.0 && hsh.z > best) { best = hsh.z; cover = cov; mid = m; dir = d; at = vec2(a, e); reach = len; }
      }
    }
    // its colour: the picture along its middle line, here and at its middle, so the paint is dragged along it
    vec3 sc = 0.5 * (texture(uTex, mid / uRes).rgb + texture(uTex, (mid + dir * clamp(at.x, -reach, reach)) / uRes).rgb);
    sc = mix(vec3(dot(sc, LUMA)), sc, 1.2);
    // round across with three shallow grooves of the brush, sqrt(1 - u^2) + 0.15 cos(3 pi u): its slope across, from
    // which the light from the upper left falls on it, a ridge of light along the side that faces it
    float u = clamp(at.y / hw, -1.0, 1.0);
    float rise = -u / sqrt(max(1.0 - u * u, 0.05)) - 1.41371669 * sin(9.42477796 * u);
    vec3 n = normalize(vec3(-0.5 * stroke * rise * vec2(-dir.y, dir.x), 1.0));
    vec3 sun = normalize(vec3(-0.5, 0.6, 0.65));
    float shade = dot(n, sun) / sun.z;
    float shine = pow(max(dot(n, normalize(sun + vec3(0.0, 0.0, 1.0))), 0.0), 16.0);
    // the light lies on the paint, so none where the picture is black; a stroke thins into the dabs at its ends
    vec3 brush = sc * mix(1.0, shade, 0.6) + 0.3 * stroke * shine * smoothstep(0.02, 0.15, dot(sc, LUMA));
    paint = mix(paint, brush, stroke * cover * (1.0 - 0.5 * smoothstep(0.6, 1.0, abs(at.x) / reach)));
  }
  vec2 p = gl_FragCoord.xy / uScale * 1.6;
  float weave = sin(p.x) * sin(p.y);
  paint = paint * (1.0 + 0.15 * canvas * weave) + 0.03 * canvas * weave;
  outColor = opaque(clamp(mix(c, paint, amount), 0.0, 1.0));
}`,
  },

  // a soft blur of the picture laid on paper as transparent paint, read from a place that wanders so the washes run
  // over their edges; pigment gathers in a darker rim where a wash meets lighter ground, and the paper's tooth
  // catches it unevenly
  watercolour: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 2, 40, 1, 10], ['bleed', 0, 1, 0.01, 0.5], ['grain', 0, 1, 0.01, 0.5]],
    hint: 'Soft washes of watercolour that bleed on paper.',
    glsl: `${PAPER}${VN}const int TAPS = 24;
void main() {
  float amount = P_amount;
  float size = P_size * uScale;
  float bleed = P_bleed;
  float grain = P_grain;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = gl_FragCoord.xy / uScale;
  vec3 c = texture(uTex, uv).rgb;
  // up to 12 pixels off at bleed 1
  vec2 at = uv + (vec2(vn(p / 40.0, 3.0), vn(p / 40.0, 7.0)) - 0.5) * 24.0 * bleed * uScale / uRes;
  // a golden-angle spiral: its first third lies within 0.58 of size (the wash), the whole of it is the wider ground
  vec3 wash = vec3(0.0);
  vec3 wide = vec3(0.0);
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * size;
    float a = float(i) * 2.39996323;
    vec3 s = texture(uTex, at + r * vec2(cos(a), sin(a)) / uRes).rgb;
    wide += s;
    if (i < 8) wash += s;
  }
  wash /= 8.0;
  wide /= float(TAPS);
  float rim = clamp((dot(wide, LUMA) - dot(wash, LUMA)) * mix(2.0, 8.0, bleed), 0.0, 0.8);
  float tooth = 0.6 * vn(p / 2.5, 11.0) + 0.4 * vn(p / 9.0, 13.0);
  float depth = (1.0 + rim) * mix(1.0, 0.4 + 1.2 * tooth, grain);
  // black leaves a deep indigo, white the paper bare; a deeper wash is as more coats would be
  vec3 tint = mix(vec3(0.13, 0.14, 0.22), vec3(1.0), clamp(wash, 0.0, 1.0));
  vec3 look = PAPER * (1.0 - 0.05 * grain * (1.0 - tooth)) * pow(tint, vec3(depth));
  outColor = opaque(mix(c, look, amount));
}`,
  },

  // lines where the brightness (square-rooted, so the dark parts hold as many levels as the bright, and smoothed over
  // a few pixels) crosses each of levels steps; every fifth line heavier, as on a map; the picture dimmed beneath
  contour: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['levels', 2, 40, 1, 12], ['size', 0.5, 6, 0.1, 1.2], ['colour', 0, 1, 0.01, 1],
      ['speed', -2, 2, 0.01, 0]],
    hint: 'Map contour lines along levels of brightness.',
    glsl: `${INKLINE}float tone(vec2 uv) { return sqrt(clamp(dot(texture(uTex, uv).rgb, LUMA), 0.0, 1.0)); }
${SLOPE}void main() {
  float amount = P_amount;
  float n = floor(P_levels + 0.5);
  float hw = 0.5 * P_size * uScale;
  float colour = P_colour;
  float speed = P_speed;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  float d = 3.0 * uScale;
  vec3 s = slope(uv, vec2(d) / uRes);
  // the lines climb speed levels a second, wrapped every five so the heavier ones stay every fifth; the half keeps
  // pure black off a line
  float v = s.z * n + 0.5 - 5.0 * fract(uTime * speed / 5.0);
  float level = floor(v + 0.5);
  float steep = length(s.xy) / (8.0 * d) * n;   // levels a pixel
  float line = inkline(abs(v - level) / max(steep, 1e-4), hw * (mod(level, 5.0) < 0.5 ? 1.8 : 1.0));
  vec3 ink = mix(vec3(1.0), hsv(240.0 - 260.0 * s.z, 0.8, 1.0), colour);
  outColor = opaque(mix(c, mix(c * 0.25, ink, line), amount));
}`,
  },

  // lines gap apart along the angle, in a slow wave and bending round the shapes (pushed aside by the brightness of a
  // wider patch), each swelling from a hairline in the lights to nearly closing up in the blacks
  engrave: {
    group: 'print',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 3, 20, 0.5, 6], ['angle', 0, 180, 1, 15], ['bend', 0, 1, 0.01, 0.4],
      ['colour', 0, 1, 0.01, 0]],
    hint: 'Fine lines that swell where it is darker, as on a banknote.',
    glsl: `${PAPER}const vec3 INK = vec3(0.06, 0.15, 0.12);
${INKLINE}${OWN}${SPREAD}void main() {
  float amount = P_amount;
  float gap = P_size * uScale;
  float a = radians(P_angle);
  float bend = P_bend;
  float colour = P_colour;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  float dark = 1.0 - sqrt(clamp(spread(uv, c, 0.5 * gap / uRes), 0.0, 1.0));
  vec2 reach = 2.0 * gap / uRes;
  float wide = dot(texture(uTex, uv + reach).rgb + texture(uTex, uv - reach).rgb
    + texture(uTex, uv + vec2(reach.x, -reach.y)).rgb + texture(uTex, uv - vec2(reach.x, -reach.y)).rgb, LUMA) / 4.0;
  vec2 d = vec2(cos(a), sin(a));
  float along = dot(gl_FragCoord.xy, d) / gap;
  float across = dot(gl_FragCoord.xy, vec2(-d.y, d.x)) / gap + bend * (0.5 * sin(along * 0.4) + 2.0 * sqrt(clamp(wide, 0.0, 1.0)));
  float level = floor(across + 0.5);
  float rate = max(length(vec2(dFdx(across), dFdy(across))), 1e-4);   // lines a pixel, the bends included
  float line = inkline(abs(across - level) / rate, 0.5 * mix(0.06, 0.94, dark) / rate);
  vec3 ink = mix(INK, own(c) * 0.5, colour);
  outColor = opaque(mix(c, mix(PAPER, ink, line), amount));
}`,
  },
} satisfies Record<string, Effect>;
