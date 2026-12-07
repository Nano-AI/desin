import { expect, test } from 'vitest';
import { beatPosition } from '../model/params';
import type { Hits } from '../model/types';
import { LiveAnalysis } from './live';

const BANDS = ['kick', 'snare', 'hat'] as const;
let seed = 7;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;

// The sound of the hits in `at`, times `level`: a kick is a 60 Hz sine dying in about 40 ms; a snare a burst of 2-4 kHz
// noise, a hat one of 8-12 kHz (each a sum of 16 sines at random pitches). Each fades in over 2 ms (half a cosine), so its
// start is not a click heard in the other bands.
function sound(sr: number, seconds: number, at: Partial<Hits>, level = 1): Float32Array {
  const x = new Float32Array(Math.round(sr * seconds)), fade = 0.002 * sr;
  const put = (start: number, length: number, f: (t: number) => number) => {
    const s = Math.round(start * sr);
    for (let i = 0; i < length * sr && s + i < x.length; i++)
      x[s + i] += level * (i < fade ? 0.5 - 0.5 * Math.cos((Math.PI * i) / fade) : 1) * f(i / sr);
  };
  const burst = (start: number, lo: number, hi: number, amp: number, decay: number) => {
    const sines = Array.from({ length: 16 }, () => [2 * Math.PI * (lo + rnd() * (hi - lo)), 2 * Math.PI * rnd()]);
    put(start, 6 * decay, (t) => {
      let sum = 0;
      for (const [w, p] of sines) sum += Math.sin(w * t + p);
      return (amp / 4) * sum * Math.exp(-t / decay);
    });
  };
  for (const t of at.kick ?? []) put(t, 0.25, (s) => 0.9 * Math.sin(2 * Math.PI * 60 * s) * Math.exp(-s / 0.04));
  for (const t of at.snare ?? []) burst(t, 2000, 4000, 0.5, 0.04);
  for (const t of at.hat ?? []) burst(t, 8000, 12000, 0.3, 0.015);
  return x;
}
// every `every` beats from beat `first`, at bpm, from `from` up to `to` seconds
const beats = (bpm: number, from: number, to: number, every = 1, first = 0) => {
  const out: number[] = [];
  for (let b = first; from + (b * 60) / bpm < to; b += every) out.push(from + (b * 60) / bpm);
  return out;
};
// four on the floor: a kick on every beat, a snare on 2 and 4, a hat between beats
const floor4 = (bpm: number, from: number, to: number): Hits =>
  ({ kick: beats(bpm, from, to), snare: beats(bpm, from, to, 2, 1), hat: beats(bpm, from, to, 1, 0.5) });
const join = (a: Hits, b: Hits): Hits => ({ kick: [...a.kick, ...b.kick], snare: [...a.snare, ...b.snare], hat: [...a.hat, ...b.hat] });
const mix = (a: Float32Array, b: Float32Array) => a.map((v, i) => v + b[i]);

// pushes x in pieces of `chunk` samples, calling after() after each
function feed(live: LiveAnalysis, x: Float32Array, chunk: number, after?: () => void) {
  for (let i = 0; i < x.length; i += chunk) { live.push(x.subarray(i, i + chunk)); after?.(); }
}
// the times in a with nothing in b within tol
const unmatched = (a: number[], b: number[], tol = 0.03) => a.filter((t) => !b.some((u) => Math.abs(u - t) <= tol));
const expectSame = (found: number[], truth: number[]) => {
  expect(unmatched(truth, found), 'missed').toEqual([]);
  expect(unmatched(found, truth), 'extra').toEqual([]);
};

const SR = 44100;
const kicks125 = beats(125, 0.1, 19.8);
const kickSong = sound(SR, 20, { kick: kicks125 });

test('kicks pushed in pieces of 128, 735 and 4096 samples: every kick found, none extra, the same for every size', () => {
  const found = [128, 735, 4096].map((chunk) => {
    const live = new LiveAnalysis(SR);
    feed(live, kickSong, chunk);
    expect(live.seconds).toBe(20);
    return live.timing().hits;
  });
  expectSame(found[0].kick, kicks125);
  expect(found[0].snare).toEqual([]); expect(found[0].hat).toEqual([]);
  expect(found[1]).toEqual(found[0]); expect(found[2]).toEqual(found[0]);
});

test.each([44100, 48000])('at %i: each band of four on the floor lands in its own list, each hit known within 60 ms and never moved', (sr) => {
  const truth = floor4(125, 0.1, 19.8);
  const live = new LiveAnalysis(sr), hits = live.timing().hits, seen: Hits = { kick: [], snare: [], hat: [] };
  let late = 0;
  feed(live, sound(sr, 20, truth), 128, () => {
    expect(live.timing().hits).toBe(hits);   // the same lists, grown in place
    for (const b of BANDS) while (seen[b].length < hits[b].length) {
      const t = hits[b][seen[b].length];
      seen[b].push(t); late = Math.max(late, live.seconds - t);
    }
  });
  for (const b of BANDS) { expectSame(hits[b], truth[b]); expect(hits[b]).toEqual(seen[b]); }
  expect(late).toBeLessThanOrEqual(0.06);
});

