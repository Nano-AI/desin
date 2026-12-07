import type { Hits, Timing } from '../model/types';
import { BANDS, fft, HOP, N, roundBpm, tempo, type Band } from './analyse';

const KEEP = 12;   // seconds of sound the tempo is estimated from
const NAMES = Object.keys(BANDS) as Band[];
// The least rise a hit can have, per band: about four times the most that white noise at -60 dBFS gives in ten minutes
// (0.13, 0.74 and 1.7), so hiss has to reach about -48 dBFS to make a hit, and silence makes none. A kick peaking at
// -21 dBFS still rises about 30, a hat at -30 dBFS about 40.
// ponytail: one floor for every room; hum or rumble louder than it makes kicks. A floor that follows the room's own
// quiet if that shows.
const FLOOR: Record<Band, number> = { kick: 0.5, snare: 3, hat: 6 };

// analyse() done as the sound arrives: hits per band, each known three hops (about 45 ms) after it sounds, and every 2 s
// a tempo and beat phase from analyse()'s tempo() on the last 12 s of hops. Times are seconds since the first sample.
export class LiveAnalysis {
  private readonly buf: Float32Array;      // the sound from sample `start` on, which the next hops read
  private start = 0;
  private len = 0;
  private hops = 0;                        // hops analysed so far
  private readonly keepHops: number;       // the hops analyse() makes of KEEP seconds
  private readonly flux: Float64Array;     // per hop from hop `first` on: what rose over every bin,
  private readonly strength: Float64Array; // and what rose in the kick and snare bands, as analyse() gives tempo()
  private first = 0;
  private readonly mag = new Float64Array(N / 2);
  private readonly hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  private readonly re = new Float64Array(N);
  private readonly im = new Float64Array(N);
  private readonly prev = new Float64Array(N / 2);
  private readonly bins = {} as Record<Band, [number, number]>;
  private readonly rises = {} as Record<Band, Float64Array>;   // each band's rise over the last 64 hops, by hop % 64
  private readonly peak: Record<Band, number> = { kick: 0, snare: 0, hat: 0 };
  private readonly peakFade: number;       // per hop: half in 10 s
  private readonly hits: Hits = { kick: [], snare: [], hat: [] };
  private loud = 0;
  private readonly loudFade: number;       // per sample: half in 0.1 s
  private bpm = 120;
  private firstBeat = 0;
  private target = 0;                      // where firstBeat is going; ahead of it only while a correction is absorbed
  private lastBpm = 0;                     // the last estimate's tempo; 0 before the first
  private nextEstimate: number;            // in samples

  constructor(private readonly sampleRate: number) {
    this.buf = new Float32Array(Math.round(6 * sampleRate) + N);
    this.keepHops = Math.floor((KEEP * sampleRate - N) / HOP) + 1;
    this.flux = new Float64Array(2 * this.keepHops);
    this.strength = new Float64Array(2 * this.keepHops);
    const bin = (hz: number) => Math.round((hz * N) / sampleRate);
    for (const band of NAMES) {
      this.bins[band] = [bin(BANDS[band][0]), Math.min(bin(BANDS[band][1]), N / 2 - 1)];
      this.rises[band] = new Float64Array(64);
    }
    this.peakFade = 0.5 ** (HOP / sampleRate / 10);
    this.loudFade = 0.5 ** (1 / (0.1 * sampleRate));
    this.nextEstimate = Math.round(6 * sampleRate);
  }

  get seconds(): number { return (this.start + this.len) / this.sampleRate; }
  // the loudest recent sample, halving every 0.1 s after it
  get level(): number { return Math.min(1, this.loud); }
  timing(): Timing { return { bpm: this.bpm, firstBeat: this.firstBeat, songOffset: 0, hits: this.hits }; }

  push(samples: Float32Array): void {
    // cut where an estimate is due, so the numbers are the same however the sound is chunked
    for (let i = 0; i < samples.length;) {
      const n = Math.min(samples.length - i, this.nextEstimate - this.start - this.len);
      this.take(samples.subarray(i, i + n));
      i += n;
      if (this.start + this.len === this.nextEstimate) {
        this.estimate();
        this.nextEstimate += Math.round(2 * this.sampleRate);
      }
    }
  }

  private take(x: Float32Array) {
    // full: drop the sound no hop needs any more, under N samples are left (push cuts at each estimate, so x is at most
    // 6 s and fits after them)
    if (this.len + x.length > this.buf.length) {
      const done = this.hops * HOP - this.start;
      this.buf.copyWithin(0, done, this.len);
      this.start += done;
      this.len -= done;
    }
    this.buf.set(x, this.len);
    for (let i = this.len; i < this.len + x.length; i++) {
      if (!Number.isFinite(this.buf[i])) this.buf[i] = 0;   // a NaN would stick in the meter and the peaks for good
      this.loud = Math.max(Math.abs(this.buf[i]), this.loud * this.loudFade);
    }
    this.len += x.length;
    // the grid runs a tenth slow until it has caught its target, so the beat number still rises, at 0.9 of its pace
    this.firstBeat = Math.min(this.target, this.firstBeat + (0.1 * x.length) / this.sampleRate);
    while (this.hops * HOP + N <= this.start + this.len) this.hop();
  }

