import { expect, test } from 'vitest';
import { analyse, roundBpm } from './analyse';

const SR = 44100;
const pattern = new Float32Array(SR * 10);
let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
for (let k = 0; 0.25 + 0.5 * k < 10; k++) {
  const s = Math.round((0.25 + 0.5 * k) * SR);
  for (let i = 0; i < 0.15 * SR && s + i < pattern.length; i++) {
    const t = i / SR;
    pattern[s + i] += 0.9 * Math.sin(2 * Math.PI * 60 * t) * Math.exp(-t / 0.04);
  }
}
for (let k = 0; 0.5 + 0.5 * k < 10; k++) {
  const s = Math.round((0.5 + 0.5 * k) * SR);
  let prev = rnd();
  for (let i = 0; i < 0.05 * SR && s + i < pattern.length; i++) {
    const w = rnd();
    pattern[s + i] += 0.5 * (w - prev) * Math.exp(-(i / SR) / 0.01);
    prev = w;
  }
}
const tone440 = new Float32Array(SR * 5).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / SR));

test('finds tempo, phase and kicks in a drum pattern', () => {
  const a = analyse(pattern, 44100);
  expect(Math.abs(a.bpm - 120)).toBeLessThanOrEqual(1);
  const phase = ((a.firstBeat - 0.25) % 0.5 + 0.5) % 0.5;
  expect(Math.min(phase, 0.5 - phase)).toBeLessThan(0.03);
  expect(a.hits.kick.length).toBeGreaterThanOrEqual(18); expect(a.hits.kick.length).toBeLessThanOrEqual(20);
  for (const h of a.hits.kick) { const d = (h - 0.25) % 0.5; expect(Math.min(d, 0.5 - d)).toBeLessThan(0.03); }
  expect(a.hits.hat.length).toBeGreaterThanOrEqual(17);
  expect(a.hits.kick).toEqual([...a.hits.kick].sort((x, y) => x - y));
});
test('RF2: silence and very short audio fall back to 120 with no hits', () => {
  const quiet = { bpm: 120, firstBeat: 0, hits: { kick: [], snare: [], hat: [] } };
  expect(analyse(new Float32Array(44100 * 5), 44100)).toEqual(quiet);
  expect(analyse(pattern.subarray(0, 44100), 44100)).toEqual(quiet);
  expect(analyse(new Float32Array(0), 44100)).toEqual(quiet);
});
test('RF2: steady tone with no beat gives finite numbers', () => {
  const a = analyse(tone440, 44100);
  expect(Number.isFinite(a.bpm)).toBe(true); expect(Number.isFinite(a.firstBeat)).toBe(true);
});

test('a tempo within 0.15 of a whole number is that number; others keep two decimals', () => {
  expect(roundBpm(127.92)).toBe(128);
  expect(roundBpm(128.1)).toBe(128);
  expect(roundBpm(127.8)).toBe(127.8);
  expect(roundBpm(99.5)).toBe(99.5);
  expect(roundBpm(99.456)).toBe(99.46);
});

test.each([150, 173])('grid holds over a 120 s click track at %i BPM', (bpm) => {
  const period = 60 / bpm, first = 0.25;
  const x = new Float32Array(SR * 120);
  let last = 0;
  for (let t = first; t < 119.8; t += period) {
    last = t;
    const s = Math.round(t * SR);
    for (let i = 0; i < 0.15 * SR; i++) x[s + i] += 0.9 * Math.sin((2 * Math.PI * 60 * i) / SR) * Math.exp(-i / SR / 0.04);
  }
  const a = analyse(x, SR);
  expect(Math.abs(a.bpm - bpm)).toBeLessThanOrEqual(0.1);
  const n = Math.round((last - a.firstBeat) / (60 / a.bpm));
  expect(Math.abs(a.firstBeat + (n * 60) / a.bpm - last)).toBeLessThan(0.03);
});
