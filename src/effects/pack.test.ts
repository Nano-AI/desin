import { expect, test, vi } from 'vitest';
import { NAMES } from '../model/expr';
import { EFFECTS, MAKERS, NUMBERS, REGISTRY, type NodeDef } from '../model/registry';
import { PACK } from '.';
import { bend } from './bend';
import { blurs } from './blurs';
import { depth } from './depth';
import { extras } from './extras';
import { glass } from './glass';
import { hud } from './hud';
import { light } from './light';
import { liquid } from './liquid';
import { more } from './more';
import type { Effect } from './pack';
import { print } from './print';
import { tiles } from './tiles';

// Every entry of every pack, whatever it holds: these pass on empty packs and bind each pack as it fills.
const PACKS: Record<string, Record<string, Effect>> = { liquid, bend, blurs, glass, light, print, tiles, depth, extras, hud, more };
const ENTRIES = Object.entries(PACK as Record<string, Effect>);
const twice = (names: string[]) => names.filter((n, i) => names.indexOf(n) !== i);

test('no type is in two packs, or is a type there already, a formula function or a built-in formula name', () => {
  const keys = Object.values(PACKS).flatMap((p) => Object.keys(p));
  expect(twice(keys), 'in two packs').toEqual([]);
  expect(keys.length, 'a pack in index.ts and not in PACKS, or a key spread over another').toBe(Object.keys(PACK).length);
  // a pack type named as an existing type would be listed twice here
  expect(twice(['source', 'out', ...EFFECTS, ...MAKERS, ...NUMBERS]), 'a type there already').toEqual([]);
  expect(keys.filter((k) => NAMES.includes(k)), 'a formula name').toEqual([]);
});
test('each pack entry has a short lowercase name, a one-sentence hint, two to six sliders, and inputs as its group needs', () => {
  for (const [type, e] of ENTRIES) {
    const name = e.label ?? type;
    expect(name.length, type).toBeLessThanOrEqual(12);
    expect(type + name, type).toBe((type + name).toLowerCase());
    expect(e.hint, type).toMatch(/\.$/);
    expect(e.hint.length, type).toBeLessThanOrEqual(60);
    expect(e.sliders.length, type).toBeGreaterThanOrEqual(2);
    expect(e.sliders.length, type).toBeLessThanOrEqual(6);
    for (const [n, min, max, step, def] of e.sliders) expect(min < max && min <= def && def <= max && step > 0, `${type}.${n}`).toBe(true);
    const names = [...e.sliders.map(([n]) => n), ...(e.maps ?? [])];
    expect(new Set(names).size, `${type}: a slider or map name twice`).toBe(names.length);
    // no picture in only to make one, and a maker takes none
    expect(e.inputs === 0, `${type}: inputs 0 and group make go together`).toBe(e.group === 'make');
  }
});
test('no group of the add menu holds more than twelve types', () => {
  const count: Record<string, number> = {};
  for (const t of [...EFFECTS, ...MAKERS, ...NUMBERS]) count[REGISTRY[t].group] = (count[REGISTRY[t].group] ?? 0) + 1;
  for (const [group, n] of Object.entries(count)) expect(n, group).toBeLessThanOrEqual(12);
});
test('the looks once missing: sixteen effects, each in its group, after every type there was', () => {
  // the fourteen of Task 6, then the audit's two (cmyk in Combine, as Print is full)
  expect(Object.entries(more).map(([type, e]) => `${type} ${e.group}`)).toEqual(['braille look', 'mosh look', 'schematic look',
    'blueprint print', 'woodcut print', 'popart tone', 'swatches tone', 'truchet tiles', 'lattice tiles', 'threads liquid', 'dust light',
    'forensic light', 'shear warp', 'mirrorball depth', 'cmyk blend', 'wind liquid']);
  expect(Object.keys(PACK).slice(-16)).toEqual(Object.keys(more));
  expect(EFFECTS).toHaveLength(118);
  expect([...EFFECTS, ...MAKERS, ...NUMBERS].length + 2).toBe(150);   // and the video and the output
});
test('the audit\'s new sliders on pack effects come last, and each defaults to the look there was', () => {
  const at = (type: string, name: string) => (PACK as Record<string, Effect>)[type].sliders.find(([n]) => n === name);
  const last = (type: string) => (PACK as Record<string, Effect>)[type].sliders.at(-1)![0];
  expect(at('stipple', 'ink')).toEqual(['ink', 0, 1, 1, 0]);   // 1: dots in the picture's colours on plain paper
  expect(at('led', 'shape')).toEqual(['shape', 0, 3, 1, 0]);   // 1 round, 2 square, 3 marquee bulbs
  expect(at('paint', 'stroke')).toEqual(['stroke', 0, 1, 0.01, 0]);
  expect([last('stipple'), last('led'), last('paint')]).toEqual(['ink', 'shape', 'stroke']);
  // glyphs gains a top value, mixed; its default stays the ring
  expect(at('glyphs', 'shape')).toEqual(['shape', 0, 4, 1, 1]);
});
test('a body is the rest of one GLSL ES 3.00 shader: a main ending in opaque, loops with constant bounds, only its own uniforms', () => {
  for (const [type, { glsl }] of ENTRIES) {
    expect(glsl, type).toContain('void main()');
    expect(glsl, type).toContain('outColor = opaque(');
    for (const bad of ['#version', 'gl_FragColor', 'texture2D']) expect(glsl, `${type}: ${bad}`).not.toContain(bad);
    const code = glsl.replace(/\/\/.*$/gm, '');
    for (const [, name] of code.matchAll(/\buniform\b[^;]*\b(\w+)\s*;/g)) expect(['uAtlas', 'uTexB', 'uText'], `${type}: uniform ${name}`).toContain(name);
    // a loop's test compares with a number, or with a name the body declares const
    for (const line of code.split('\n').filter((l) => /\bfor\s*\(/.test(l))) {
      const bound = line.match(/;\s*\w+\s*[<>]=?\s*(-?[\d.]+|\w+)\s*;/)?.[1];
      const ok = !!bound && (/^-?[\d.]+$/.test(bound) || new RegExp(`\\bconst\\s+\\w+\\s+${bound}\\s*=`).test(code));
      expect(ok, `${type}: ${line.trim()}`).toBe(true);
    }
  }
});
// A made-up pack in place of liquid's (the first), for this test alone: an effect with a map, a two-picture effect with
// a label of its own, and a maker, named so no real pack's type can be. Each reaches every table the app reads.
test('a pack entry reaches the registry, the lists of effects and makers, the shaders, the hints and the groups', async () => {
  vi.resetModules();
  vi.doMock('./liquid', () => ({ liquid: {
    testpour: { group: 'liquid', sliders: [['amount', 0, 1, 0.01, 1], ['size', 1, 64, 1, 8]], maps: ['by'], hint: 'Pours.',
      glsl: 'void main() { outColor = opaque(texture(uTex, gl_FragCoord.xy / uRes).rgb * P_amount * P_size * k_by); }' },
    testpair: { group: 'blend', label: 'two up', inputs: 2, sliders: [['amount', 0, 1, 0.01, 0.5], ['x', 0, 1, 0.01, 0.5]], hint: 'Pairs.',
      glsl: 'uniform sampler2D uTexB;\nvoid main() { outColor = opaque(texture(uTexB, gl_FragCoord.xy / uRes).rgb * P_amount * P_x); }' },
    testspot: { group: 'make', inputs: 0, sliders: [['x', 0, 1, 0.01, 0.5], ['y', 0, 1, 0.01, 0.5]], hint: 'Spots.',
      glsl: 'void main() { outColor = opaque(vec3(P_x * P_y)); }' },
  } satisfies Record<string, Effect> }));
  try {
    const { EFFECTS, MAKERS, REGISTRY } = await import('../model/registry');
    const { prelude, SHADERS } = await import('../render/shaders');
    const { GROUP, HINT } = await import('../ui/words');
    const R = REGISTRY as Record<string, NodeDef>, S = SHADERS as Record<string, string>, H = HINT as Record<string, string>;
    const E = EFFECTS as string[], M = MAKERS as string[];
    expect(R.testpour).toEqual({ family: 'picture', group: 'liquid', label: 'testpour', inputs: 1, params: [
      { name: 'amount', min: 0, max: 1, step: 0.01, default: 1 }, { name: 'size', min: 1, max: 64, step: 1, default: 8 },
      { name: 'by', min: 0, max: 0, step: 0, default: 0, map: true },
    ] });
    expect(R.testpair).toMatchObject({ family: 'picture', group: 'blend', label: 'two up', inputs: 2 });
    expect(R.testspot).toMatchObject({ family: 'picture', group: 'make', label: 'testspot', inputs: 0 });
    // right after the ones there were, in pack order
    expect(E.slice(E.indexOf('switch') + 1, E.indexOf('switch') + 3)).toEqual(['testpour', 'testpair']);
    expect(M.slice(M.indexOf('noise') + 1, M.indexOf('noise') + 2)).toEqual(['testspot']);
    expect(S.testpour).toContain('P_size * k_by');
    for (const s of ['uniform float u_size;', '#define P_size (clamp(', 'uniform sampler2D m_by;', 'uniform float k_by;']) expect(prelude('testpour' as never)).toContain(s);
    expect([H.testpour, H.testpair, H.testspot]).toEqual(['Pours.', 'Pairs.', 'Spots.']);
    expect(GROUP.liquid.label).toBe('Liquid');
  } finally {
    vi.doUnmock('./liquid');
    vi.resetModules();
  }
});