test('after 10 s of kicks at 125: the tempo, and every recent kick on a whole beat', () => {
  const live = new LiveAnalysis(SR);
  feed(live, kickSong, 2205, () => {   // 50 ms
    if (live.seconds < 10) return;
    const timing = live.timing();
    expect(Math.abs(timing.bpm - 125)).toBeLessThanOrEqual(0.5);
    for (const k of kicks125.filter((t) => t > live.seconds - 4 && t <= live.seconds)) {
      const b = beatPosition(k, timing);
      expect(Math.abs(b - Math.round(b))).toBeLessThan(0.08);
    }
  });
});

test.each([44100, 48000])('at %i: 10 s of silence, then of noise at -60 dBFS, give no hits and leave 120 bpm', (sr) => {
  const live = new LiveAnalysis(sr);
  live.push(new Float32Array(sr * 10));
  const noise = new Float32Array(sr * 10).map(() => 0.001 * Math.sqrt(3) * (2 * rnd() - 1));   // rms 0.001
  feed(live, noise, 735);
  expect(live.timing()).toEqual({ bpm: 120, firstBeat: 0, songOffset: 0, hits: { kick: [], snare: [], hat: [] } });
});

test('a passage at a tenth of the level after a loud one: its hits are found again within 10 s', () => {
  const loud = floor4(125, 0.1, 15), quiet = floor4(125, 0.1 + (32 * 60) / 125, 30);   // the beat goes on, from 15.46 s
  const live = new LiveAnalysis(SR);
  feed(live, mix(sound(SR, 30, loud), sound(SR, 30, quiet, 0.1)), 735);
  const { hits } = live.timing();
  for (const b of BANDS) {
    expect(unmatched(hits[b], join(loud, quiet)[b]), b).toEqual([]);
    expect(hits[b].filter((t) => t > 15.4 && t < 25.46).length, b).toBeGreaterThan(0);
  }
});

test('the tempo goes from 125 to 140 at 20 s: 140 by 32 s, and the beat number never runs back or leaps', () => {
  const live = new LiveAnalysis(SR);
  const song = sound(SR, 40, join(floor4(125, 0.1, 20), floor4(140, 20.02, 40)));
  let last = 0;   // the beat number at 0 s
  feed(live, song, 2205, () => {
    const timing = live.timing(), b = beatPosition(live.seconds, timing);
    expect(b, `at ${live.seconds}`).toBeGreaterThanOrEqual(last);
    expect(b - last, `at ${live.seconds}`).toBeLessThanOrEqual(1.5);
    if (live.seconds >= 32) expect(Math.abs(timing.bpm - 140), `at ${live.seconds}`).toBeLessThanOrEqual(1);
    last = b;
  });
});

test('the level rises on a loud pattern and falls within a second of silence', () => {
  const live = new LiveAnalysis(SR);
  let top = 0;
  feed(live, sound(SR, 5, floor4(125, 0.1, 5)), 735, () => { top = Math.max(top, live.level); });
  expect(top).toBeGreaterThan(0.2); expect(top).toBeLessThanOrEqual(1);
  feed(live, new Float32Array(SR), 735);
  expect(live.level).toBeLessThan(0.02);
});

// The beat number on the live clock, read every 10 ms; and at each estimate (6 s, then every 2 s), the grid before it and
// the grid after it read at the same moment. Either going back would make a beat count fall or a beat pulse fire twice.
test.each([
  ['four on the floor at 90', 44100, () => floor4(90, 0.13, 30)],
  ['four on the floor at 110', 48000, () => floor4(110, 0.29, 30)],
  ['four on the floor at 125', 44100, () => floor4(125, 0.1, 30)],
  ['four on the floor at 128', 48000, () => floor4(128, 0.41, 30)],
  ['four on the floor at 140', 44100, () => floor4(140, 0.07, 30)],
  ['four on the floor at 170', 48000, () => floor4(170, 0.22, 30)],
  ['125 then 140 at 20 s', 44100, () => join(floor4(125, 0.1, 20), floor4(140, 20.02, 40))],
  ['kicks alone at 125', 44100, () => ({ kick: beats(125, 0.1, 30), snare: [], hat: [] })],
] as const)('%s: the beat number never goes back, every 10 ms and across each estimate', (_, sr, at) => {
  const truth = at(), seconds = Math.ceil(Math.max(...truth.kick)), live = new LiveAnalysis(sr), chunk = sr / 100;
  let pushed = 0, last = 0, before = live.timing();
  feed(live, sound(sr, seconds, truth), chunk, () => {
    pushed += chunk;
    const t = live.seconds, now = live.timing(), b = beatPosition(t, now);
    expect(b, `at ${t}`).toBeGreaterThanOrEqual(last);
    if (pushed >= 6 * sr && pushed % (2 * sr) === 0) expect(b, `estimate at ${t}`).toBeGreaterThanOrEqual(beatPosition(t, before));
    before = now; last = b;
  });
});

test('a NaN or infinite sample counts as silence: it poisons neither the meter nor the hits', () => {
  const clean = sound(SR, 10, floor4(125, 0.1, 9.8)), bad = clean.slice(), zeroed = clean.slice();
  for (const [i, v] of [[3 * SR, NaN], [5 * SR + 7, Infinity], [7 * SR + 11, -Infinity]]) { bad[i] = v; zeroed[i] = 0; }
  const a = new LiveAnalysis(SR), b = new LiveAnalysis(SR);
  feed(a, bad, 735, () => expect(Number.isFinite(a.level)).toBe(true));
  feed(b, zeroed, 735);
  expect(a.timing()).toEqual(b.timing());
  expect(a.level).toBe(b.level);
});
