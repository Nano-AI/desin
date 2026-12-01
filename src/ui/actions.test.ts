import { beforeEach, expect, test } from 'vitest';
import { loadSource, say, seek, setDuration } from './actions';
import { clock, store } from './store';

beforeEach(() => store.reset());

test('RF1: a file that is not a video or picture changes nothing but the message', async () => {
  const before = store.get().project;
  await loadSource(new File(['hi'], 'notes.txt', { type: 'text/plain' }));
  expect(store.get().message).toBe("that's not a video or picture");
  expect(store.get().project).toBe(before);
});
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