  // the next window, as analyse() reads it: each band's rise over the hop before, and the rise over every bin
  private hop() {
    const f = this.hops++, at = f * HOP - this.start, { re, im, prev, mag } = this;
    for (let i = 0; i < N; i++) { re[i] = this.buf[at + i] * this.hann[i]; im[i] = 0; }
    fft(re, im);
    for (let b = 0; b < N / 2; b++) mag[b] = Math.hypot(re[b], im[b]);
    for (const band of NAMES) {
      let rise = 0;
      for (let b = this.bins[band][0]; b <= this.bins[band][1]; b++) if (f > 0) rise += Math.max(0, mag[b] - prev[b]);
      this.rises[band][f % 64] = rise;
      this.peak[band] = Math.max(rise, this.peak[band] * this.peakFade);
      if (f >= 3) this.pick(band, f - 3);
    }
    let flux = 0;
    for (let b = 0; b < N / 2; b++) if (f > 0) flux += Math.max(0, mag[b] - prev[b]);
    prev.set(mag);
    if (f - this.first === this.flux.length) {   // full: keep the last keepHops at the front
      const drop = this.flux.length - this.keepHops;
      this.flux.copyWithin(0, drop);
      this.strength.copyWithin(0, drop);
      this.first += drop;
    }
    this.flux[f - this.first] = flux;
    this.strength[f - this.first] = this.rises.kick[f % 64] + this.rises.snare[f % 64];
  }

  // analyse()'s rule for a hit at hop f, now that the three hops after it are in, with a fading peak for its song-wide
  // one and a floor for quiet sound
  private pick(band: Band, f: number) {
    const r = this.rises[band], v = r[f % 64];
    if (v <= FLOOR[band] || v <= 0.1 * this.peak[band]) return;
    for (let k = Math.max(0, f - 3); k <= f + 3; k++) if (r[k % 64] > v) return;
    let sum = 0;
    const from = Math.max(0, f - 43);
    for (let k = from; k < f; k++) sum += r[k % 64];
    if (f > from && v <= (1.5 * sum) / (f - from)) return;
    const t = (f * HOP + N / 2) / this.sampleRate, list = this.hits[band];
    // ponytail: within 0.08 s the first hit stays even when a stronger one follows (offline the stronger wins), as a hit
    // once given is never taken back; knowing which is stronger would cost another 0.08 s of delay.
    if (list.length && t - list[list.length - 1] < 0.08) return;
    list.push(t);
  }

  private estimate() {
    // the last KEEP seconds of hops, from hop f0. Offline the first frame's rise is 0 only because nothing came before
    // it; here the hop before f0 was heard, so f0's rise is a true one, and tempo() reads it as any other.
    const t = this.seconds, count = Math.min(this.hops, this.keepHops), f0 = this.hops - count;
    const from = (f0 * HOP) / this.sampleRate;
    if (!Object.values(this.hits).some((h) => h.length && h[h.length - 1] >= from)) return;   // silence: nothing to go on
    const window = (x: Float64Array) => x.subarray(f0 - this.first, this.hops - this.first);
    const a = tempo(window(this.flux), window(this.strength), this.sampleRate, ((count - 1) * HOP + N) / this.sampleRate);
    // the tempo moves when two estimates in a row agree and differ from it; the first is taken at once
    let bpm = this.bpm;
    if (!this.lastBpm) bpm = a.bpm;
    else if (Math.abs(a.bpm - this.lastBpm) <= 0.01 * this.lastBpm && Math.abs((a.bpm + this.lastBpm) / 2 - bpm) > 0.02 * bpm)
      bpm = roundBpm((a.bpm + this.lastBpm) / 2);
    this.lastBpm = a.bpm;
    // The phase follows every estimate: a grid on the estimated beat nearest now, numbered so the beat number now stays
    // nearly what it was. A grid ahead of the old one is taken at once. One up to a tenth of a beat behind (the usual
    // small correction) is not jumped to, as the beat number would go back: the grid holds the beat number where it is
    // (a microsecond on, so rounding cannot leave it a hair behind) and take() lets it fall back to the target slowly.
    // One further behind moves on to the next beat instead.
    const old = ((t - this.firstBeat) * this.bpm) / 60, e = 60 / a.bpm, p = 60 / bpm;
    const beat = from + a.firstBeat + Math.round((t - from - a.firstBeat) / e) * e;
    this.target = beat - Math.ceil(old - (t - beat) / p - 0.1) * p;
    this.firstBeat = ((t - this.target) * bpm) / 60 >= old ? this.target : t - old * p - 1e-6;
    this.bpm = bpm;
  }
}
