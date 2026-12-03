import type { Hits } from '../model/types';

export interface Analysis { bpm: number; firstBeat: number; hits: Hits }

const N = 1024, HOP = 512;
const BANDS = { kick: [40, 130], snare: [1500, 4500], hat: [7000, 16000] } as const;
type Band = keyof typeof BANDS;

function fft(re: Float64Array, im: Float64Array) {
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
    for (let b = 0; b < N / 2; b++) prev[b] = mag(b);
  }

  const hits: Hits = {
    kick: pickHits(onset.kick, sampleRate),
    snare: pickHits(onset.snare, sampleRate),
    hat: pickHits(onset.hat, sampleRate),
  };
  if (!hits.kick.length && !hits.snare.length && !hits.hat.length) return fallback;

  const strength = hits.kick.length >= 4 ? onset.kick : onset.kick.map((v, i) => v + onset.snare[i] + onset.hat[i]);
  const frameSec = HOP / sampleRate;
  let bestLag = 0, best = -1;
  for (let lag = Math.ceil(60 / 180 / frameSec); lag <= Math.floor(60 / 70 / frameSec); lag++) {
    let s = 0;
    for (let i = lag; i < frames; i++) s += strength[i] * strength[i - lag];
    if (s > best) { best = s; bestLag = lag; }
  }
  if (!bestLag) return { ...fallback, hits };

  // Refine at sub-hop resolution: scan bpm +-3% and every phase, scoring mean strength per grid point.
  // The half lag (double tempo) is also tried, since an integer lag can fit an octave below better.
  const centre = N / 2 / sampleRate, seconds = samples.length / sampleRate;
  const refine = (coarseBpm: number) => {
    let top = { bpm: coarseBpm, firstBeat: 0, mean: -1 };
    for (let bpm = coarseBpm * 0.97; bpm <= coarseBpm * 1.03; bpm += 0.05) {
      const period = 60 / bpm;
      for (let off = 0; off < period; off += 0.002) {
        let sum = 0, n = 0;
        for (let t = off; t < seconds; t += period, n++) {
          const f = Math.round((t - centre) / frameSec);
          if (f >= 0 && f < frames) sum += strength[f];
        }
        if (sum / n > top.mean) top = { bpm, firstBeat: off, mean: sum / n };
      }
    }
    return top;
  };
  let pick = refine(60 / (bestLag * frameSec));
  if (bestLag / 2 >= 60 / 180 / frameSec) {
    const dbl = refine(120 / (bestLag * frameSec));
    if (dbl.mean > pick.mean * 0.75) pick = dbl;
  }
  return { bpm: roundBpm(pick.bpm), firstBeat: Math.round(pick.firstBeat * 1000) / 1000, hits };
}

// a tempo within 0.15 of a whole number is that number (a 128 bpm beat is found at 127.92); others keep two decimals
export const roundBpm = (bpm: number): number =>
  Math.abs(bpm - Math.round(bpm)) <= 0.15 ? Math.round(bpm) : Math.round(bpm * 100) / 100;
