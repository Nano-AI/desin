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
test('no shader reads anything but its uniforms for randomness', () => {
  for (const src of Object.values(SHADERS)) expect(src).not.toMatch(/iFrame|iDate|iMouse/);
});
