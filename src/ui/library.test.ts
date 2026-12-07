import { expect, test, vi } from 'vitest';
import { browserBackend, grouped, idOf, isItem, kindOf, order, videoSets, type Item } from './library';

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
    s: { item: { ...item, id: 's', set: 'house' }, file }, t: { item: { ...item, id: 't', set: 7 }, file },
  });
  expect((await browserBackend.list()).map((i) => i.id)).toEqual([item.id, 'v', 's']);   // a set kept; a bad one skipped
  expect(await browserBackend.file(item.id)).toBe(file);
  for (const id of ['x', 'y', 'v', 'missing']) expect(await browserBackend.file(id), id).toBeNull();
  expect(isItem(item)).toBe(true);
  expect(isItem({ ...item, thumb: null })).toBe(true);
  for (const bad of [{ ...item, kind: 'constructor' }, { ...item, added: Infinity }, { ...item, thumb: 'javascript:x' }, { ...item, demo: true }])
    expect(isItem(bad), JSON.stringify(bad)).toBe(false);
});

test('an item may carry the set it was added in, a name of 1 to 80 characters; rows from before sets still read; a bad set is skipped', () => {
  const item: Item = { id: '1:a.mp4', name: 'a.mp4', kind: 'video', size: 1, added: 1, seconds: 2, thumb: null };
  expect(isItem(item)).toBe(true);                                // kept before sets: none
  expect(isItem({ ...item, set: 'house' })).toBe(true);
  expect(isItem({ ...item, set: 'x'.repeat(80) })).toBe(true);
  for (const set of ['', 'x'.repeat(81), 42, null, ['house'], { name: 'house' }]) expect(isItem({ ...item, set }), JSON.stringify(set)).toBe(false);
});

test('the drawer groups the items in no set first, then each set by name, each in the order given; shuffle offers the sets with a video', () => {
  const item = (id: string, set?: string, kind: Item['kind'] = 'video'): Item =>
    ({ id, name: id, kind, size: 1, added: 0, seconds: 0, thumb: null, ...(set === undefined ? {} : { set }) });
  const items = [item('h1', 'house'), item('a'), item('y1', 'hyperpop'), item('h2', 'house'), item('b', undefined, 'song'), item('s1', 'stills', 'picture')];
  expect(grouped(items).map((g) => [g.set, g.items.map((i) => i.id)])).toEqual([
    [null, ['a', 'b']], ['house', ['h1', 'h2']], ['hyperpop', ['y1']], ['stills', ['s1']],
  ]);
  expect(grouped(items.filter((i) => i.set)).map((g) => g.set)).toEqual(['house', 'hyperpop', 'stills']);   // no empty group
  expect(videoSets(items)).toEqual(['house', 'hyperpop']);       // pictures alone are not a set to shuffle from
});
