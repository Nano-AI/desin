import type { Hits } from '../model/types';

export interface Analysis { bpm: number; firstBeat: number; hits: Hits }

// shared with the live analysis (live.ts), so both hear a song the same way
export const N = 1024, HOP = 512;
export const BANDS = { kick: [40, 130], snare: [1500, 4500], hat: [7000, 16000] } as const;
export type Band = keyof typeof BANDS;

export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
        const a = i + k, b = a + len / 2;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  }
}

function pickHits(onset: Float64Array, sampleRate: number): number[] {
  const max = onset.reduce((m, v) => Math.max(m, v), 0);
  const out: number[] = [];
  for (let f = 0; f < onset.length; f++) {
    const v = onset[f];
    if (v <= 0 || v <= 0.1 * max) continue;
    let isMax = true;
    for (let k = Math.max(0, f - 3); k <= Math.min(onset.length - 1, f + 3); k++) if (onset[k] > v) isMax = false;
    if (!isMax) continue;
    let sum = 0, cnt = 0;
    for (let k = Math.max(0, f - 43); k < f; k++) { sum += onset[k]; cnt++; }
    if (v <= 1.5 * (cnt ? sum / cnt : 0)) continue;
    const t = (f * HOP + N / 2) / sampleRate;
    if (out.length && t - out[out.length - 1] < 0.08) {
      if (v > onset[Math.round((out[out.length - 1] * sampleRate - N / 2) / HOP)]) out[out.length - 1] = t;
    } else out.push(t);
  }
  return out;
}

// ponytail: runs on the main thread; move to a worker if a long song freezes the page.
export function analyse(samples: Float32Array, sampleRate: number): Analysis {
  const fallback: Analysis = { bpm: 120, firstBeat: 0, hits: { kick: [], snare: [], hat: [] } };
  if (samples.length < 2 * sampleRate) return fallback;

  const frames = Math.floor((samples.length - N) / HOP) + 1;
  const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  const bin = (hz: number) => Math.round((hz * N) / sampleRate);
  const onset: Record<Band, Float64Array> = { kick: new Float64Array(frames), snare: new Float64Array(frames), hat: new Float64Array(frames) };
  const prev = new Float64Array(N / 2);
  const flux = new Float64Array(frames);   // what rose, over every bin: the onset strength the tempo is found from
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < N; i++) { re[i] = samples[f * HOP + i] * hann[i]; im[i] = 0; }
    fft(re, im);
    const mag = (b: number) => Math.hypot(re[b], im[b]);
    for (const band of Object.keys(BANDS) as Band[]) {
      const [lo, hi] = BANDS[band];
      let rise = 0;
      for (let b = bin(lo); b <= Math.min(bin(hi), N / 2 - 1); b++) if (f > 0) rise += Math.max(0, mag(b) - prev[b]);
      onset[band][f] = rise;
    }
    for (let b = 0; b < N / 2; b++) {
      const m = mag(b);
      if (f > 0) flux[f] += Math.max(0, m - prev[b]);
      prev[b] = m;
    }
  }

  const hits: Hits = {
    kick: pickHits(onset.kick, sampleRate),
    snare: pickHits(onset.snare, sampleRate),
    hat: pickHits(onset.hat, sampleRate),
  };
  if (!hits.kick.length && !hits.snare.length && !hits.hat.length) return fallback;
  return { ...tempo(flux, onset.kick.map((v, i) => v + onset.snare[i]), sampleRate, samples.length / sampleRate), hits };
}

// The tempo and the first beat (seconds from the start of frame 0) of `seconds` of sound, from two series per frame:
// flux, what rose over every bin, and strength, what rose in the kick and snare bands. The live analysis calls it on
// the frames it keeps.
export function tempo(flux: Float64Array, strength: Float64Array, sampleRate: number, seconds: number): { bpm: number; firstBeat: number } {
  const frames = flux.length;
  // The tempo: the onset strength, less its average over the 33 frames (about 0.4 s) around each, autocorrelated; each
  // tempo from 60 to 200 scored by the autocorrelation one, two, four and eight beats on, the best taken. A beat's own
  // lag alone is not enough: a syncopated kick repeats more often at one and a half beats than at one, but the whole
  // pattern repeats at the bar and two bars.
  const frameSec = HOP / sampleRate;
  const o = flux.map((v, f) => {
    const lo = Math.max(0, f - 16), hi = Math.min(frames - 1, f + 16);
    let sum = 0;
    for (let k = lo; k <= hi; k++) sum += flux[k];
    return v - sum / (hi - lo + 1);
  });
  const longest = Math.ceil(8 / frameSec) + 2;   // eight beats at 60 bpm, and room for the reads below
  const r = new Float64Array(longest + 1);
  for (let lag = 0; lag <= longest; lag++) for (let i = lag; i < frames; i++) r[lag] += o[i] * o[i - lag];
  // an onset lands up to a frame early or late, so a peak is split between neighbouring lags: each read takes in both
  // sides, between whole lags in a straight line
  const near = (lag: number) => r[lag - 1] + r[lag] + r[lag + 1];
  const at = (lag: number) => { const i = Math.floor(lag), k = lag - i; return near(i) * (1 - k) + near(i + 1) * k; };
  let coarse = 120, best = -Infinity;
  for (let k = 600; k <= 2000; k++) {
    const p = 60 / (k / 10) / frameSec;
    const score = at(p) + at(2 * p) + at(4 * p) + at(8 * p);
    if (score > best) { best = score; coarse = k / 10; }
  }
  // Half or double the tempo fits a beat about as well, so one octave is kept to, 88 up to 176, which holds 90 and 174.
  // ponytail: a fixed octave, as a DJ program's default; a song at 80 reads as 160 and one at 180 as 90. A range of the
  // user's own if songs outside it are common.
  while (coarse < 88) coarse *= 2;
  while (coarse >= 176) coarse /= 2;

  // Refine at sub-hop resolution: scan bpm +-3% and every phase, scoring the mean of the kick's and snare's onsets per
  // grid point. The beat is where they land; hats fall as often between beats as on them, and a syncopated kick lands
  // off the beat more often than on it, where the snare does not. With neither, the coarse tempo stands.
  const centre = N / 2 / sampleRate;
  let pick = { bpm: coarse, firstBeat: 0, mean: 0 };
  for (let bpm = coarse * 0.97; bpm <= coarse * 1.03; bpm += 0.05) {
    const period = 60 / bpm;
    for (let off = 0; off < period; off += 0.002) {
      let sum = 0, n = 0;
      for (let t = off; t < seconds; t += period, n++) {
        // + 0 turns Math.round's -0 (just before the first frame) into 0: the same index, but a -0 sent V8 into a loop of
        // throwing away its fast code, about 0.1 s of it at a time
        const f = Math.round((t - centre) / frameSec) + 0;
        if (f >= 0 && f < frames) sum += strength[f];
      }
      if (sum / n > pick.mean) pick = { bpm, firstBeat: off, mean: sum / n };
    }
  }
  return { bpm: roundBpm(pick.bpm), firstBeat: Math.round(pick.firstBeat * 1000) / 1000 };
}

// a tempo within 0.15 of a whole number is that number (a 128 bpm beat is found at 127.92); others keep two decimals
export const roundBpm = (bpm: number): number =>
  Math.abs(bpm - Math.round(bpm)) <= 0.15 ? Math.round(bpm) : Math.round(bpm * 100) / 100;
