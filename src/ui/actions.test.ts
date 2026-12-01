import { beforeEach, expect, test } from 'vitest';
import { insert, loadSource, remove, say, seek, setDuration, setSlider, toggleRamp, usable } from './actions';
import { media } from './media';
import { lengthText, shouldCommit } from './Timeline';
import { clock, store } from './store';

beforeEach(() => store.reset());

test('RF1: a file that is not a video or picture changes nothing but the message', async () => {
  const before = store.get().project;
  const { sourceFile, video, image } = media;
  await loadSource(new File(['hi'], 'notes.txt', { type: 'text/plain' }));
  expect(store.get().message).toBe("that's not a video or picture");
  expect(store.get().project).toBe(before);
  expect(media.sourceFile).toBe(sourceFile); expect(media.video).toBe(video); expect(media.image).toBe(image);
});
test('a loaded element needs a picture and a length', () => {
  expect(usable(640, 360, 2)).toBe(true);
  expect(usable(0, 0, 2)).toBe(false);
  expect(usable(640, 360, 0)).toBe(false);
  expect(usable(640, 360, NaN)).toBe(false);
  expect(usable(0, 0)).toBe(false);
});
test('length shows one decimal', () => { expect(lengthText(12.236)).toBe('12.2'); expect(lengthText(10)).toBe('10'); });
test('seek keeps the playhead inside the project', () => {
  seek(-5); expect(clock.t).toBe(0);
  seek(1e9); expect(clock.t).toBe(store.get().project.duration);
});
test('RF3: length is clamped', () => {
  setDuration(0); expect(store.get().project.duration).toBe(0.1);
  setDuration(1e9); expect(store.get().project.duration).toBe(600);
});
test('store notifies subscribers', () => {
  let n = 0; const off = store.subscribe(() => n++);
  say('x'); off(); say(null);
  expect(n).toBe(1);
});
test('insert adds a node and selects it', () => {
  insert({ to: 'out', index: 0 }, 'ascii');
  const id = store.get().selected!;
  expect(store.get().project.nodes[id].type).toBe('ascii');
});
test('RF4: removing the selected node clears the selection', () => {
  insert({ to: 'out', index: 0 }, 'mix'); const mix = store.get().selected!;
  insert({ to: mix, index: 1 }, 'glitch'); const g = store.get().selected!;
  remove(mix);
  expect(store.get().selected).toBeNull();
  expect(store.get().project.nodes[g]).toBeUndefined();
});
test('toggleRamp turns a fixed slider into start/end and back', () => {
  insert({ to: 'out', index: 0 }, 'glitch'); const g = store.get().selected!;
  toggleRamp(g, 'amount');
  expect(store.get().project.nodes[g].params.amount.end).toBe(0.5);
  setSlider(g, 'amount', { end: 1 });
  expect(store.get().project.nodes[g].params.amount).toMatchObject({ start: 0.5, end: 1 });
  toggleRamp(g, 'amount');
  expect(store.get().project.nodes[g].params.amount.end).toBeNull();
});
test('an untouched length field does not commit', () => {
  expect(shouldCommit('12.2', 12.236)).toBe(false);
  expect(shouldCommit('12.3', 12.236)).toBe(true);
  expect(shouldCommit('', 12.236)).toBe(false);
});
