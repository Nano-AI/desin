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

// A drum track from `first` on, bar after bar: a kick (a decaying low sine) on each of kicks(bar)'s beats, a snare (a
// noise burst) on each of snares', a hat (short high-passed noise) on each of hats'. Its own noise, so it is the same
// whichever tests run.
function drums(bpm: number, seconds: number, kicks: (bar: number) => number[], snares: number[], hats: number[], first = 0.2): Float32Array {
  const x = new Float32Array(SR * seconds), beat = 60 / bpm;
  let s = 99;
  const noise = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
  const put = (at: number, length: number, f: (t: number) => number) => {
    const start = Math.round(at * SR);
    for (let i = 0; i < length * SR && start + i < x.length; i++) x[start + i] += f(i / SR);
  };
  for (let bar = 0, t0 = first; t0 < seconds; bar++, t0 += 4 * beat) {
    for (const b of kicks(bar)) put(t0 + b * beat, 0.2, (t) => 0.9 * Math.sin(2 * Math.PI * 55 * t) * Math.exp(-t / 0.06));
    for (const b of snares) put(t0 + b * beat, 0.15, (t) => 0.5 * noise() * Math.exp(-t / 0.04));
    for (const b of hats) {
      let prev = noise();
      put(t0 + b * beat, 0.04, (t) => { const w = noise(), y = 0.3 * (w - prev) * Math.exp(-t / 0.01); prev = w; return y; });
    }
  }
  return x;
}
const steps = (n: number) => Array.from({ length: 4 * n }, (_, k) => k / n);   // n to the beat
// how far t is from the nearest beat of a grid that starts at first
const offBeat = (t: number, first: number, bpm: number) => {
  const p = 60 / bpm, d = (((t - first) % p) + p) % p;
  return Math.min(d, p - d);
};
// kicks on 0, 0.75, 1.5, 2.5 and 3.25 of odd bars and 0, 1.5, 2.5 and 2.75 of even ones, snares on 1 and 3, sixteenth hats
const syncopated = (bpm: number) => drums(bpm, 32, (bar) => (bar % 2 ? [0, 0.75, 1.5, 2.5, 3.25] : [0, 1.5, 2.5, 2.75]), [1, 3], steps(4));
test.each([160, 136, 174])('a syncopated pattern at %i bpm: its tempo, and a first beat on a beat', (bpm) => {
  const a = analyse(syncopated(bpm), SR);
  expect(Math.abs(a.bpm - bpm)).toBeLessThanOrEqual(0.5);
  expect(offBeat(a.firstBeat, 0.2, bpm)).toBeLessThan(0.03);
});
test.each([90, 120, 128, 140])('four on the floor at %i bpm: its tempo, and a first beat on a beat', (bpm) => {
  const a = analyse(drums(bpm, 32, () => [0, 1, 2, 3], [1, 3], steps(2)), SR);
  expect(Math.abs(a.bpm - bpm)).toBeLessThanOrEqual(0.5);
  expect(offBeat(a.firstBeat, 0.2, bpm)).toBeLessThan(0.03);
});
test.each([60, 70, 190, 200])('a kick on every beat at %i bpm, which reads as well at half or double speed, is read between 80 and 180', (bpm) => {
  const { bpm: found } = analyse(drums(bpm, 30, () => [0, 1, 2, 3], [], []), SR);
  expect(found).toBeGreaterThanOrEqual(80); expect(found).toBeLessThanOrEqual(180);
  expect(Math.abs(found - bpm * 2 ** Math.round(Math.log2(found / bpm)))).toBeLessThanOrEqual(0.5);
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

// Pins every number analyse gives for one song, so sharing its code with the live analysis cannot shift a hit or the grid.
test('the numbers for one song stay exactly as they are', () => {
  const a = analyse(drums(128, 12, (bar) => (bar % 2 ? [0, 1, 2, 3] : [0, 1, 2, 2.75]), [1, 3], steps(2)), SR);
  const at = (hops: number[]) => hops.map((f) => (f * 512 + 512) / SR);   // a hit's time: the middle of its window
  expect(a).toEqual({
    bpm: 128, firstBeat: 0.204, hits: {
      kick: at([17, 57, 97, 128, 178, 218, 259, 299, 340, 380, 420, 451, 501, 541, 582, 622, 663, 703, 743, 774, 824, 864, 905, 945, 986, 1026]),
      snare: at([16, 57, 77, 97, 117, 138, 158, 178, 198, 218, 238, 259, 279, 299, 319, 339, 360, 380, 400, 420, 440, 461, 481, 501, 521, 541,
        561, 602, 622, 642, 703, 723, 743, 763, 784, 824, 844, 864, 884, 905, 925, 945, 965, 985, 1006, 1026]),
      hat: at([16, 37, 57, 77, 97, 117, 138, 158, 178, 198, 218, 238, 259, 279, 299, 319, 339, 360, 380, 400, 420, 440, 461, 481, 501, 521,
        541, 561, 582, 602, 622, 642, 662, 683, 703, 723, 743, 763, 784, 804, 824, 844, 864, 884, 905, 925, 945, 965, 985, 1006, 1026]),
    },
  });
});

// A second pin, at a tempo that is not a whole number, so the refine's every step shows: on this song, dropping the snare
// from the strength series, a finer phase step, a coarser tempo step, floor for round, or a different `seconds` bound
// each move bpm or firstBeat.
test('the tempo and first beat of a song at 93.6 bpm stay exactly as they are', () => {
  const { bpm, firstBeat } = analyse(drums(93.6, 15.5, () => [0, 2], [1, 3], steps(4), 0.11), SR);
  expect({ bpm, firstBeat }).toEqual({ bpm: 93.59, firstBeat: 0.112 });
});
