import { expect, test, vi } from 'vitest';
import { browserBackend, idOf, isItem, kindOf, order, type Item } from './library';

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

// IndexedDB in memory, enough for the library's store: its rows by key, each request done once its transaction completes
function memoryDb(rows: Record<string, unknown>): void {
  const db = {
    transaction() {
      const t: { oncomplete?: () => void; objectStore?: () => unknown } = {};
      const done = (result: unknown) => { setTimeout(() => t.oncomplete?.()); return { result }; };
      t.objectStore = () => ({ getAll: () => done(Object.values(rows)), get: (id: string) => done(rows[id]) });
      return t;
    },
  };
  vi.stubGlobal('indexedDB', { open() { const r: { result: unknown; onsuccess?: () => void } = { result: db }; setTimeout(() => r.onsuccess?.()); return r; } });
}
test('a stored row that is not a whole item, or holds no file, is skipped, never used or thrown on', async () => {
  const item: Item = { id: '1:a.mp4', name: 'a.mp4', kind: 'video', size: 1, added: 1, seconds: 2, thumb: 'data:image/jpeg,x' };
  const file = new File(['a'], 'a.mp4', { type: 'video/mp4' });
  memoryDb({
    [item.id]: { item, file }, x: null, y: { file }, z: { item: { ...item, id: 'z', name: 42 }, file },
    w: { item: { ...item, id: 'w', seconds: null }, file }, v: { item: { ...item, id: 'v' }, file: 'not a file' },
  });
  expect((await browserBackend.list()).map((i) => i.id)).toEqual([item.id, 'v']);
  expect(await browserBackend.file(item.id)).toBe(file);
  for (const id of ['x', 'y', 'v', 'missing']) expect(await browserBackend.file(id), id).toBeNull();
  expect(isItem(item)).toBe(true);
  expect(isItem({ ...item, thumb: null })).toBe(true);
  for (const bad of [{ ...item, kind: 'constructor' }, { ...item, added: Infinity }, { ...item, thumb: 'javascript:x' }, { ...item, demo: true }])
    expect(isItem(bad), JSON.stringify(bad)).toBe(false);
});
