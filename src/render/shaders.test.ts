import { expect, test } from 'vitest';
import { EFFECTS, MAKERS, REGISTRY } from '../model/registry';
import { prelude, SETS, SETS2, SHADERS, type ShaderType } from './shaders';

const TYPES = [...EFFECTS, ...MAKERS] as ShaderType[];
const full = (type: ShaderType) => prelude(type) + SHADERS[type];

test('there is a shader for every effect and maker, with the shared uniforms', () => {
  for (const type of TYPES) {
    expect(SHADERS[type], type).toBeTruthy();
    for (const u of ['uTex', 'uRes', 'uTime', 'uBeat']) expect(full(type), `${type} ${u}`).toContain(u);
  }
  expect(SHADERS.mix).toContain('uTexB'); expect(SHADERS.switch).toContain('uTexB');
});
test('every shader body reads its sliders through P_ and its maps through m_/k_', () => {
  for (const type of [...EFFECTS, ...MAKERS]) for (const d of REGISTRY[type].params) {
    const body = SHADERS[type as ShaderType];
    if (d.map) { expect(body, `${type}.${d.name}`).toContain(`m_${d.name}`); expect(body).toContain(`k_${d.name}`); }
    else { expect(body, `${type}.${d.name}`).toMatch(new RegExp(`\\bP_${d.name}\\b`)); expect(body).not.toMatch(new RegExp(`\\bu_${d.name}\\b`)); }
  }
});
test('the generated prelude declares every slider and map of a type', () => {
  const src = prelude('ascii');
  for (const s of ['uniform float u_size', 'uniform float s_size', 'uniform sampler2D m_size', '#define P_size', 'uniform sampler2D m_colour', 'uniform float k_colour']) expect(src).toContain(s);
});
test('a slider reads its map at the pixel, by brightness, clamped to its range', () => {
  expect(prelude('ascii')).toContain('#define P_size (clamp(u_size + s_size * dot(texture(m_size, gl_FragCoord.xy / uRes).rgb, LUMA), 4.0, 48.0))');
  expect(prelude('shape')).toContain('#define P_soft (clamp(u_soft + s_soft * dot(texture(m_soft, gl_FragCoord.xy / uRes).rgb, LUMA), 0.0, 1.0))');
  expect(prelude('ascii')).not.toContain('u_colour');
  // the defines come after everything they name
  for (const type of TYPES) {
    const src = prelude(type);
    const first = src.indexOf('#define P_');
    if (first < 0) continue;
    for (const name of ['uniform vec2 uRes', 'const vec3 LUMA']) expect(src.indexOf(name), `${type} ${name}`).toBeLessThan(first);
    for (const d of REGISTRY[type].params) if (!d.map) expect(src.indexOf(`m_${d.name};`)).toBeLessThan(src.indexOf(`#define P_${d.name} `));
  }
});
test('switch shows B when pick reaches one half, and no longer keeps time by itself', () => {
  expect(SHADERS.switch).toContain('P_pick >= 0.5 ? b : a');
  expect(SHADERS.switch).not.toContain('u_every');
});
test('ascii takes its ink from the colour map when one is wired', () => {
  expect(SHADERS.ascii).toMatch(/mix\(tint, texture\(m_colour, centre\)\.rgb, k_colour\)/);
});
test('every shader declares uScale, and the pixel-measured effects scale by it', () => {
  for (const type of TYPES) expect(full(type), type).toMatch(/uniform float uScale\b/);
  for (const type of ['ascii', 'pixelate', 'glow', 'crt', 'glitch', 'displace', 'blur', 'edge', 'halftone', 'dither', 'wave', 'vhs'] as const) {
    expect(SHADERS[type].slice(SHADERS[type].indexOf('void main')), type).toContain('uScale');
  }
  // a slider measured in pixels is multiplied by uScale where it is read
  const pixels: [ShaderType, string][] = [['displace', 'amount'], ['blur', 'size'], ['edge', 'size'], ['halftone', 'size'], ['dither', 'size'],
    ['wave', 'amount'], ['wave', 'size'], ['braille', 'size'], ['mosh', 'size'], ['schematic', 'size'], ['blueprint', 'size'], ['woodcut', 'size'],
    ['swatches', 'size'], ['swatches', 'gap'], ['truchet', 'size'], ['lattice', 'size'], ['threads', 'size'], ['dust', 'size'], ['forensic', 'size']];
  for (const [type, name] of pixels) expect(SHADERS[type], `${type}.${name}`).toContain(`P_${name} * uScale`);
});
const NINE = ['displace', 'blur', 'edge', 'halftone', 'dither', 'wave', 'move', 'vhs', 'palette'] as const;
test('every effect has a shader and a registry entry, the nine newer ones among them', () => {
  for (const type of NINE) expect(EFFECTS, type).toContain(type);
  for (const type of EFFECTS) {
    expect(REGISTRY[type], type).toMatchObject({ family: 'picture', inputs: expect.any(Number) });
    expect(SHADERS[type as ShaderType], type).toBeTruthy();
  }
});
test('a body reads each of its sliders once', () => {
  for (const type of TYPES) for (const d of REGISTRY[type].params) {
    if (!d.map) expect(SHADERS[type].match(new RegExp(`\\bP_${d.name}\\b`, 'g')), `${type}.${d.name}`).toHaveLength(1);
  }
});
test('no shader calls a random function: noise is a hash of position and time', () => {
  for (const type of TYPES) expect(full(type), type).not.toMatch(/\brand\w*\s*\(/);
  expect(SHADERS.vhs).toMatch(/\blattice\(/); expect(SHADERS.vhs).toContain('uTime');
});
test('an effect with a map does nothing until one is wired', () => {
  expect(SHADERS.displace).toMatch(/\* k_by\b/); expect(SHADERS.palette).toMatch(/\* k_colours\b/);
});
test('a new move tiles the picture two by two; displace moves the whole amount; palette reads its map\'s diagonal', () => {
  expect(Object.fromEntries(REGISTRY.move.params.map((d) => [d.name, d.default]))).toEqual({ zoom: 0.5, turn: 0, x: 0, y: 0, tile: 1 });
  expect(REGISTRY.displace.params[0]).toMatchObject({ name: 'amount', min: 0, max: 200, default: 80 });
  expect(SHADERS.displace).toContain('(dot(texture(m_by, uv).rgb, LUMA) - 0.5) * 2.0 * k_by');
  // dark at the bottom-left corner, bright at the top-right: a new gradient (angle 90, dark at the bottom) maps dark to dark
  expect(SHADERS.palette).toContain('texture(m_colours, vec2(l))');
  expect(SHADERS.gradient).toContain('vec2 d = vec2(cos(a), sin(a));'); expect(REGISTRY.gradient.params[0]).toMatchObject({ name: 'angle', default: 90 });
});
test('exposure: brightness -1 to 1 at 0, contrast 0 to 2 at 1; a gain of 2^(2 brightness), then contrast about mid-grey, clamped', () => {
  expect(REGISTRY.exposure).toEqual({ family: 'picture', group: 'tone', label: 'exposure', inputs: 1, params: [
    { name: 'brightness', min: -1, max: 1, step: 0.01, default: 0 },
    { name: 'contrast', min: 0, max: 2, step: 0.01, default: 1 },
  ] });
  expect(EFFECTS.indexOf('exposure')).toBe(EFFECTS.indexOf('colour') - 1);
  expect(SHADERS.exposure).toContain('exp2(2.0 * P_brightness)');   // -1: a quarter, 1: four times, 0: 1
  expect(SHADERS.exposure).toContain('clamp((c - 0.5) * contrast + 0.5, 0.0, 1.0)');
});
test('vhs at 0.6: rows jitter by 3 and tear by 30 in the band, colour smears over 14, grain of 8%', () => {
  expect(REGISTRY.vhs.params[0]).toMatchObject({ name: 'amount', default: 0.6 });
  expect(SHADERS.vhs).toContain('tear * amount * mix(5.0, 50.0, band) * uScale');   // 0.6 * 5 = 3, 0.6 * 50 = 30
  expect(SHADERS.vhs).toContain('/ float(TAPS) * 24.0 * amount * uScale');           // the last tap 0.6 * 24 = 14.4 back
  expect(SHADERS.vhs).toContain('- 0.5) * 0.267 * amount');                           // 0.5 * 0.267 * 0.6 = 0.08
  expect(SHADERS.vhs).toContain('smoothstep(0.03, 0.05,');                            // the band: 6% whole, 10% at most
});
test('stepped noise lands on the step an export frame\'s time names; wave\'s phase is wrapped', () => {
  expect(SHADERS.vhs).toContain('floor(uTime * 30.0 + 0.125)'); expect(SHADERS.glitch).toContain('floor(uTime * 10.0 + 0.125)');
  // as the GPU does it: frame i's time as a float uniform, times the rate in float, nudged, floored
  const f = Math.fround, step = (i: number, rate: number, nudge: number) => Math.floor(f(f(f(i / 30) * rate) + nudge));
  const off = (rate: number, nudge: number) => Array.from({ length: 18000 }, (_, i) => i).filter((i) => step(i, rate, nudge) !== Math.floor((i * rate) / 30));
  expect(off(30, 0).length).toBeGreaterThan(0);   // without the nudge some frames land one low
  expect(off(30, 0.125)).toEqual([]); expect(off(10, 0.125)).toEqual([]);
  expect(SHADERS.wave).toContain('sin(TAU * fract(');
});
test('move makes its own black outside and its own repeats, whatever the wrap mode', () => {
  expect(SHADERS.move).toContain('fract(uv)'); expect(SHADERS.move).toMatch(/inside \? c : vec3\(0\.0\)/);
});
test('the makers read no picture, and measure by the height', () => {
  // (uText, the text node's own drawing, is not a picture in)
  for (const type of MAKERS) expect(SHADERS[type as ShaderType], type).not.toMatch(/\buTexB?\b/);
  for (const type of ['gradient', 'shape', 'noise'] as const) expect(SHADERS[type], type).toContain('/ uRes.y');
});
test('no shader reads anything but its uniforms for randomness', () => {
  for (const type of TYPES) expect(full(type)).not.toMatch(/iFrame|iDate|iMouse/);
});
// what a browser would refuse, checked here since no browser runs these tests
const RESERVED = ['sample', 'filter', 'input', 'output', 'common', 'partition', 'active', 'patch', 'cast', 'half', 'fixed',
  'long', 'short', 'double', 'unsigned', 'class', 'union', 'enum', 'typedef', 'template', 'this', 'goto', 'inline',
  'public', 'static', 'extern', 'external', 'interface', 'namespace', 'using', 'sizeof', 'superp', 'resource',
  'smooth', 'flat', 'centroid', 'invariant', 'buffer', 'shared'];
test('the GLSL is ES 3.00 that three.js can take as it is', () => {
  for (const type of TYPES) {
    const src = full(type);
    expect(src, type).not.toContain('#version');
    expect(src.match(/precision highp float;/g), type).toHaveLength(1);
    expect(src.indexOf('precision highp float;'), type).toBe(0);
    const code = src.replace(/\/\/.*$/gm, '');
    for (const w of RESERVED) expect(code, `${type} uses ${w}`).not.toMatch(new RegExp(`\\b${w}\\b`));
    expect(src, `${type}: loops need a constant bound`).not.toMatch(/for \(int \w+ = 0; \w+ < [a-z]/);
    // every define is wrapped in brackets whole
    for (const line of src.split('\n').filter((l) => l.startsWith('#define'))) expect(line, type).toMatch(/^#define \w+ \(.*\)$/);
  }
});
test('ascii\'s character sets: today\'s first, then blocks, dots, binary, lines and slashes; then, in an atlas of their own, a mixed ramp', () => {
  // the first atlas is drawn from SETS alone, six sets in seven rows (300 x 350), as old projects drew it: a later set
  // goes in SETS2, never here, so its mip levels and every texel a small cell reads stay as they were
  expect(SETS).toEqual([' .:-=+*#%@', '  ░░▒▒▓▓██', '  ..··••●●', '    000111', '  --==≡≡##', '  ..//\\\\XX']);
  expect(SETS2).toEqual([' .:░=+▒#▓█']);
  // the mixed ramp is made only of characters the first sets already draw
  const before = new Set(SETS.flatMap((s) => [...s]));
  expect([...SETS2[0]].filter((ch) => !before.has(ch))).toEqual([]);
  expect(REGISTRY.ascii.params.map((d) => d.name)).toEqual(['size', 'green', 'set', 'colour']);
  expect(REGISTRY.ascii.params[2]).toEqual({ name: 'set', min: 0, max: 6, step: 1, default: 0 });
  // rain keeps its range, so it never reads past the first atlas (P_ clamps a driven set to it)
  expect(REGISTRY.rain.params.find((d) => d.name === 'set')).toMatchObject({ min: 0, max: 5 });
});
test('ascii at set 0 reads the atlas cells it always read: the top row of seven, black under it, at the same texels per pixel', () => {
  // set 0, a blank row, then sets 1 to 5; rain reads the same atlas the same way
  for (const type of ['ascii', 'rain'] as const) {
    expect(SHADERS[type], type).toContain('const float ROWS = 7.0;');
    expect(SHADERS[type], type).toContain('float row = set + step(0.5, set);');
    expect(SHADERS[type], type).toContain(`vec2((${type === 'ascii' ? 'idx' : 'pick'} + f.x) / COUNT, (ROWS - 1.0 - row + f.y) / ROWS)`);
    expect(SHADERS[type], type).toContain('vec2(0.0, 1.0 / (cell.y * ROWS))');
  }
  // the atlas is drawn top row first and uploaded flipped, so v runs up from its bottom; a glyph cell is 50 texels high
  const row = (set: number) => set + (set >= 0.5 ? 1 : 0);
  const rowFromTop = (set: number, fy: number) => 7 * 50 - ((7 - 1 - row(set) + fy) / 7) * 7 * 50;
  for (const fy of [0, 0.25, 0.5, 1]) expect(rowFromTop(0, fy)).toBeCloseTo(50 * (1 - fy));   // the one-row atlas's
  expect(rowFromTop(1, 0.5)).toBeCloseTo(2 * 50 + 25);
  expect(rowFromTop(5, 0.5)).toBeCloseTo(6 * 50 + 25);
  expect(SETS).toHaveLength(6);
});
test('ascii at set 6 reads the second atlas, one row a set, at the same texels per pixel; rain never does', () => {
  expect(SHADERS.ascii).toContain('uniform sampler2D uAtlas2;');
  expect(SHADERS.ascii).toContain('const float ROWS2 = 1.0;');
  expect(SHADERS.ascii).toContain('float later = set - 6.0;');
  expect(SHADERS.ascii).toContain('vec2((idx + f.x) / COUNT, (ROWS2 - 1.0 - later + f.y) / ROWS2)');
  expect(SHADERS.ascii).toContain('vec2(0.0, 1.0 / (cell.y * ROWS2))');
  expect(SHADERS.rain).not.toContain('uAtlas2');
});
test('text is placed at a whole pixel, so its glyphs are not softened', () => {
  expect(SHADERS.text).toContain('vec2 at = floor(vec2(P_x, P_y) * uRes + 0.5) / uRes;');
});
