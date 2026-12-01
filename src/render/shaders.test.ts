import { expect, test } from 'vitest';
import { EFFECTS, REGISTRY } from '../model/registry';
import { SHADERS, type ShaderType } from './shaders';

test('there is a shader for every effect, and it declares every slider', () => {
  for (const type of EFFECTS) {
    const src = SHADERS[type as ShaderType];
    expect(src, type).toBeTruthy();
    for (const p of REGISTRY[type].params) expect(src, `${type}.${p.name}`).toMatch(new RegExp(`uniform float u_${p.name}\\b`));
    for (const u of ['uTex', 'uRes', 'uTime', 'uBeat']) expect(src, `${type} ${u}`).toContain(u);
  }
  expect(SHADERS.mix).toContain('uTexB'); expect(SHADERS.switch).toContain('uTexB');
});
test('switch shows B when pick reaches one half, and no longer keeps time by itself', () => {
  expect(SHADERS.switch).toContain('u_pick >= 0.5 ? b : a');
  expect(SHADERS.switch).not.toContain('u_every');
});
test('every shader declares uScale, and the pixel-measured effects scale by it', () => {
  for (const [type, src] of Object.entries(SHADERS)) expect(src, type).toMatch(/uniform float uScale\b/);
  for (const type of ['ascii', 'pixelate', 'glow', 'crt', 'glitch'] as const) {
    expect(SHADERS[type].slice(SHADERS[type].indexOf('void main')), type).toContain('uScale');
  }
});
test('no shader reads anything but its uniforms for randomness', () => {
  for (const src of Object.values(SHADERS)) expect(src).not.toMatch(/iFrame|iDate|iMouse/);
});
