import type { Timing } from './types';

export function frameTimes(duration: number, fps: number): number[] {
  return Array.from({ length: Math.max(0, Math.round(duration * fps)) }, (_, i) => i / fps);
}

export function sourceTime(t: number, sourceDuration: number): number {
  return Number.isFinite(sourceDuration) && sourceDuration > 0 ? t % sourceDuration : 0;
}

// at most 10,000: past 2^53 beats a beat number no longer counts up, so the count, not the beat, ends the loop
export function beatTicks(duration: number, timing: Timing): number[] {
  if (!(Number.isFinite(timing.bpm) && timing.bpm > 0)) return [];
  const out: number[] = [];
  const spb = 60 / timing.bpm;
  const t0 = timing.firstBeat - timing.songOffset;   // project time of beat 0
  const first = t0 + Math.ceil((0 - t0) / spb - 1e-9) * spb;
  for (let i = 0; i < 10000 && first + i * spb <= duration + 1e-9; i++) out.push(first + i * spb);
  return out;
}
