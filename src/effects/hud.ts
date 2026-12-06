import type { Effect } from './pack';

// filled by Task 10 of docs/superpowers/plans/2026-12-03-desin-effects-library.md
export const hud = {
  // The words are drawn by the engine (src/render/engine.ts) from the node's template (src/model/text.ts): white on
  // black, from the top left of a canvas the picture's size, at size's line height and with type's share of the
  // characters. This places them at (x, y) from the picture's top left, and colours them.
  text: {
    group: 'make',
    inputs: 0,
    sliders: [['size', 8, 200, 1, 28], ['x', 0, 1, 0.01, 0.06], ['y', 0, 1, 0.01, 0.1], ['hue', 0, 360, 1, 150],
      ['colour', 0, 1, 0.01, 1], ['type', 0, 1, 0.01, 1]],
    hint: 'Lines of text with live numbers in them, on black.',
    glsl: `uniform sampler2D uText;
void main() {
  float drawn = P_size + P_type;   // unused here: these two shape the drawing itself
  vec2 at = floor(vec2(P_x, P_y) * uRes + 0.5) / uRes;   // a whole pixel, so the glyphs are not softened
  float hue = P_hue;
  float colour = P_colour;
  // uText is uploaded flipped, its top row at v = 1: the canvas's top left lands at (x, y) from the picture's top left
  vec2 uv = gl_FragCoord.xy / uRes + vec2(-at.x, at.y);
  bool inside = all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)));
  float ink = texture(uText, uv).r * (inside ? 1.0 : 0.0);
  outColor = opaque(ink * mix(vec3(1.0), hsv(hue, 1.0, 1.0), colour));
}`,
  },

  // Each column has one falling head and a trail behind it that fades, in cells as ascii's; a cell's character comes
  // from the bright half of the chosen set and changes about three times a second.
  rain: {
    group: 'look',
    sliders: [['amount', 0, 1, 0.01, 1], ['size', 6, 48, 1, 16], ['speed', 0, 4, 0.01, 1], ['trail', 0, 1, 0.01, 0.4],
      ['set', 0, 5, 1, 3], ['green', 0, 1, 0.01, 1]],
    hint: 'Columns of falling characters, lit by the picture.',
    glsl: `uniform sampler2D uAtlas;
const float COUNT = 10.0;
const float ROWS = 8.0;   // ascii's seven sets and the blank row under its first
const vec3 GREEN = vec3(64.0, 255.0, 115.0) / 255.0;
void main() {
  float amount = P_amount;
  float h = max(1.0, floor(P_size * uScale + 0.5));   // whole pixels, as ascii's cells
  float speed = P_speed;
  float trail = P_trail;
  float set = floor(P_set + 0.5);
  float row = set + step(0.5, set);   // past the blank row under set 0
  float green = P_green;
  vec2 cell = vec2(h * 0.6, h);
  vec2 at = floor(gl_FragCoord.xy / cell);
  vec2 f = fract(gl_FragCoord.xy / cell);
  vec3 c = texture(uTex, (at + 0.5) * cell / uRes).rgb;   // the picture at the cell's centre
  float rows = uRes.y / h;
  float tail = max(trail * rows, 1.0);   // the trail's length in cells: a share of the picture's height
  // each column falls at its own pace from its own start, and comes round once its trail has left the bottom
  float pace = 0.6 + 0.8 * lattice(vec3(at.x, 7.0, 3.0));
  float lap = rows + tail;
  float head = mod(lattice(vec3(at.x, 1.0, 9.0)) * lap + uTime * speed * pace * 0.4 * rows, lap);
  float d = head - (rows - 1.0 - at.y);   // how far this cell is behind the head, counted down from the top
  float lit = d >= 0.0 && d < tail ? 1.0 - d / tail : 0.0;
  float tip = d >= 0.0 && d < 1.0 ? 1.0 : 0.0;
  float pick = 5.0 + floor(lattice(vec3(at, floor(uTime * 3.0 + lattice(vec3(at, 5.0))))) * 5.0);
  // the atlas as ascii reads it: v runs up from its bottom row, set 0 at the top
  float ink = textureGrad(uAtlas, vec2((pick + f.x) / COUNT, (ROWS - 1.0 - row + f.y) / ROWS),
    vec2(1.0 / (cell.x * COUNT), 0.0), vec2(0.0, 1.0 / (cell.y * ROWS))).r;
  vec3 tint = mix(c / max(max(c.r, max(c.g, c.b)), 0.05), GREEN, green);
  // the trail brighter where the picture is bright, the head near white
  vec3 rain = min(1.0, ink * 1.7) * (tint * lit * (0.25 + 0.75 * dot(c, LUMA)) + 0.8 * tip);
  outColor = opaque(clamp(mix(texture(uTex, gl_FragCoord.xy / uRes).rgb, rain, amount), 0.0, 1.0));
}`,
  },
} satisfies Record<string, Effect>;
