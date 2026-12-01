import { beatPosition } from './params';
import type { Timing } from './types';

export function frameTimes(duration: number, fps: number): number[] {
  return Array.from({ length: Math.max(0, Math.round(duration * fps)) }, (_, i) => i / fps);
}

export function sourceTime(t: number, sourceDuration: number): number {
  return Number.isFinite(sourceDuration) && sourceDuration > 0 ? t % sourceDuration : 0;
}

export function beatTicks(duration: number, timing: Timing): number[] {
  if (!(Number.isFinite(timing.bpm) && timing.bpm > 0)) return [];
  const out: number[] = [];
  const spb = 60 / timing.bpm;
  const t0 = timing.firstBeat - timing.songOffset;   // project time of beat 0
  for (let k = Math.ceil((0 - t0) / spb - 1e-9); t0 + k * spb <= duration + 1e-9; k++) out.push(t0 + k * spb);
  return out;
}
