import type { Effect } from './pack';

// Task 8 of docs/superpowers/plans/2026-12-03-desin-effects-library.md: the picture built from small pieces. Sizes are
// pixels of a picture 720 high (times uScale). Each piece takes its colour from one read of the picture at its middle;
// where two pieces meet, their colours blend over a pixel (or a gap is drawn), so no edge is jagged.

// the nearest middle on a lattice of upright hexagons one unit apart side to side (neighbours at 0, 60, 120 ...
// degrees): two rectangular lattices, the nearer point of the two. xy from that middle, zw the middle
const HEX = `vec4 hexAt(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec2 a = (floor(p / s) + 0.5) * s;
  vec2 b = (floor(p / s - 0.5) + 1.0) * s;
  vec2 da = p - a;
  vec2 db = p - b;
  return dot(da, da) < dot(db, db) ? vec4(da, a) : vec4(db, b);
}`;

export const tiles = {
  mosaic: {
    group: 'tiles',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 6, 80, 1, 18], ['gap', 0, 8, 0.1, 2], ['rough', 0, 1, 0.01, 0.8], ['grout', 0, 1, 0.01, 0.25]],
    hint: 'Irregular stone tiles set in grout.',
    glsl: `// a stone's seed: in the middle of its cell, or anywhere in it as rough goes to 1
vec2 seedAt(vec2 cell, float rough) {
  return 0.5 + rough * (vec2(lattice(vec3(cell, 1.0)), lattice(vec3(cell, 2.0))) - 0.5);
}
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 2.0);
  float gap = P_gap * uScale;
  float rough = P_rough;
  float grout = P_grout;
  vec2 x = gl_FragCoord.xy / cell;
  vec2 n = floor(x);
  vec2 f = x - n;
  // the nearest seed (voronoi), then the distance to the nearest border: the bisectors between that seed and the
  // seeds round it, as Inigo Quilez measures voronoi borders
  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + seedAt(n + g, rough) - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  }
  float border = 8.0;
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 r = g + seedAt(n + g, rough) - f;
      vec2 e = r - mr;
      float len = dot(e, e);
      if (len > 1e-5) border = min(border, dot(0.5 * (mr + r), e * inversesqrt(len)));
    }
  }
  float edge = border * cell - 0.5 * gap;   // pixels in from the stone's edge
  vec3 stone = texture(uTex, (x + mr) * cell / uRes).rgb;
  // each stone a shade lighter or darker than the next, and rounded off toward its edge
  stone *= (0.85 + 0.3 * lattice(vec3(n + mg, 3.0))) * mix(0.65, 1.0, smoothstep(0.0, 0.25 * cell, edge));
  // grout fills the gap; under a pixel of gap it fades out rather than leaving half a line
  float line = (1.0 - smoothstep(-0.5, 0.5, edge)) * min(gap, 1.0);
  vec3 c = mix(stone, vec3(grout), line);
  outColor = opaque(clamp(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, c, amount), 0.0, 1.0));
}`,
  },

  bricks: {
    group: 'tiles',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 4, 80, 1, 18], ['width', 1, 4, 0.1, 2], ['gap', 0, 6, 0.1, 1.5], ['stud', 0, 1, 0.01, 0]],
    hint: 'Rows of bricks, each one colour, studded if you like.',
    glsl: `void main() {
  float amount = P_amount;
  float h = max(P_size * uScale, 2.0);   // a brick's height, in pixels
  float span = P_width;                  // its length, in heights
  float gap = P_gap * uScale;
  float stud = P_stud;
  float w = h * span;
  vec2 p = gl_FragCoord.xy;
  float row = floor(p.y / h);
  float shift = 0.5 * w * mod(row, 2.0);   // every other row half a brick along
  vec2 lo = vec2(floor((p.x + shift) / w) * w - shift, row * h);   // the brick's lower left corner
  vec2 q = p - lo;                                                 // this pixel in the brick, 0..(w, h)
  vec3 face = texture(uTex, (lo + 0.5 * vec2(w, h)) / uRes).rgb;
  // pixels in from the brick's left, right, bottom and top, the mortar taken off
  vec4 side = vec4(q.x, w - q.x, q.y, h - q.y) - 0.5 * gap;
  float edge = min(min(side.x, side.y), min(side.z, side.w));
  // a raised face: its top and left edges catch the light, its bottom and right ones fall in shadow
  float b = 0.2 * h;
  float shade = 0.3 * (clamp(1.0 - min(side.w, side.x) / b, 0.0, 1.0) - clamp(1.0 - min(side.z, side.y) / b, 0.0, 1.0));
  // a stud for each whole height along the brick (one at least), lit on its upper left rim, shadowed below right
  float count = max(1.0, floor(span + 0.5));
  float pitch = w / count;
  vec2 o = vec2(q.x - (floor(q.x / pitch) + 0.5) * pitch, q.y - 0.5 * h);
  float r = 0.3 * h;
  float d = length(o);
  float disk = 1.0 - smoothstep(r - 0.75, r + 0.75, d);
  float rim = smoothstep(0.5 * r, r, d) * dot(o, vec2(-0.7071, 0.7071)) / max(d, 1e-4);
  float drop = 1.0 - smoothstep(r - 1.0, r + 1.0, length(o - vec2(0.12, -0.12) * h));
  shade += stud * (0.5 * disk * rim - 0.35 * (1.0 - disk) * drop);
  // the lift lets a black brick still show its edges and studs
  vec3 c = face * (1.0 + shade) + 0.25 * max(shade, 0.0);
  float mortar = (1.0 - smoothstep(-0.5, 0.5, edge)) * min(gap, 1.0);
  c = mix(c, vec3(0.16) + 0.3 * face, mortar);
  outColor = opaque(clamp(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, c, amount), 0.0, 1.0));
}`,
  },

  led: {
    group: 'tiles',
    // shape (later): 0 red, green and blue lights, as there always were; 1 round bulbs, 2 square ones, 3 a marquee
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 4, 48, 1, 12], ['dot', 0.2, 1, 0.01, 0.9], ['glow', 0, 1, 0.01, 0.6],
      ['shape', 0, 3, 1, 0]],
    hint: 'A wall of round red, green and blue lights, or of bulbs.',
    glsl: `const vec3 RED = vec3(1.0, 0.1, 0.06);
const vec3 GREEN = vec3(0.12, 1.0, 0.2);
const vec3 BLUE = vec3(0.15, 0.35, 1.0);
const vec3 WARM = vec3(1.0, 0.8, 0.45);
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 3.0);
  float r = 0.22 * P_dot;   // a light's radius, in cells
  float spread = 0.8 * P_glow;   // the share of each light's brightness that glows round it
  float shape = floor(P_shape + 0.5);
  // Each light gives off the picture's colour over a whole cell, so the wall is about as bright as the picture at
  // every size and glow (0.73: red, green and blue lights together are 1.375 times as bright as white). Of that,
  // spread goes into a halo exp(-(d / 0.35)^2), which holds pi 0.35^2, and the rest into the disk, which holds pi r^2.
  float core = (1.0 - spread) * 0.73 / max(3.14159265 * r * r, 1e-4);
  float glow = spread * 0.73 / (3.14159265 * 0.1225);
  vec2 x = gl_FragCoord.xy / cell;
  vec2 n = floor(x);
  float aa = 0.5 / cell;   // half a pixel, in cells
  vec3 c = vec3(0.0);
  if (shape < 0.5) {
    // this cell's three lights and its neighbours', whose glow reaches over
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = n + vec2(float(i), float(j));
        vec3 v = texture(uTex, (g + 0.5) * cell / uRes).rgb;
        vec2 f = x - g;
        // red and green side by side above, blue below
        vec3 d = vec3(length(f - vec2(0.28, 0.68)), length(f - vec2(0.72, 0.68)), length(f - vec2(0.5, 0.3)));
        vec3 disk = 1.0 - smoothstep(r - aa, r + aa, d);
        // each light as bright as its own colour in the picture; an unlit one still shows faintly grey. A halo is
        // gone (under 1e-5) before the lights of the cells past these nine, so no seam shows
        vec3 lit = v * (core * disk + glow * exp(-d * d / 0.1225));
        c += lit.r * RED + lit.g * GREEN + lit.b * BLUE + 0.06 * (disk.x + disk.y + disk.z);
      }
    }
  } else {
    // one bulb a cell, twice a triad light's radius, lit in the picture's colour at the cell's middle (the marquee's
    // in one warm tint, by brightness alone), its glow round it on the dark between
    float rb = 2.0 * r;
    bool square = shape > 1.5 && shape < 2.5;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = n + vec2(float(i), float(j));
        vec3 v = texture(uTex, (g + 0.5) * cell / uRes).rgb;
        vec2 f = x - g - 0.5;   // from the bulb's middle, in cells
        float d = length(f);
        float edge = square ? max(abs(f.x), abs(f.y)) - 0.85 * rb : d - rb;
        float lit = 1.0 - smoothstep(-aa, aa, edge);
        // a round bulb brightest in its middle; a square one flat, its bevel lit on the upper left, shaded lower right
        vec2 side = abs(f.x) > abs(f.y) ? vec2(sign(f.x), 0.0) : vec2(0.0, sign(f.y));
        float face = square ? 0.85 + 0.4 * dot(side, vec2(-0.70710678, 0.70710678)) * (1.0 - smoothstep(0.0, 0.25 * rb, -edge))
          : 0.75 + 0.25 * (1.0 - min(d * d / (rb * rb), 1.0));
        vec3 hue = shape > 2.5 ? WARM * 1.3 * dot(v, LUMA) : v;
        c += hue * (face * lit + 0.6 * spread * exp(-d * d / 0.1225) * (1.0 - lit)) + 0.05 * lit;
      }
    }
  }
  outColor = opaque(clamp(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, c, amount), 0.0, 1.0));
}`,
  },

  cubes: {
    group: 'tiles',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 8, 160, 1, 36], ['light', 0, 1, 0.01, 0.8], ['angle', 0, 360, 1, 120]],
    hint: 'Stacked cubes seen from a corner, lit on three faces.',
    glsl: `${HEX}
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 4.0);   // a cube's width, in pixels
  float light = P_light;
  float a = radians(P_angle);
  vec4 h = hexAt(gl_FragCoord.xy / cell);
  vec2 o = h.xy;   // from the cube's near corner, the middle of its hexagon, in cube widths
  vec3 face = texture(uTex, h.zw * cell / uRes).rgb;
  // which face: the top one lies above the two edges rising from the corner, then left or right of the one going down
  float aa = 0.75 / cell;
  float top = smoothstep(-aa, aa, 0.8660254 * o.y - 0.5 * abs(o.x));
  float right = smoothstep(-aa, aa, o.x);
  // the sun 50 degrees up, coming from the angle round the cubes; the faces' normals with x right, y up, z toward us
  vec3 sun = vec3(0.6427876 * cos(a), 0.7660444, 0.6427876 * sin(a));
  vec3 lit = max(vec3(sun.y, dot(vec3(-0.8660254, 0.0, 0.5), sun), dot(vec3(0.8660254, 0.0, 0.5), sun)), 0.0);   // top, left, right
  float k = mix(mix(lit.y, lit.z, right), lit.x, top);
  // in shadow a face keeps 0.3 of its colour; the light adds a little of its own so black cubes still show
  vec3 c = face * mix(1.0, 0.3 + k, light) + 0.15 * light * k;
  // a dark seam where one cube meets the next: the hexagon's edge, 0.5 out from its middle
  float rim = max(abs(o.x), dot(abs(o), vec2(0.5, 0.8660254)));
  c *= 1.0 - 0.4 * smoothstep(0.5 - 2.0 * aa, 0.5, rim);
  outColor = opaque(clamp(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, c, amount), 0.0, 1.0));
}`,
  },

  crystal: {
    group: 'tiles',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 4, 120, 1, 28], ['rough', 0, 1, 0.01, 1], ['speed', 0, 2, 0.01, 0.2]],
    hint: 'Flat-coloured irregular cells with no gaps.',
    glsl: `const float TAU = 6.28318531;
// a cell's seed: in its middle, or anywhere in it as rough goes to 1; at speed it wanders round in there, never out
// (whole turns wrapped, so sin keeps its precision however long the clip runs)
vec2 seedAt(vec2 cell, float rough, float t) {
  vec2 h = vec2(lattice(vec3(cell, 1.0)), lattice(vec3(cell, 2.0)));
  return 0.5 + 0.5 * rough * sin(TAU * fract(h + t * (0.5 + h.yx)));
}
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 2.0);
  float rough = P_rough;
  float t = P_speed * uTime;
  vec2 x = gl_FragCoord.xy / cell;
  vec2 n = floor(x);
  // the nearest seed and the next nearest, from this pixel, in cells
  vec2 r1 = vec2(0.0);
  vec2 r2 = vec2(0.0);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + seedAt(n + g, rough, t) - (x - n);
      float d = dot(r, r);
      if (d < d1) { d2 = d1; r2 = r1; d1 = d; r1 = r; }
      else if (d < d2) { d2 = d; r2 = r; }
    }
  }
  // pixels to the border between the two cells; on it their colours meet half and half
  vec2 e = r2 - r1;
  float edge = dot(0.5 * (r1 + r2), e) / max(length(e), 1e-4) * cell;
  vec3 a = texture(uTex, (x + r1) * cell / uRes).rgb;
  vec3 b = texture(uTex, (x + r2) * cell / uRes).rgb;
  vec3 c = mix(a, b, 0.5 - 0.5 * smoothstep(0.0, 1.0, edge));
  outColor = opaque(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, c, amount));
}`,
  },

  lowpoly: {
    group: 'tiles',
    label: 'low poly',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 8, 160, 1, 40], ['rough', 0, 1, 0.01, 1], ['shade', 0, 1, 0.01, 0.5], ['speed', 0, 2, 0.01, 0]],
    hint: 'The picture as flat-coloured triangles.',
    glsl: `const float TAU = 6.28318531;
// a corner of the grid, off its place by under a quarter cell (so no triangle turns over); at speed it wanders
vec2 corner(vec2 g, float rough, float t) {
  vec2 h = vec2(lattice(vec3(g, 4.0)), lattice(vec3(g, 5.0)));
  return g + 0.24 * rough * sin(TAU * fract(h + t * (0.5 + h.yx)));
}
// how far p lies outside the counter-clockwise triangle abc, negative inside, in the units of p
float outside(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 ab = b - a;
  vec2 bc = c - b;
  vec2 ca = a - c;
  float e1 = (ab.x * (p.y - a.y) - ab.y * (p.x - a.x)) / max(length(ab), 1e-4);
  float e2 = (bc.x * (p.y - b.y) - bc.y * (p.x - b.x)) / max(length(bc), 1e-4);
  float e3 = (ca.x * (p.y - c.y) - ca.y * (p.x - c.x)) / max(length(ca), 1e-4);
  return -min(e1, min(e2, e3));
}
// keeps the triangle p is furthest inside in d1, m1 (its middle and its shade) and the next one in d2, m2
void keep(float e, vec3 m, inout float d1, inout vec3 m1, inout float d2, inout vec3 m2) {
  if (e < d1) { d2 = d1; m2 = m1; d1 = e; m1 = m; }
  else if (e < d2) { d2 = e; m2 = m; }
}
// a triangle's colour: the picture at its middle, lit a little more or less than the next; the light lifts black
// a touch so the facets still show
vec3 facet(vec3 m, float cell, float shade) {
  return texture(uTex, m.xy * cell / uRes).rgb * (1.0 + 0.8 * shade * (m.z - 0.5)) + 0.15 * shade * m.z;
}
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 3.0);
  float rough = P_rough;
  float shade = P_shade;
  float t = P_speed * uTime;
  vec2 x = gl_FragCoord.xy / cell;
  vec2 n = floor(x);
  float d1 = 1e4;
  float d2 = 1e4;
  vec3 m1 = vec3(x, 0.5);
  vec3 m2 = vec3(x, 0.5);
  // the triangles of the squares round this one: no corner moves as far as half a cell, so p lies in one of them
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = n + vec2(float(i), float(j));
      vec2 a = corner(g, rough, t);
      vec2 b = corner(g + vec2(1.0, 0.0), rough, t);
      vec2 c = corner(g + vec2(1.0, 1.0), rough, t);
      vec2 d = corner(g + vec2(0.0, 1.0), rough, t);
      // each square cut along one diagonal or the other: triangles a b u and v c d
      bool flip = lattice(vec3(g, 6.0)) > 0.5;
      vec2 u = flip ? c : d;
      vec2 v = flip ? a : b;
      keep(outside(x, a, b, u), vec3((a + b + u) / 3.0, lattice(vec3(g, 7.0))), d1, m1, d2, m2);
      keep(outside(x, v, c, d), vec3((v + c + d) / 3.0, lattice(vec3(g, 8.0))), d1, m1, d2, m2);
    }
  }
  // on the edge between the two triangles their colours meet half and half, blended over a pixel
  vec3 c = mix(facet(m1, cell, shade), facet(m2, cell, shade), 0.5 - 0.5 * smoothstep(0.0, 1.0, 0.5 * (d2 - d1) * cell));
  outColor = opaque(clamp(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, c, amount), 0.0, 1.0));
}`,
  },

  hexes: {
    group: 'tiles',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 4, 96, 1, 20], ['gap', 0, 6, 0.1, 1], ['angle', 0, 60, 1, 0]],
    hint: 'Six-sided pixels.',
    glsl: `${HEX}
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 3.0);   // a hexagon's width, in pixels
  float gap = P_gap * uScale;
  float a = radians(P_angle);
  mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
  // this pixel on the turned grid, from the picture's middle, in hexagon widths
  vec4 h = hexAt(transpose(turn) * (gl_FragCoord.xy - 0.5 * uRes) / cell);
  vec2 o = h.xy;
  // the nearest edge: the hexagon's edges face 0, 60 and 120 degrees (and back), 0.5 out from its middle;
  // the neighbour across it is one width that way
  vec3 along = abs(vec3(o.x, dot(o, vec2(0.5, 0.8660254)), dot(o, vec2(-0.5, 0.8660254))));
  vec2 across = along.x > max(along.y, along.z) ? vec2(1.0, 0.0) : along.y > along.z ? vec2(0.5, 0.8660254) : vec2(-0.5, 0.8660254);
  across *= sign(dot(o, across));
  float edge = (0.5 - max(along.x, max(along.y, along.z))) * cell;   // pixels in from that edge
  vec3 own = texture(uTex, turn * h.zw * cell / uRes + 0.5).rgb;
  vec3 next = texture(uTex, turn * (h.zw + across) * cell / uRes + 0.5).rgb;
  // the two colours meet half and half on the edge; a dark gap between hexagons fades out under a pixel
  vec3 c = mix(own, next, 0.5 - 0.5 * smoothstep(0.0, 1.0, edge));
  c *= 1.0 - (1.0 - smoothstep(-0.5, 0.5, edge - 0.5 * gap)) * min(gap, 1.0);
  outColor = opaque(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, c, amount));
}`,
  },

  glyphs: {
    group: 'tiles',
    // shape 4 (later): mixed
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 6, 64, 1, 14], ['shape', 0, 4, 1, 1], ['colour', 0, 1, 0.01, 1], ['angle', 0, 90, 1, 0]],
    hint: 'Dots, rings, crosses, squares or a mix that grow with light.',
    glsl: `// how far p lies outside a box of half-size b, negative inside
float boxd(vec2 p, vec2 b) {
  vec2 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 3.0);
  float shape = P_shape;
  float colour = P_colour;
  float a = radians(P_angle);
  vec2 x = gl_FragCoord.xy / cell;
  vec2 at = floor(x) + 0.5;
  vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * (x - at);   // from the cell's middle, turned, in cells
  vec3 c = texture(uTex, at * cell / uRes).rgb;
  // the shape reaches r from its middle, growing with the cell's brightness on a curve that gives the darks a
  // small shape still: brightness 0.05 reaches 0.15 of a cell, 0.3 reaches 0.3, white 0.48
  float l = clamp(dot(c, LUMA), 0.0, 1.0);
  float r = 0.48 * pow(max(l, 1e-6), 0.4);
  // rings and crosses at least a pixel and a half thick (a small ring becomes a dot)
  float tr = min(0.5 * r, max(0.25 * r, 0.75 / cell));
  float t = min(r, max(0.3 * r, 0.75 / cell));
  // dot, ring, cross, square (small enough that a turned square stays in its cell)
  vec4 d = vec4(length(p) - r, abs(length(p) - (r - tr)) - tr,
                min(boxd(p, vec2(r, t)), boxd(p, vec2(t, r))), boxd(p, vec2(0.75 * r)));
  float far;   // pixels outside the shape
  if (shape > 3.0) {
    // mixed: each cell's shape, and its quarter turn, picked by a hash of the cell alone (not its tone, so a noisy video
    // does not flip shapes from frame to frame): a dot, a ring, a square, a triangle or a half disc. Between square
    // and mixed, as between any two marks, one turns into the other.
    vec2 id = floor(x);
    float pick = floor(5.0 * lattice(vec3(id, 9.0)));
    float turn = floor(4.0 * lattice(vec3(id, 10.0)));
    vec2 q = turn < 0.5 ? p : turn < 1.5 ? vec2(-p.y, p.x) : turn < 2.5 ? -p : vec2(p.y, -p.x);
    // a triangle with its corners r from its middle; a half disc of radius r, its flat side 0.2 r below the middle
    float tri = max(-q.y, max(dot(q, vec2(0.8660254, 0.5)), dot(q, vec2(-0.8660254, 0.5)))) - 0.5 * r;
    vec2 h = q + vec2(0.0, 0.2 * r);
    float semi = max(length(h) - r, -h.y);
    float mixed = pick < 0.5 ? d.x : pick < 1.5 ? d.y : pick < 2.5 ? d.w : pick < 3.5 ? tri : semi;
    far = mix(d.w, mixed, shape - 3.0) * cell;
  } else {
    // between two marks one shape turns smoothly into the next
    far = dot(d, max(1.0 - abs(vec4(0.0, 1.0, 2.0, 3.0) - shape), 0.0)) * cell;
  }
  // a soft edge a pixel wide; a shape under a pixel fades rather than flickers, and so does one on near-black,
  // so the noise in a black sky does not sparkle
  float ink = clamp(0.5 - far, 0.0, 1.0) * min(1.0, r * cell) * smoothstep(0.004, 0.03, l);
  // the picture's colour at full strength (all but the blackest, which stay dim)
  vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.01);
  vec3 g = ink * mix(vec3(1.0), own, colour);
  outColor = opaque(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, g, amount));
}`,
  },

  stitch: {
    group: 'tiles',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 4, 40, 1, 10], ['cloth', 0, 1, 0.01, 0.25], ['threshold', 0, 1, 0.01, 0.08]],
    hint: 'Cross-stitch embroidery on cloth.',
    glsl: `const float TAU = 6.28318531;
// one stitch, a thread from corner to corner of its cell: how much of it covers this point (x) and how much light
// its round top takes (y). across and along it in cells, px half a pixel in cells, twist how much the strands show
vec2 thread(float across, float along, float px, float twist) {
  float wide = 0.17 * mix(1.0, 0.6, smoothstep(0.45, 0.7, abs(along)));   // thinner where it dives into the cloth
  float cover = 1.0 - smoothstep(wide - px, wide + px, abs(across));
  float bulge = sqrt(max(1.0 - across * across / (wide * wide), 0.0));
  return vec2(cover, bulge * (1.0 + 0.3 * twist * sin(TAU * (2.5 * along + 5.0 * across))));
}
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 3.0);
  float cloth = P_cloth;
  float level = P_threshold;
  vec2 x = gl_FragCoord.xy / cell;
  vec2 at = floor(x) + 0.5;
  vec2 p = x - at;   // from the cell's middle, -0.5..0.5
  vec3 c = texture(uTex, at * cell / uRes).rgb;
  // a cell darker than the threshold is left bare
  float on = smoothstep(level, level + 0.04, dot(c, LUMA));
  // the cloth: a weave of little square bumps, and a hole at each corner the stitches pass through
  vec2 s = fract(x * 2.0);
  float weave = sin(3.14159265 * s.x) * sin(3.14159265 * s.y);
  float hole = 1.0 - smoothstep(0.07, 0.13, length(abs(p) - 0.5));
  float px = 0.5 / cell;
  float twist = smoothstep(8.0, 16.0, cell);
  // the under stitch rises left to right, the over stitch crosses it the other way
  vec2 under = thread(0.70710678 * (p.x - p.y), 0.70710678 * (p.x + p.y), px, twist);
  vec2 over = thread(0.70710678 * (p.x + p.y), 0.70710678 * (p.x - p.y), px, twist);
  float lie = 0.70710678 * min(abs(p.x - p.y), abs(p.x + p.y));   // to the nearer stitch's middle
  vec3 col = cloth * vec3(1.0, 0.95, 0.86) * (0.75 + 0.25 * weave) * (1.0 - 0.5 * on * (1.0 - smoothstep(0.17, 0.27, lie)));
  // round threads, dark at their sides with a little sheen on top that shows even on black thread;
  // the over stitch shades the under one where it crosses
  vec3 lower = (c * (0.4 + 0.8 * under.y) + 0.07 * under.y * under.y) * (0.65 + 0.35 * smoothstep(0.17, 0.25, 0.70710678 * abs(p.x + p.y)));
  vec3 upper = c * (0.4 + 0.8 * over.y) + 0.07 * over.y * over.y;
  col = mix(col, lower, under.x * on);
  col = mix(col, upper, over.x * on);
  col *= 1.0 - 0.6 * hole;
  outColor = opaque(clamp(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, col, amount), 0.0, 1.0));
}`,
  },

  blocks: {
    group: 'tiles',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 16, 256, 1, 96], ['detail', 0, 1, 0.01, 0.5], ['edge', 0, 1, 0.01, 0.4]],
    hint: 'Big squares where it is plain, small where it is busy.',
    glsl: `const int LEVELS = 5;
void main() {
  float amount = P_amount;
  float size = max(P_size * uScale, 8.0);   // the biggest block; the smallest is a sixteenth of it
  float limit = mix(0.6, 0.02, P_detail);
  float edge = P_edge;
  vec2 pix = gl_FragCoord.xy;
  // from the biggest block down, a block splits in four while its colours differ by more than the limit (nine reads
  // spread over it). Every level is read whatever came before, so no read sits behind a branch; done keeps the
  // first block that holds, or the smallest.
  float cell = size;
  float done = 0.0;
  vec3 col = vec3(0.0);
  float side = size;
  vec2 corner = vec2(0.0);
  for (int k = 0; k < LEVELS; k++) {
    vec2 at = floor(pix / cell) * cell;
    vec3 sum = vec3(0.0);
    vec3 hi = vec3(0.0);
    vec3 lo = vec3(1e4);
    for (int j = 0; j < 3; j++) {
      for (int i = 0; i < 3; i++) {
        vec3 s = texture(uTex, (at + (vec2(float(i), float(j)) + 0.5) * cell / 3.0) / uRes).rgb;
        sum += s;
        hi = max(hi, s);
        lo = min(lo, s);
      }
    }
    vec3 spread = hi - lo;
    if (done < 0.5) { col = sum / 9.0; side = cell; corner = at; }
    done = max(done, step(max(spread.r, max(spread.g, spread.b)), limit));
    cell *= 0.5;
  }
  // a line round each block, light on a dark block and dark on a light one
  vec2 q = pix - corner;
  float rim = min(min(q.x, q.y), min(side - q.x, side - q.y));   // pixels to the block's edge
  // each block draws its side of the line, at least a pixel wide: the two sides then always add up to a whole line,
  // wherever an edge falls between pixels (narrower, an edge showed only where it fell near a pixel's middle, so
  // a few edges showed as long lines and the rest not at all)
  float line = edge * (1.0 - smoothstep(0.0, max(uScale, 1.0), rim));
  vec3 c = mix(col, vec3(1.0 - smoothstep(0.3, 0.6, dot(col, LUMA))), line);
  outColor = opaque(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, c, amount));
}`,
  },
} satisfies Record<string, Effect>;
