import { expect, test } from 'vitest';
import { beatTicks, frameTimes, sourceTime } from './time';

const none = { kick: [], snare: [], hat: [] };
test('frame times', () => {
  const f = frameTimes(10, 30);
  expect(f.length).toBe(300); expect(f[0]).toBe(0); expect(f[299]).toBeCloseTo(299 / 30);
  expect(frameTimes(0, 30)).toEqual([]);
});
test('RF3: a short source loops and an image holds', () => {
  expect(sourceTime(7, 3)).toBeCloseTo(1);
  expect(sourceTime(7, 0)).toBe(0); expect(sourceTime(7, Infinity)).toBe(0); expect(sourceTime(7, NaN)).toBe(0);
});
test('beat ticks follow tempo, first beat and song offset', () => {
  expect(beatTicks(2, { bpm: 120, firstBeat: 0.25, songOffset: 0, hits: none }))
    .toEqual([0.25, 0.75, 1.25, 1.75].map((x) => expect.closeTo(x)));
  expect(beatTicks(2, { bpm: 0, firstBeat: 0, songOffset: 0, hits: none })).toEqual([]);
  expect(beatTicks(1, { bpm: 120, firstBeat: 0.25, songOffset: 0.5, hits: none }))
    .toEqual([0.25, 0.75].map((x) => expect.closeTo(x)));
});
test('beat ticks end for any finite input, at 10,000 at most', () => {
  expect(beatTicks(600, { bpm: 240, firstBeat: 0, songOffset: 1e17, hits: none }).length).toBeLessThanOrEqual(10000);
  expect(beatTicks(1e9, { bpm: 240, firstBeat: 0, songOffset: 0, hits: none })).toHaveLength(10000);
});
