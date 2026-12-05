import { expect, test } from 'vitest';
import { exportSize, mixSound, sliceChannel } from './exportMp4';

test('RF5: export size is capped, even and never enlarged', () => {
  expect(exportSize(3840, 2160)).toEqual([1920, 1080]);
  expect(exportSize(1080, 1920)).toEqual([1080, 1920]);
  expect(exportSize(641, 481)).toEqual([640, 480]);
  expect(exportSize(0, 0)).toEqual([1280, 720]);
});
test('song slices are padded with silence', () => {
  const data = Float32Array.from({ length: 10 }, (_, i) => i + 1);   // 10 samples at 10 Hz = 1 s
  expect(Array.from(sliceChannel(data, 10, 0.5, 1))).toEqual([6, 7, 8, 9, 10, 0, 0, 0, 0, 0]);
  expect(sliceChannel(data, 10, 0, 0).length).toBe(0);
});

// the sound slider's level every 1/100 s for `seconds`, from level(t)
const levels = (seconds: number, level: (t: number) => number) => Float32Array.from({ length: seconds * 100 + 1 }, (_, k) => level(k / 100));
const f32 = (...xs: number[]) => Array.from(Float32Array.from(xs));
const out = (chs: Float32Array[]) => chs.map((c) => Array.from(c));
// at 1 sample a second, sample i is at t = i
test("the video's sound at level 0 leaves the song untouched", () => {
  const song = [Float32Array.from([0.1, -0.2, 0.3]), Float32Array.from([0.4, 0.5, -0.6])];
  expect(out(mixSound(song, [Float32Array.from([0.9, 0.9, 0.9])], 1, 10, levels(3, () => 0), 3))).toEqual(out(song));
});
test("the video's sound is scaled by its level, read between the 1/100 s steps, and copied from mono into each channel", () => {
  const ramp = mixSound([new Float32Array(4), new Float32Array(4)], [Float32Array.from([0.5, 0.5, 0.5, 0.5])], 1, 10, levels(4, (t) => t / 4), 4);
  expect(out(ramp)).toEqual([f32(0, 0.125, 0.25, 0.375), f32(0, 0.125, 0.25, 0.375)]);
  // at 200 samples a second the second sample falls half way between two steps
  expect(out(mixSound(null, [Float32Array.from([1, 1])], 200, 10, Float32Array.from([0, 1]), 0.01))).toEqual([f32(0, 0.5)]);
});
test("the video's sound loops with the picture when the video is shorter than the project", () => {
  const sound = [Float32Array.from([0.1, 0.2, 0.3, 0.9])];   // its last second is past the video's 3 s
  expect(out(mixSound([new Float32Array(7)], sound, 1, 3, levels(7, () => 1), 7))).toEqual([f32(0.1, 0.2, 0.3, 0.1, 0.2, 0.3, 0.1)]);
});
test('the sum is kept within -1..1: untouched up to 0.8, bending toward 1 past it, never over', () => {
  const [mixed] = mixSound([Float32Array.from([0.8, -0.8, 0.2, 1])], [Float32Array.from([0.5, -0.5, 0.5, 1])], 1, 10, levels(4, () => 1), 4);
  expect(mixed[2]).toBeCloseTo(0.7, 6);
  expect(mixed[0]).toBeGreaterThan(0.99); expect(mixed[0]).toBeLessThan(1);
  expect(mixed[1]).toBe(-mixed[0]);
  expect(mixed[3]).toBeGreaterThan(mixed[0]); expect(mixed[3]).toBeLessThanOrEqual(1);
});
test("with no song the track is the video's sound alone, in its own channels", () => {
  const sound = [Float32Array.from([0.25, 0.5]), Float32Array.from([-0.25, -0.5])];
  expect(out(mixSound(null, sound, 1, 10, levels(2, () => 1), 2))).toEqual(out(sound));
});
