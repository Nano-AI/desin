import { expect, test } from 'vitest';
import { exportSize, sliceChannel } from './exportMp4';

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
