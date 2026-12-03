import { expect, test } from 'vitest';
import { idOf, kindOf, order, type Item } from './library';

test('a file is a video, a picture or a song by its type, or by its name when it has no type; anything else is none', () => {
  expect(kindOf({ name: 'a.mp4', type: 'video/mp4' })).toBe('video');
  expect(kindOf({ name: 'a.webm', type: '' })).toBe('video');
  expect(kindOf({ name: 'a.png', type: 'image/png' })).toBe('picture');
  expect(kindOf({ name: 'a.wav', type: 'audio/wav' })).toBe('song');
  expect(kindOf({ name: 'a.json', type: '' })).toBeNull();
  expect(kindOf({ name: 'a.json', type: 'application/json' })).toBeNull();
  expect(kindOf({ name: 'a.txt', type: 'text/plain' })).toBeNull();
  expect(kindOf({ name: 'a.txt', type: '' })).toBeNull();
  expect(kindOf({ name: 'a.mp4', type: 'constructor/x' })).toBeNull();   // a type is looked up, never an object's own keys
});

test('two files with the same name and size are the same item', () => {
  expect(idOf('a.mp4', 10)).toBe(idOf('a.mp4', 10));
  expect(idOf('a.mp4', 10)).not.toBe(idOf('a.mp4', 11));
  expect(idOf('a.mp4', 10)).not.toBe(idOf('b.mp4', 10));
});

test('the demo items come first, then the newest first', () => {
  const item = (id: string, added: number, demo = false): Item =>
    ({ id, name: id, kind: 'video', size: 1, added, seconds: 0, thumb: null, ...(demo ? { demo: true } : {}) });
  const items = [item('old', 1), item('demo video', 0, true), item('new', 3), item('demo song', 0, true), item('mid', 2)];
  expect(order(items).map((i) => i.id)).toEqual(['demo video', 'demo song', 'new', 'mid', 'old']);
  expect(items[0].id).toBe('old');   // the list given is left as it was
});
