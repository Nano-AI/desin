import type { Effect } from './pack';

// Turns about the x axis (a > 0 takes +y away from the camera and tips +z down) and the upright y axis (a > 0 takes +z
// to the right), a in radians. The camera looks along +z; a turn's transpose takes a ray into the turned thing's frame.
const TURNS = `const float TAU = 6.28318531;
mat3 turnX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 turnY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
`;

// Real perspective, worked out per pixel: a ray from a camera F picture heights behind the frame (a card 1 high at F
// fills it), met with a plane, a box or a ball exactly, or marched over the picture as a height field. Where a ray meets
// nothing the picture is black.
export const depth = {
  tilt: {
    group: 'depth',
    sliders: [['angle', -80, 80, 1, 30], ['turn', -180, 180, 1, -20], ['speed', 0, 1, 0.01, 0.1], ['size', 0.3, 2, 0.01, 0.8]],
    hint: 'The picture as a card leaning back and turning in space.',
    glsl: TURNS + `const float F = 1.5;
void main() {
  float lean = radians(P_angle);
  float turn = P_turn;
  float speed = P_speed;
  float size = P_size;
  float ar = uRes.x / uRes.y;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  // the card, ar wide and 1 high on z = 0, leant back, then turned about its upright, swaying 30 degrees each way
  mat3 card = turnY(radians(turn + 30.0 * sin(TAU * fract(speed * uTime)))) * turnX(lean);
  vec3 view = normalize(vec3(p, F));
  vec3 ro = transpose(card) * vec3(0.0, 0.0, -F / size);
  vec3 rd = transpose(card) * view;
  float t = -ro.z / (abs(rd.z) < 1e-5 ? 1e-5 : rd.z);
  vec2 uv = (ro.xy + t * rd.xy) / vec2(ar, 1.0) + 0.5;
  // on the card, its edge a pixel wide; nothing behind the camera
  vec2 e = min(uv, 1.0 - uv) / max(fwidth(uv), vec2(1e-6));
  float on = clamp(min(e.x, e.y) + 0.5, 0.0, 1.0) * step(0.0, t);
  // the side toward the camera, lit from the upper left with a soft gloss; the back shows the picture through, dimmer;
  // the far end a little darker
  float facing = ro.z < 0.0 ? -1.0 : 1.0;
  vec3 n = card * vec3(0.0, 0.0, facing);
  vec3 light = normalize(vec3(-0.4, 0.5, -0.75));
  float diff = max(dot(n, light), 0.0);
  float gloss = pow(max(dot(n, normalize(light - view)), 0.0), 24.0);
  float fade = exp(-0.6 * max(t * size / F - 1.0, 0.0)) * (facing < 0.0 ? 1.0 : 0.55);
  // a faint lift and a thin light round the edge, so the card shows on a dark picture
  float rim = 1.0 - smoothstep(0.0, 1.5 * uScale, min(e.x, e.y));
  vec3 c = (texture(uTex, uv).rgb + 0.03) * (0.25 + 0.85 * diff) + 0.25 * gloss + 0.3 * rim;
  outColor = opaque(clamp(c * fade * on, 0.0, 1.0));
}`,
  },

  cube: {
    group: 'depth',
    sliders: [['angle', -90, 90, 1, 25], ['turn', -180, 180, 1, 30], ['speed', -1, 1, 0.01, 0.1], ['size', 0.3, 2, 0.01, 1.1]],
    hint: 'The picture on the faces of a turning cube.',
    glsl: TURNS + `const float F = 1.5;
void main() {
  float look = radians(P_angle);
  float turn = P_turn;
  float speed = P_speed;
  float size = P_size;
  float ar = uRes.x / uRes.y;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  // the cube, side 1, spins about its upright (speed turns a second) and tips its top toward the camera by angle
  mat3 cube = turnX(-look) * turnY(radians(turn + 360.0 * fract(speed * uTime)));
  // far enough off that the sphere round its corners looks size picture heights across
  float dist = 0.866 * sqrt(1.0 + (2.0 * F / size) * (2.0 * F / size));
  vec3 view = normalize(vec3(p, F));
  vec3 ro = transpose(cube) * vec3(0.0, 0.0, -dist);
  vec3 rd = transpose(cube) * view;
  // where the ray enters and leaves the box |x|, |y|, |z| <= 0.5
  vec3 inv = 1.0 / mix(rd, vec3(1e-6), lessThan(abs(rd), vec3(1e-6)));
  vec3 t0 = (-0.5 - ro) * inv, t1 = (0.5 - ro) * inv;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  float tn = max(max(tmin.x, tmin.y), tmin.z);
  float tf = min(min(tmax.x, tmax.y), tmax.z);
  // the face it enters by and the place on it, upright on the four sides; each face shows the middle square of the picture
  vec3 n = -sign(rd) * step(tmin.yzx, tmin) * step(tmin.zxy, tmin);
  vec3 q = ro + tn * rd;
  vec2 f = abs(n.y) > 0.5 ? vec2(q.x, n.y * q.z) : vec2(dot(q, cross(n, vec3(0.0, 1.0, 0.0))), q.y);
  vec3 c = texture(uTex, vec2(f.x / ar, f.y) + 0.5).rgb;
  // the outline a pixel wide: the length of the ray inside the box falls to nothing there
  float chord = tf - tn;
  float on = clamp(chord / max(fwidth(chord), 1e-6) + 0.5, 0.0, 1.0) * step(0.0, tf);
  // a thin light along the edges, about a pixel of a picture 720 high each side of them
  float px = max(tn, 0.1) / (F * 720.0);
  float rim = 1.0 - smoothstep(0.0, 1.5 * px, 0.5 - max(abs(f.x), abs(f.y)));
  vec3 nw = cube * n;
  vec3 light = normalize(vec3(-0.4, 0.5, -0.75));
  float diff = max(dot(nw, light), 0.0);
  float gloss = pow(max(dot(nw, normalize(light - view)), 0.0), 32.0);
  c = (c + 0.03) * (0.25 + 0.85 * diff) + 0.25 * gloss + 0.35 * rim;
  outColor = opaque(clamp(c * on, 0.0, 1.0));
}`,
  },

  ball: {
    group: 'depth',
    sliders: [['angle', -90, 90, 1, 20], ['turn', -180, 180, 1, 0], ['speed', -1, 1, 0.01, 0.05], ['size', 0.2, 1.6, 0.01, 0.85]],
    hint: 'The picture wrapped round a turning, lit ball.',
    glsl: TURNS + `const float F = 1.5;
const float PI = 3.14159265;
void main() {
  float look = radians(P_angle);
  float turn = P_turn;
  float speed = P_speed;
  float size = P_size;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  // a ball of radius 1 at the origin, the camera far enough off that it looks size picture heights across
  float dist = sqrt(1.0 + (2.0 * F / size) * (2.0 * F / size));
  vec3 view = normalize(vec3(p, F));
  vec3 ro = vec3(0.0, 0.0, -dist);
  float b = dot(ro, view);
  float d = sqrt(max(dot(ro, ro) - b * b, 0.0));   // how near the ray passes the centre
  float on = clamp((1.0 - d) / max(fwidth(d), 1e-6) + 0.5, 0.0, 1.0);
  // where it meets the ball; where it misses, the nearest point, which the edge above fades out
  vec3 n = normalize(ro + (-b - sqrt(max(1.0 - d * d, 0.0))) * view);
  // into the ball's frame: spun about its axis (speed turns a second), the axis tipped toward the camera by angle
  vec3 q = transpose(turnX(-look) * turnY(radians(turn + 360.0 * fract(speed * uTime)))) * n;
  // longitude round the axis (0 toward the camera) and latitude up it: the picture covers the front half and its mirror
  // image the back half, so there is no seam
  vec2 g = vec2(-q.z, q.x);
  g.x += step(dot(g, g), 1e-12);   // at the poles atan needs a direction
  vec2 uv = vec2(atan(g.y, g.x), asin(clamp(q.y, -1.0, 1.0))) / PI + 0.5;
  vec3 light = normalize(vec3(-0.4, 0.5, -0.75));
  float diff = max(dot(n, light), 0.0);
  float gloss = pow(max(dot(n, normalize(light - view)), 0.0), 40.0);
  vec3 c = (texture(uTex, uv).rgb + 0.03) * (0.2 + 0.9 * diff) + 0.4 * gloss;
  outColor = opaque(clamp(c * on, 0.0, 1.0));
}`,
  },

  // ponytail: 40 even steps through the band the land fills; a peak narrower than a step can be stepped over on rays
  // that run nearly level (far off, where the fade has them), a smoothed height or more steps if that shows
  relief: {
    group: 'depth',
    sliders: [['height', 0, 1, 0.01, 0.6], ['angle', 15, 90, 1, 40], ['turn', -180, 180, 1, 0], ['speed', 0, 1, 0.01, 0.1]],
    hint: 'A lit landscape, raised where the picture is bright.',
    glsl: TURNS + `const float F = 1.5;
const int STEPS = 40;
// the ground at a point, in picture heights from the middle of the picture: its colour, and its height
vec4 land(vec2 at, float ar, float top) {
  vec3 c = textureLod(uTex, vec2(at.x / ar, at.y) + 0.5, 0.0).rgb;
  return vec4(c, top * clamp(dot(c, LUMA), 0.0, 1.0));
}
void main() {
  float top = 0.3 * P_height;   // white's height, in picture heights
  float look = radians(P_angle);
  float turn = P_turn;
  float speed = P_speed;
  float ar = uRes.x / uRes.y;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  // a camera F from the middle of the picture, angle above the ground (90: straight down, the picture filling the frame),
  // turned by turn and swaying 25 degrees each way
  mat3 cam = turnY(radians(turn + 25.0 * sin(TAU * fract(speed * uTime)))) * turnX(look);
  vec3 ro = cam * vec3(0.0, 0.0, -F);
  vec3 rd = cam * normalize(vec3(p, F));
  // from where the ray comes down through white's height to just under the ground, at most 10 away
  float down = max(-rd.y, 1e-4);
  float t0 = max((ro.y - top) / down, 0.0);
  float dt = max(min((ro.y + 1e-3) / down, 10.0) - t0, 0.0) / float(STEPS);
  // the last step above the land and the first under it, with how far above (fa) and under (fb) each is; every step
  // reads the picture, so no pixel leaves the loop early
  float ta = t0, tb = t0, fa = 1.0, fb = 0.0, hit = 0.0;
  for (int i = 0; i <= STEPS; i++) {
    float t = t0 + dt * float(i);
    vec3 at = ro + t * rd;
    float f = at.y - land(at.xz, ar, top).w;
    if (hit < 0.5) {
      if (f > 0.0) { ta = t; fa = f; } else { tb = t; fb = f; hit = 1.0; }
    }
  }
  // close in on the crossing along straight lines between the two, so the steps leave no bands
  vec4 g = vec4(0.0);
  float tm = tb;
  for (int k = 0; k < 4; k++) {
    tm = ta + (tb - ta) * fa / max(fa - fb, 1e-6);
    vec3 at = ro + tm * rd;
    g = land(at.xz, ar, top);
    float f = at.y - g.w;
    if (f > 0.0) { ta = tm; fa = f; } else { tb = tm; fb = f; }
  }
  // the slope from the heights 3 pixels (of a picture 720 high) on in x and in z
  vec2 at = (ro + tm * rd).xz;
  float e = 3.0 / 720.0;
  vec3 n = normalize(vec3(g.w - land(at + vec2(e, 0.0), ar, top).w, e, g.w - land(at + vec2(0.0, e), ar, top).w));
  vec3 light = normalize(vec3(-0.5, 0.8, -0.35));
  float diff = max(dot(n, light), 0.0);
  float gloss = pow(max(dot(n, normalize(light - rd)), 0.0), 24.0);
  // darker with distance, to black by 10 where the march ends
  float fade = exp(-0.35 * max(tm - F, 0.0)) * (1.0 - smoothstep(6.0, 10.0, tm)) * hit;
  vec3 c = ((g.rgb + 0.03) * (0.25 + 0.85 * diff) + 0.3 * gloss) * fade;
  outColor = opaque(clamp(c, 0.0, 1.0));
}`,
  },

  // ponytail: the walk visits 48 cells; rays that run nearly level cross more than that and fade to black before the
  // walk ends, so a low angle with small columns shows only the near towers
  towers: {
    group: 'depth',
    sliders: [['size', 6, 64, 1, 14], ['height', 0, 1, 0.01, 0.5], ['angle', 15, 90, 1, 45], ['turn', -180, 180, 1, 20],
      ['speed', 0, 1, 0.01, 0.1]],
    hint: 'Columns as tall as the picture is bright, seen from above.',
    glsl: TURNS + `const float F = 1.5;
const int CELLS = 48;
void main() {
  float cs = P_size / 720.0;    // a column's cell, in picture heights
  float top = 0.3 * P_height;   // white's height
  float look = radians(P_angle);
  float turn = P_turn;
  float speed = P_speed;
  float ar = uRes.x / uRes.y;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  // the camera as relief's: angle above the ground, turned by turn and swaying 25 degrees each way
  mat3 cam = turnY(radians(turn + 25.0 * sin(TAU * fract(speed * uTime)))) * turnX(look);
  vec3 ro = cam * vec3(0.0, 0.0, -F);
  vec3 rd = cam * normalize(vec3(p, F));
  vec3 safe = mix(rd, vec3(1e-6), lessThan(abs(rd), vec3(1e-6)));
  vec3 inv = 1.0 / safe;
  float down = max(-rd.y, 1e-6);
  // walk the grid a cell at a time from where the ray comes down through white's height
  float start = max((ro.y - top) / down, 0.0);
  vec2 cell = floor((ro.xz + start * rd.xz) / cs);
  vec2 ahead = step(0.0, safe.xz);                         // 1 where the ray runs toward +x, +z
  vec2 next = ((cell + ahead) * cs - ro.xz) * inv.xz;      // when it next crosses a cell's edge, along x and along z
  vec2 span = cs * abs(inv.xz);
  float gap = 0.1 * cs;
  float t = 0.0, hit = 0.0;
  vec3 c = vec3(0.0), n = vec3(0.0, 1.0, 0.0), lo = vec3(-1e3), hi = vec3(1e3);
  for (int i = 0; i < CELLS; i++) {
    // this cell's column: as tall as the middle of the cell is bright, a little narrower than the cell
    vec3 pic = textureLod(uTex, (cell + 0.5) * cs / vec2(ar, 1.0) + 0.5, 0.0).rgb;
    vec3 bmin = vec3(cell.x * cs + gap, 0.0, cell.y * cs + gap);
    vec3 bmax = vec3((cell.x + 1.0) * cs - gap, max(top * clamp(dot(pic, LUMA), 0.0, 1.0), 1e-4), (cell.y + 1.0) * cs - gap);
    vec3 ta = (bmin - ro) * inv, tb = (bmax - ro) * inv;
    vec3 tmin = min(ta, tb), tmax = max(ta, tb);
    float tn = max(max(tmin.x, tmin.y), tmin.z);
    float tf = min(min(tmax.x, tmax.y), tmax.z);
    float tg = ro.y / down;   // the ground, between the columns
    // the first thing met is kept; the walk goes on reading, so no pixel leaves the loop early
    if (hit < 0.5 && tn <= tf && tf > 0.0) {
      t = tn; hit = 1.0; c = pic; lo = bmin; hi = bmax;
      n = -sign(safe) * step(tmin.yzx, tmin) * step(tmin.zxy, tmin);
    } else if (hit < 0.5 && tg <= min(next.x, next.y)) {
      t = tg; hit = 1.0;
    }
    vec2 m = step(next, next.yx);   // the edge it crosses first (both, at a corner)
    cell += m * (ahead * 2.0 - 1.0);
    next += m * span;
  }
  // dark seams along the columns' edges, about a pixel of a picture 720 high
  vec3 q = ro + t * rd;
  vec3 d3 = min(q - lo, hi - q) + abs(n) * 1e3;
  float seam = smoothstep(0.0, 1.5 * max(t, 0.1) / (F * 720.0), min(min(d3.x, d3.y), d3.z));
  // cells walked, as a smooth count: the far end of the walk fades out before the walk runs out
  float walked = (t - start) * (abs(rd.x) + abs(rd.z)) / cs;
  vec3 light = normalize(vec3(-0.5, 0.8, -0.35));
  float diff = max(dot(n, light), 0.0);
  float fade = exp(-0.35 * max(t - F, 0.0)) * (1.0 - smoothstep(28.0, 44.0, walked)) * hit * step(rd.y, -1e-4);
  outColor = opaque(clamp((c + 0.03) * (0.25 + 0.85 * diff) * mix(0.3, 1.0, seam) * fade, 0.0, 1.0));
}`,
  },

  corridor: {
    group: 'depth',
    sliders: [['speed', 0, 4, 0.01, 0.6], ['turn', -60, 60, 1, 0], ['angle', -60, 60, 1, 0], ['roll', -180, 180, 1, 0]],
    hint: 'Fly down an endless corridor walled with the picture.',
    glsl: TURNS + `const float F = 1.0;
void main() {
  float speed = P_speed;
  float turn = radians(P_turn);
  float look = radians(P_angle);
  float roll = radians(P_roll);
  float ar = uRes.x / uRes.y;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  // rolled about the view, looked up by angle, turned right by turn
  float cr = cos(roll), sr = sin(roll);
  vec3 rd = turnY(turn) * turnX(-look) * normalize(vec3(mat2(cr, sr, -sr, cr) * p, F));
  // the corridor is as wide and high as the frame: side walls at |x| = ar / 2, floor and ceiling at |y| = 1 / 2
  vec2 room = vec2(0.5 * ar, 0.5);
  vec2 a = abs(rd.xy);
  vec2 tw = room / max(a, vec2(1e-5));
  float t = min(tw.x, tw.y);
  float side = step(tw.x, tw.y);   // 1 on a side wall
  vec3 q = t * rd;
  // along the corridor the picture repeats, mirrored, coming toward the camera at speed picture heights a second
  float z = q.z + speed * uTime;
  vec2 uv = mix(vec2(q.x / ar + 0.5, mod(z, 2.0)), vec2(mod(z / ar, 2.0), q.y + 0.5), side);
  // lit from the camera, so walls met square on are brightest; a thin light along the corners, a pixel or so of a
  // picture 720 high; dark far off, black by 10
  float facing = mix(a.y, a.x, side);
  float edge = 1.0 - smoothstep(0.0, 1.5 * t / (F * 720.0), mix(room.x - abs(q.x), room.y - abs(q.y), side));
  float fade = exp(-0.18 * max(t - 0.8, 0.0)) * (1.0 - smoothstep(5.0, 10.0, t));
  outColor = opaque(clamp(((texture(uTex, uv).rgb + 0.03) * (0.3 + 0.8 * facing) + 0.35 * edge) * fade, 0.0, 1.0));
}`,
  },

  layers: {
    group: 'depth',
    sliders: [['amount', 0, 1, 0.01, 0.6], ['levels', 2, 6, 1, 4], ['angle', 0, 360, 1, 30], ['speed', 0, 2, 0.01, 0.2]],
    hint: 'Slices by brightness slide apart as the view sways.',
    glsl: `const float TAU = 6.28318531;
const float SOFT = 0.04;
void main() {
  float amount = P_amount;
  float n = floor(P_levels + 0.5);   // slices, the back one among them
  float a = radians(P_angle) + TAU * fract(P_speed * uTime);
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 aspect = vec2(uRes.y / uRes.x, 1.0);
  // the view's offset along angle, going round once every 1 / speed seconds: the front slice moves one way and the back
  // one the other, a tenth of the picture's height apart at amount 1
  vec2 view = vec2(cos(a), sin(a)) * 0.1 * amount * aspect;
  // each slice casts a shadow down and to the right on those behind it
  vec2 drop = vec2(0.6, -0.8) * 0.025 * amount * aspect;
  float dark = 0.6 * min(2.0 * amount, 1.0);
  vec3 acc = vec3(0.0);
  float clear = 1.0;   // how much of what lies behind still shows
  float shade = 1.0;   // the light the shadows of the slices in front leave
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    float live = step(fk + 0.5, n);                  // slices past the count hold nothing
    float z = 1.0 - fk / max(n - 1.0, 1.0);          // 1 at the front, 0 at the back
    // a slice holds brightness from lo up, less what the slices in front hold (from hi up); the back one takes the rest
    float lo = fk + 1.5 > n ? -1.0 : 1.0 - (fk + 1.0) / n;
    float hi = fk < 0.5 ? 2.0 : 1.0 - fk / n;
    vec2 at = uv + (z - 0.5) * view;
    vec3 c = texture(uTex, at).rgb;
    float l = dot(c, LUMA);
    float above = smoothstep(hi - SOFT, hi + SOFT, l);
    // its cover among what the slices in front leave, so that unmoved the slices add up to the picture
    float here = live * clamp((smoothstep(lo - SOFT, lo + SOFT, l) - above) / max(1.0 - above, 1e-4), 0.0, 1.0);
    acc += clear * here * shade * (1.0 - 0.45 * amount * (1.0 - z)) * c;
    clear *= 1.0 - here;
    float ls = dot(texture(uTex, at - drop).rgb, LUMA);
    shade *= 1.0 - dark * live * clamp(smoothstep(lo - SOFT, lo + SOFT, ls) - smoothstep(hi - SOFT, hi + SOFT, ls), 0.0, 1.0);
  }
  outColor = opaque(acc);
}`,
  },

  anaglyph: {
    group: 'depth',
    sliders: [['amount', 0, 1, 0.01, 0.45], ['focus', 0, 1, 0.01, 0.1], ['colour', 0, 1, 0.01, 1]],
    hint: 'A red and cyan split for 3D glasses.',
    glsl: `void main() {
  float amount = P_amount;
  float focus = P_focus;
  float colour = P_colour;
  vec2 uv = gl_FragCoord.xy / uRes;
  // depth from brightness, softened over 2 pixels (of a picture 720 high) so the split does not crawl with grain and a
  // small light keeps its brightness
  vec2 r = 2.0 * uScale / uRes;
  float l = dot(texture(uTex, uv).rgb + texture(uTex, uv + vec2(r.x, 0.0)).rgb + texture(uTex, uv - vec2(r.x, 0.0)).rgb
    + texture(uTex, uv + vec2(0.0, r.y)).rgb + texture(uTex, uv - vec2(0.0, r.y)).rgb, LUMA) / 5.0;
  // the eyes' split, up to 40 pixels: the focus brightness stays on the screen, brighter comes out, darker goes in.
  // At the defaults, 11 pixels where the softened brightness is 0.7 and 14 at 0.9
  float d = amount * 40.0 * uScale * (l - focus) / uRes.x;
  vec3 left = texture(uTex, uv - vec2(0.5 * d, 0.0)).rgb;
  vec3 right = texture(uTex, uv + vec2(0.5 * d, 0.0)).rgb;
  // red for the left eye, green and blue for the right; colour 0 gives each eye its brightness alone
  left = mix(vec3(dot(left, LUMA)), left, colour);
  right = mix(vec3(dot(right, LUMA)), right, colour);
  outColor = opaque(vec3(left.r, right.g, right.b));
}`,
  },

  extrude: {
    group: 'depth',
    sliders: [['amount', 0, 1, 0.01, 0.6], ['threshold', 0, 1, 0.01, 0.3], ['angle', 0, 360, 1, 315], ['speed', -1, 1, 0.01, 0]],
    hint: 'Bright shapes pulled out toward you, like 3D letters.',
    glsl: `const float TAU = 6.28318531;
const int COPIES = 56;
void main() {
  float amount = P_amount;
  float reach = amount * 80.0 * uScale;   // how far back the copies reach, up to 80 pixels (48 at the default)
  float level = P_threshold;
  float a = radians(P_angle) + TAU * fract(P_speed * uTime);
  vec2 uv = gl_FragCoord.xy / uRes;
  float gap = reach / float(COPIES);      // pixels from one copy to the next
  vec2 stride = vec2(cos(a), sin(a)) * gap / uRes;
  // the front: the shapes brighter than threshold, as they are
  vec3 c = texture(uTex, uv).rgb;
  float front = smoothstep(level - 0.05, level + 0.05, dot(c, LUMA));
  vec3 acc = c * front;
  float clear = 1.0 - front;
  float on = step(1e-3, reach);   // no copies with no depth, so amount 0 leaves the picture as it was
  float edge = 2.0 * uScale;      // the dark lines where a side meets the front and where it ends
  // copies of the shapes stacked back along angle, nearest first: a solid side at half their brightness, a little darker
  // further back, outlined dark at both ends so it reads as a wall, not a smear
  for (int k = 1; k <= COPIES; k++) {
    float back = float(k) * gap;
    vec3 s = texture(uTex, uv - stride * float(k)).rgb;
    float m = on * smoothstep(level - 0.05, level + 0.05, dot(s, LUMA));
    float outline = max(1.0 - smoothstep(0.5 * edge, edge, back), smoothstep(reach - edge, reach - 0.5 * edge, back));
    acc += clear * m * s * (0.5 - 0.2 * back / max(reach, 1e-3)) * (1.0 - 0.8 * outline);
    clear *= 1.0 - m;
  }
  // the rest of the picture a little darker, so the shapes stand out from it
  outColor = opaque(acc + clear * c * (1.0 - 0.35 * amount));
}`,
  },

  fold: {
    group: 'depth',
    sliders: [['amount', 0, 1, 0.01, 0.6], ['size', 3, 24, 1, 6], ['angle', -50, 50, 1, 15], ['turn', -60, 60, 1, -25],
      ['speed', -2, 2, 0.01, 0.2]],
    hint: 'The picture pleated like a folded map, in perspective.',
    glsl: TURNS + `const float F = 1.5;
const int STEPS = 32;
// how far back the sheet lies at x across it: a zigzag from -deep (toward the camera) to deep, a ridge every w
float pleat(float x, float w, float deep) { return deep * (4.0 * abs(fract(x / w) - 0.5) - 1.0); }
void main() {
  float amount = P_amount;
  float ar = uRes.x / uRes.y;
  float w = ar / P_size;   // size ridges across the picture
  float lean = radians(P_angle);
  float turn = radians(P_turn);
  float shift = w * fract(P_speed * uTime);   // the folds slide across, speed ridges a second
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float deep = 0.5 * amount * w;   // the faces slope by 2 * amount (63 degrees at 1)
  // the sheet fills the frame when it is unfolded and faces the camera; leant back by angle, turned by turn
  mat3 sheet = turnY(turn) * turnX(lean);
  vec3 view = normalize(vec3(p, F));
  vec3 ro = transpose(sheet) * vec3(0.0, 0.0, -F);
  vec3 rd = transpose(sheet) * view;
  // across the slab |z| <= deep that holds the folds: f < 0 in front of the sheet and > 0 behind it, so step until it
  // turns, then close in on the crossing along straight lines
  float sz = abs(rd.z) < 1e-5 ? 1e-5 : rd.z;
  float za = (-deep - ro.z) / sz, zb = (deep - ro.z) / sz;
  float tin = max(min(za, zb), 0.0);
  float dt = max(max(za, zb) - tin, 0.0) / float(STEPS);
  float ta = tin, tb = tin + dt * float(STEPS);
  float fa = ro.z + tin * rd.z - pleat(ro.x + tin * rd.x - shift, w, deep), fb = 1.0;
  for (int i = 1; i <= STEPS; i++) {
    float t = tin + dt * float(i);
    vec3 at = ro + t * rd;
    float f = at.z - pleat(at.x - shift, w, deep);
    if (f >= 0.0) { tb = t; fb = f; break; }
    ta = t; fa = f;
  }
  for (int k = 0; k < 4; k++) {
    float tm = ta + (tb - ta) * fa / min(fa - fb, -1e-6);
    vec3 at = ro + tm * rd;
    float f = at.z - pleat(at.x - shift, w, deep);
    if (f < 0.0) { ta = tm; fa = f; } else { tb = tm; fb = f; }
  }
  vec3 q = ro + (ta + (tb - ta) * fa / min(fa - fb, -1e-6)) * rd;
  // the picture as it lay unfolded; its edge a pixel wide; nothing for a ray running away from the sheet
  vec2 uv = q.xy / vec2(ar, 1.0) + 0.5;
  vec2 e = min(uv, 1.0 - uv) / max(fwidth(uv), vec2(1e-6));
  float on = clamp(min(e.x, e.y) + 0.5, 0.0, 1.0) * step(0.0, rd.z);
  // which way this face slopes, -1 or 1, blended over a pixel at the creases
  float u = fract((q.x - shift) / w) - 0.5;
  vec3 n = sheet * normalize(vec3(2.0 * amount * clamp(u / max(fwidth(u), 1e-6), -1.0, 1.0), 0.0, -1.0));
  // lit from the left: one face of each pleat brighter, the other darker, than the unfolded sheet would be; a faint lift
  // as it folds, so the pleats show on a dark picture
  vec3 light = normalize(vec3(-0.75, 0.2, -0.65));
  float shade = (0.3 + 0.9 * max(dot(n, light), 0.0)) / (0.3 + 0.9 * max(dot(sheet * vec3(0.0, 0.0, -1.0), light), 0.0));
  outColor = opaque(clamp((texture(uTex, uv).rgb + 0.06 * amount) * shade * on, 0.0, 1.0));
}`,
  },
} satisfies Record<string, Effect>;
