import type { Effect } from './pack';

// Light, grain and colour grades (Task 6 of docs/superpowers/plans/2026-12-03-desin-effects-library.md).
// Pixel sizes are measured on a picture 720 high and multiplied by uScale.
export const light = {
  // brightness bends the curve before the two colours are laid on, so a dark picture can still reach the light colour
  duotone: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 1], ['hue', 0, 360, 1, 230], ['hue2', 0, 360, 1, 330], ['brightness', -1, 1, 0.01, 0.3]],
    hint: 'Two colours: one for the darks, one for the lights.',
    glsl: `void main() {
  float amount = P_amount;
  float dark = P_hue;
  float lit = P_hue2;
  // a power of a quarter to four: above 0 lifts the darks, below 0 sinks them; black and white stay put
  float lift = exp2(-2.0 * P_brightness);
  vec3 c = texture(uTex, gl_FragCoord.xy / uRes).rgb;
  float l = pow(clamp(dot(c, LUMA), 1e-4, 1.0), lift);
  vec3 tone = mix(hsv(dark, 0.9, 0.2), hsv(lit, 0.6, 1.0), l);
  outColor = opaque(clamp(mix(c, tone, amount), 0.0, 1.0));
}`,
  },

  // a softened brightness, curved as duotone's, run up an iron ramp: black, blue, purple, red, orange, yellow, white
  thermal: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 1], ['brightness', -1, 1, 0.01, 0.3], ['soft', 0, 1, 0.01, 0.25]],
    hint: 'Heat-camera colours: cold darks, hot lights.',
    glsl: `const int TAPS = 16;
vec3 heat(float t) {
  t = clamp(t, 0.0, 1.0) * 6.0;
  vec3 c = mix(vec3(0.0), vec3(0.05, 0.0, 0.35), clamp(t, 0.0, 1.0));
  c = mix(c, vec3(0.45, 0.0, 0.6), clamp(t - 1.0, 0.0, 1.0));
  c = mix(c, vec3(0.9, 0.05, 0.25), clamp(t - 2.0, 0.0, 1.0));
  c = mix(c, vec3(1.0, 0.45, 0.0), clamp(t - 3.0, 0.0, 1.0));
  c = mix(c, vec3(1.0, 0.85, 0.1), clamp(t - 4.0, 0.0, 1.0));
  return mix(c, vec3(1.0), clamp(t - 5.0, 0.0, 1.0));
}
void main() {
  float amount = P_amount;
  float lift = exp2(-2.0 * P_brightness);
  float radius = P_soft * 16.0 * uScale;
  vec2 uv = gl_FragCoord.xy / uRes;
  // heat bleeds: the brightness is taken over a disc, 16 taps on a golden-angle spiral
  float l = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * radius;
    float a = float(i) * 2.39996323;
    l += dot(texture(uTex, uv + r * vec2(cos(a), sin(a)) / uRes).rgb, LUMA);
  }
  l = pow(clamp(l / float(TAPS), 1e-4, 1.0), lift);
  outColor = opaque(mix(texture(uTex, uv).rgb, heat(l), amount));
}`,
  },

  // The bright parts summed along a line both ways, fading with distance, added over the picture. Taps sit closer
  // together near the light, where the streak is brightest; far out a very small light can show as a dotted line.
  // Measured as light per pixel of length, so a longer streak is no dimmer; 1 - exp keeps big bright areas from blowing out.
  streaks: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 0.8], ['size', 20, 800, 1, 300], ['threshold', 0, 1, 0.01, 0.5], ['angle', 0, 180, 1, 0],
      ['hue', 0, 360, 1, 200], ['colour', 0, 1, 0.01, 0.7]],
    hint: 'Long flares stretch sideways from bright lights.',
    glsl: `const int N = 28;
vec3 bright(vec2 uv, float threshold) {
  vec3 c = texture(uTex, uv).rgb;
  return c * smoothstep(threshold, 1.0, dot(c, LUMA));
}
void main() {
  float amount = P_amount;
  float len = P_size;
  float threshold = min(P_threshold, 0.99);   // smoothstep needs its edges apart
  float a = radians(P_angle);
  vec3 tint = hsv(P_hue, 0.8, 1.0);
  float colour = P_colour;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 along = vec2(cos(a), sin(a)) * uScale / uRes;   // one pixel of a picture 720 high, along the streak
  vec3 sum = vec3(0.0);
  for (int i = 0; i < N; i++) {
    float t0 = float(i) / float(N);
    float t1 = float(i + 1) / float(N);
    float t = 0.5 * (t0 + t1);
    float d = len * t * t;
    // the falloff, times the stretch of streak this tap stands for
    float w = exp(-4.0 * t * t) * len * (t1 * t1 - t0 * t0);
    sum += w * (bright(uv + d * along, threshold) + bright(uv - d * along, threshold));
  }
  vec3 s = 1.0 - exp(-amount * sum / 12.0);
  // tinted at the same brightness, so a dark hue still shows
  s = mix(s, dot(s, LUMA) * tint / max(dot(tint, LUMA), 0.25), colour);
  outColor = opaque(clamp(texture(uTex, uv).rgb + s, 0.0, 1.0));
}`,
  },

  // From each pixel toward the point, the bright parts passed on the way are summed, nearer ones counting more, so
  // light streams outward from the point through them. A fixed dither per pixel turns rings in long rays into fine grain.
  rays: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 0.7], ['size', 0, 1, 0.01, 0.5], ['threshold', 0, 1, 0.01, 0.5], ['x', 0, 1, 0.01, 0.5],
      ['y', 0, 1, 0.01, 0.55]],
    hint: 'Beams of light pour from a point through bright parts.',
    glsl: `const int N = 40;
vec3 bright(vec2 uv, float threshold) {
  vec3 c = texture(uTex, uv).rgb;
  return c * smoothstep(threshold, 1.0, dot(c, LUMA));
}
void main() {
  float amount = P_amount;
  float reach = P_size;
  float threshold = min(P_threshold, 0.99);
  vec2 at = vec2(P_x, P_y);
  vec2 uv = gl_FragCoord.xy / uRes;
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 toward = (at - uv) * reach;
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < N; i++) {
    float t = (float(i) + jitter) / float(N);
    float w = exp(-2.0 * t);
    sum += w * bright(uv + toward * t, threshold);
    total += w;
  }
  vec3 r = 1.0 - exp(-amount * 4.0 * sum / total);
  outColor = opaque(clamp(texture(uTex, uv).rgb + r, 0.0, 1.0));
}`,
  },

  // Outlines are where brightness changes across a cross of four taps. A thin white-hot line at the pixel and a
  // coloured glow (the outlines over a disc around it), over the picture darkened by dark. Detail sets how faint an
  // outline still lights: low keeps only strong edges, high lights the faint ones too.
  neon: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 2, 40, 1, 12], ['detail', 0, 1, 0.01, 0.5], ['hue', 0, 360, 1, 300],
      ['colour', 0, 1, 0.01, 0.3], ['dark', 0, 1, 0.01, 0.85]],
    hint: 'Glowing coloured outlines on a darkened picture.',
    glsl: `const int TAPS = 12;
// 0 on a flat patch, toward 1 on an outline; k is the change in brightness that lights it half
float outline(vec2 uv, vec2 d, float k) {
  float h = dot(texture(uTex, uv + vec2(d.x, 0.0)).rgb - texture(uTex, uv - vec2(d.x, 0.0)).rgb, LUMA);
  float v = dot(texture(uTex, uv + vec2(0.0, d.y)).rgb - texture(uTex, uv - vec2(0.0, d.y)).rgb, LUMA);
  float g = h * h + v * v;
  return g / (g + k * k);
}
void main() {
  float amount = P_amount;
  float radius = P_size * uScale;
  float k = mix(0.3, 0.02, P_detail);
  float hue = P_hue;
  float spread = P_colour;
  float dark = P_dark;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 d = uScale / uRes;   // one pixel of a picture 720 high
  float line = outline(uv, d, k);
  float glow = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * radius;
    float a = float(i) * 2.39996323;
    glow += outline(uv + r * vec2(cos(a), sin(a)) / uRes, d * 2.5, k);
  }
  glow /= float(TAPS);
  // colour spreads the hue across the picture, corner to corner
  vec3 tube = hsv(hue + spread * 240.0 * (uv.x - uv.y), 1.0, 1.0);
  vec3 c = texture(uTex, uv).rgb;
  vec3 lit = c * (1.0 - dark) + tube * glow * 2.5 + mix(tube, vec3(1.0), 0.5) * line;
  outColor = opaque(clamp(mix(c, lit, amount), 0.0, 1.0));
}`,
  },

  // an oval the frame's shape, 0 in the middle to 1 in the corners; past size it fades over soft to a tone of its
  // own (black by default; brightness up for white, colour up for the hue)
  vignette: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 0.7], ['size', 0, 1, 0.01, 0.4], ['soft', 0, 1, 0.01, 0.6], ['brightness', 0, 1, 0.01, 0],
      ['hue', 0, 360, 1, 280], ['colour', 0, 1, 0.01, 0]],
    hint: 'Darker, or lighter, toward the corners.',
    glsl: `void main() {
  float amount = P_amount;
  float size = P_size;
  float soft = P_soft;
  vec3 tone = hsv(P_hue, P_colour, P_brightness);
  vec2 uv = gl_FragCoord.xy / uRes;
  float d = length(uv - 0.5) * 1.41421356;
  float edge = mix(1.05, 0.05, size);
  // never sharper than about a pixel
  float w = max(soft, 3.0 / uRes.y);
  float m = smoothstep(edge - 0.5 * w, edge + 0.5 * w, d) * amount;
  outColor = opaque(mix(texture(uTex, uv).rgb, tone, m));
}`,
  },

  // Value noise one grain across, a fresh field speed * 30 times a second (still at 0), strongest in the mid-tones
  // as on film and faint in the blacks. The frame count wraps at 1024 so the lattice keeps its precision on a long clip.
  grain: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 0.4], ['size', 1, 8, 0.1, 1.5], ['colour', 0, 1, 0.01, 0.15], ['speed', 0, 1, 0.01, 1]],
    hint: 'Film grain over the picture.',
    glsl: `float speck(vec2 q, float z) {
  vec2 i = floor(q);
  vec2 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lattice(vec3(i, z)), lattice(vec3(i + vec2(1.0, 0.0), z)), f.x),
             mix(lattice(vec3(i + vec2(0.0, 1.0), z)), lattice(vec3(i + 1.0, z)), f.x), f.y);
}
void main() {
  float amount = P_amount;
  float size = P_size * uScale;
  float colour = P_colour;
  float speed = P_speed;
  // + 0.125 as vhs: an export frame's time can fall just under its step
  float frame = mod(floor(uTime * 30.0 * speed + 0.125), 1024.0) * 3.0;
  vec2 q = gl_FragCoord.xy / max(size, 1e-4);
  float g = speck(q, frame);
  vec3 n = mix(vec3(g), vec3(g, speck(q, frame + 1.0), speck(q, frame + 2.0)), colour) - 0.5;
  vec3 c = texture(uTex, gl_FragCoord.xy / uRes).rgb;
  float l = dot(c, LUMA);
  c += n * amount * 0.5 * (0.3 + 2.8 * l * (1.0 - l));
  outColor = opaque(clamp(c, 0.0, 1.0));
}`,
  },

  // white above level, black below, over soft (at least a pixel's change, so outlines stay smooth); colour keeps the
  // picture's own colour in the white
  threshold: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 1], ['level', 0, 1, 0.01, 0.4], ['soft', 0, 1, 0.01, 0.05], ['colour', 0, 1, 0.01, 0]],
    hint: 'Pure black and white, split at a level.',
    glsl: `void main() {
  float amount = P_amount;
  float level = P_level;
  float soft = P_soft;
  float colour = P_colour;
  vec3 c = texture(uTex, gl_FragCoord.xy / uRes).rgb;
  float l = dot(c, LUMA);
  float w = max(max(0.5 * soft, fwidth(l)), 1e-3);
  float v = smoothstep(level - w, level + w, l);
  vec3 own = c / max(max(c.r, max(c.g, c.b)), 0.05);
  outColor = opaque(clamp(mix(c, v * mix(vec3(1.0), own, colour), amount), 0.0, 1.0));
}`,
  },

  // Cells size across, each with four fixed places; a star sits on each place, lit as the picture is bright there,
  // and twinkles at its own rate and phase. The place that is brightest and flashing takes nearly all of its cell (a
  // smooth choice, so a passing light fades a star rather than making it jump, and a bright cell shows one star at a
  // time). Rays reach at most a cell, so the 3 x 3 cells around a pixel hold every star that can touch it.
  sparkle: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 8, 120, 1, 32], ['threshold', 0, 1, 0.01, 0.6], ['speed', 0, 4, 0.01, 1],
      ['angle', 0, 90, 1, 0], ['colour', 0, 1, 0.01, 0.3]],
    hint: 'Small stars twinkle on the brightest points.',
    glsl: `const float TAU = 6.28318531;
float taper(float x) { float k = clamp(1.0 - x, 0.0, 1.0); return k * k; }
// four long rays r long, four short ones between them, and a round core; p from the centre and w in pixels
float star(vec2 p, float r, float w) {
  vec2 a = abs(p);
  vec2 b = abs(vec2(p.x + p.y, p.x - p.y)) * 0.70710678;
  float ww = w * w;
  float s = exp(-a.y * a.y / ww) * taper(a.x / r) + exp(-a.x * a.x / ww) * taper(a.y / r);
  s += 0.5 * (exp(-b.y * b.y / ww) * taper(b.x / (0.45 * r)) + exp(-b.x * b.x / ww) * taper(b.y / (0.45 * r)));
  return s + exp(-dot(p, p) / (0.02 * r * r));
}
void main() {
  float amount = P_amount;
  float cell = max(P_size * uScale, 2.0);
  float threshold = min(P_threshold, 0.99);
  float speed = P_speed;
  float a = radians(P_angle);
  float colour = P_colour;
  mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
  float width = max(0.8 * uScale, 0.03 * cell);
  vec2 here = gl_FragCoord.xy;
  vec2 home = floor(here / cell);
  vec3 sum = vec3(0.0);
  for (int gy = -1; gy <= 1; gy++) {
    for (int gx = -1; gx <= 1; gx++) {
      vec2 at = home + vec2(float(gx), float(gy));
      vec3 lit = vec3(0.0);
      float weight = 1e-4;
      for (int k = 0; k < 4; k++) {
        float z = float(k) * 4.0;
        vec2 pos = (at + 0.1 + 0.8 * vec2(lattice(vec3(at, z + 1.0)), lattice(vec3(at, z + 2.0)))) * cell;
        vec3 c = texture(uTex, pos / uRes).rgb;
        float rate = 0.6 + 0.8 * lattice(vec3(at, z + 3.0));
        float tw = 0.5 + 0.5 * sin(TAU * fract(speed * rate * uTime + lattice(vec3(at, z + 4.0))));
        tw *= tw * tw;   // mostly dim, with short bright flashes
        float s = smoothstep(threshold, 1.0, dot(c, LUMA)) * tw;
        float s4 = s * s * s * s;
        vec3 ink = mix(vec3(1.0), c / max(max(c.r, max(c.g, c.b)), 0.05), colour);
        lit += s4 * s * ink * star(turn * (here - pos), cell * (0.5 + 0.5 * tw), width);
        weight += s4;
      }
      sum += lit / weight;
    }
  }
  outColor = opaque(clamp(texture(uTex, gl_FragCoord.xy / uRes).rgb + amount * 1.5 * sum, 0.0, 1.0));
}`,
  },

  // Brightness amplified (brightness: 1 to 16 times, rolled off so lights do not clip hard), lights blooming, grain
  // changing speed * 30 times a second, tinted by hue (green at the default), brightest in the middle and cut to a
  // round scope whose radius size sets (from 0.2 to 1.1 picture heights; at 1 the corners barely darken).
  night: {
    group: 'light',
    sliders: [['amount', 0, 1, 0.01, 1], ['brightness', 0, 1, 0.01, 0.5], ['grain', 0, 1, 0.01, 0.4], ['size', 0, 1, 0.01, 0.45],
      ['hue', 0, 360, 1, 125], ['speed', 0, 1, 0.01, 1]],
    hint: 'A night-vision scope: green, grainy, bright in the middle.',
    glsl: `const int TAPS = 8;
void main() {
  float amount = P_amount;
  float gain = exp2(4.0 * P_brightness);
  float grain = P_grain;
  float radius = mix(0.2, 1.1, P_size);
  vec3 tint = hsv(P_hue, 0.85, 1.0);
  float speed = P_speed;
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c = texture(uTex, uv).rgb;
  float halo = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * 14.0 * uScale;
    float a = float(i) * 2.39996323;
    halo += smoothstep(0.5, 1.0, dot(texture(uTex, uv + r * vec2(cos(a), sin(a)) / uRes).rgb, LUMA));
  }
  float l = 1.0 - exp(-gain * (dot(c, LUMA) + 0.6 * halo / float(TAPS)));
  float frame = mod(floor(uTime * 30.0 * speed + 0.125), 1024.0);
  l += (lattice(vec3(floor(gl_FragCoord.xy / uScale), frame)) - 0.5) * 0.5 * grain;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;   // from the middle, in picture heights
  float d = length(p);
  l = clamp(l, 0.0, 1.0) * mix(1.15, 0.45, smoothstep(0.0, radius, d)) * (1.0 - smoothstep(radius - 0.03, radius, d));
  vec3 scope = mix(tint * l, vec3(l), 0.5 * l * l);
  outColor = opaque(clamp(mix(c, scope, amount), 0.0, 1.0));
}`,
  },
} satisfies Record<string, Effect>;
