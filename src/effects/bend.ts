import type { Effect } from './pack';

// Each body works from this pixel back to where it reads the picture. Positions are measured from a point in picture
// heights (aspect corrected, so a circle stays round), and turned back into 0..1 coordinates to read.
export const bend = {
  // turned about the point by the angle at the middle, easing to none size away (no step at the rim)
  twirl: { group: 'warp', hint: 'Twists the picture round a point, most in the middle.',
    sliders: [['angle', -720, 720, 1, 240], ['size', 0.05, 1.5, 0.01, 0.5], ['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.5]],
    glsl: `void main() {
  float a = radians(P_angle);
  float size = P_size;
  vec2 at = vec2(P_x, P_y);
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec2 p = (gl_FragCoord.xy / uRes - at) * aspect;
  float k = max(1.0 - length(p) / size, 0.0);
  float turn = a * k * k;
  p = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p;
  outColor = opaque(texture(uTex, at + p / aspect).rgb);
}` },

  // read nearer the point to swell (ten times larger at the middle at 1), further out to pinch; none at size away, where
  // the change eases out flat, so no ring shows. The read only moves outward as the pixel does, so nothing folds over.
  bulge: { group: 'warp', hint: 'Swells the picture out from a point, or pinches it in.',
    sliders: [['amount', -1, 1, 0.01, 0.5], ['size', 0.05, 1.5, 0.01, 0.5], ['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.5]],
    glsl: `void main() {
  float amount = P_amount;
  float size = P_size;
  vec2 at = vec2(P_x, P_y);
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec2 p = (gl_FragCoord.xy / uRes - at) * aspect;
  float t = min(length(p) / size, 1.0);
  float e = 1.0 - t * t;
  p *= 1.0 - 0.9 * amount * e * e;
  outColor = opaque(texture(uTex, at + p / aspect).rgb);
}` },

  // Wrapped: the picture's bottom at the centre, its top on a circle size high, its width once round the top half and
  // back, mirrored, round the bottom. Unwrapped: across the picture is once round the circle (the top at the middle),
  // up it is out from the centre to size. Every read is folded into 0..1 with period 2, so the ends meet without a seam
  // and amount (and a wired unwrap) can blend the coordinates smoothly.
  polar: { group: 'warp', hint: 'Wraps the picture round a circle, or unwraps it.',
    sliders: [['amount', 0, 1, 0.01, 1], ['unwrap', 0, 1, 1, 0], ['size', 0.1, 2, 0.01, 0.5], ['angle', 0, 360, 1, 0],
      ['speed', -1, 1, 0.01, 0]],
    glsl: `const float PI = 3.14159265;
const float TAU = 6.28318531;
vec2 fold(vec2 v) { return 1.0 - abs(1.0 - mod(v, 2.0)); }
void main() {
  float amount = P_amount;
  float unwrap = P_unwrap;
  float size = P_size;
  // speed in turns a second; the wrapped phase keeps its precision however long the clip runs
  float turn = radians(P_angle) + TAU * fract(P_speed * uTime);
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec2 p = (uv - 0.5) * aspect;
  float r = length(p);
  float th = atan(p.y, r > 1e-6 ? p.x : 1.0);
  vec2 wrapped = fold(vec2((turn - th) / PI + 1.0, r / size));
  float ang = turn + PI * (1.5 - 2.0 * uv.x);
  vec2 unwrapped = fold(vec2(cos(ang), sin(ang)) * uv.y * size / aspect + 0.5);
  vec2 src = mix(wrapped, unwrapped, unwrap);
  outColor = opaque(texture(uTex, mix(uv, src, amount)).rgb);
}` },

  // Copy n of the picture is k^n its size and turned n times the angle about the point, the inner ones drawn over the
  // outer; travel moves every copy on by fract(speed t) of a step, and a whole step lands each on the next, so it loops
  // without a jump. From the largest copy that can reach this pixel, search inward-out for the first one it falls in,
  // and the one beneath it to blend with across that copy's edge (one pixel wide).
  // ponytail: 16 copies searched per pixel; with the point on the picture's very edge and a turn, a thin wedge by the
  // point (under 0.2% of the picture) can run out and show the plain picture there; a wider search if it shows
  tunnel: { group: 'warp', hint: 'The picture repeats inward toward a point, and travels.',
    sliders: [['size', 0.2, 0.85, 0.01, 0.6], ['angle', -180, 180, 1, 10], ['speed', -2, 2, 0.01, 0.4], ['x', 0, 1, 0.01, 0.5],
      ['y', 0, 1, 0.01, 0.5]],
    glsl: `void main() {
  float lk = log(P_size);
  float a = radians(P_angle);
  float f = fract(P_speed * uTime);
  vec2 at = vec2(P_x, P_y);
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (uv - at) * aspect;
  // no copy reaches p while its farthest corner from the point is nearer than p
  vec2 corner = max(at, 1.0 - at) * aspect;
  float first = floor(f + log(max(length(p), 1e-6) / length(corner)) / lk);
  vec2 upper = uv;
  vec2 lower = uv;
  float cover = 0.0;
  bool found = false;
  for (int i = 0; i < 16; i++) {
    float n = first - float(i) - f;
    float s = exp(n * lk);
    float ang = n * a;
    vec2 src = at + mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p / s / aspect;
    vec2 inset = min(src, 1.0 - src) * aspect;
    float w = smoothstep(-0.5, 0.5, min(inset.x, inset.y) * s * uRes.y / uScale);
    if (w > 0.0) {
      if (found) { lower = src; break; }
      upper = src;
      cover = w;
      found = true;
      if (w >= 1.0) { lower = src; break; }
    }
  }
  outColor = opaque(mix(texture(uTex, lower).rgb, texture(uTex, upper).rgb, cover));
}` },

  // Bands size pixels deep (on a picture 720 high) across the angle, each slid along it by up to amount half a picture
  // height, swinging at a pace of its own at speed; still at speed 0. The neighbouring band shows through within half a
  // pixel of the line between them, so the cuts are smooth.
  slices: { group: 'warp', hint: 'Bands across the picture slide sideways.',
    sliders: [['amount', 0, 1, 0.01, 0.35], ['size', 2, 240, 1, 36], ['angle', 0, 180, 1, 0], ['speed', 0, 4, 0.01, 0.5]],
    glsl: `const float TAU = 6.28318531;
// how far band b slides, in picture heights
float slide(float b, float amount, float speed) {
  return amount * 0.5 * sin(TAU * fract(hash(b) + speed * uTime * mix(0.5, 1.5, hash(b + 0.5))));
}
void main() {
  float amount = P_amount;
  float size = P_size;
  float a = radians(P_angle);
  float speed = P_speed;
  vec2 d = vec2(cos(a), sin(a));
  vec2 uv = gl_FragCoord.xy / uRes;
  float across = dot(gl_FragCoord.xy / uScale, vec2(-d.y, d.x)) / size;
  float b = floor(across);
  float fr = across - b;
  float next = b + (fr < 0.5 ? -1.0 : 1.0);
  float w = clamp(0.5 - min(fr, 1.0 - fr) * size, 0.0, 1.0);
  vec2 toUv = d * vec2(uRes.y / uRes.x, 1.0);
  vec3 c = mix(texture(uTex, uv + slide(b, amount, speed) * toUv).rgb, texture(uTex, uv + slide(next, amount, speed) * toUv).rgb, w);
  outColor = opaque(c);
}` },

  // Past the line through the point, across the angle, each read is drawn back toward the line: by amount of the way, so
  // 1 gives streaks of the line's own colours and less a stretched picture. The read meets the picture at the line.
  stretch: { group: 'warp', hint: 'Past a line the picture is pulled into long streaks.',
    sliders: [['amount', 0, 1, 0.01, 1], ['angle', 0, 360, 1, 90], ['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.5]],
    glsl: `void main() {
  float amount = P_amount;
  float a = radians(P_angle);
  vec2 at = vec2(P_x, P_y);
  vec2 d = vec2(cos(a), sin(a));
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  vec2 p = (gl_FragCoord.xy / uRes - at) * aspect;
  p -= d * max(dot(p, d), 0.0) * amount;
  outColor = opaque(texture(uTex, at + p / aspect).rgb);
}` },
} satisfies Record<string, Effect>;
