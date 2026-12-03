import { beforeEach, expect, test, vi } from 'vitest';
import { baseName, diskLibrary, folderOf, isDesktop, readPath, readRecent, remember, withExt } from './desktop';
import { extensions, kindOf, typeOf, type Item } from './library';

// the app's storage, in memory
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
});

test('a path opened again goes to the front of the recent list, once; the ninth drops the oldest', () => {
  expect(remember(['/a.desin', '/b.desin', '/c.desin'], '/b.desin')).toEqual(['/b.desin', '/a.desin', '/c.desin']);
  const eight = Array.from({ length: 8 }, (_, i) => `/${i}.desin`);
  expect(remember(eight, '/new.desin')).toEqual(['/new.desin', ...eight.slice(0, 7)]);
});
test('a recent list that is not a list of paths reads as none', () => {
  localStorage.setItem('desin.recent', '{"x":1}');
  expect(readRecent()).toEqual([]);
  localStorage.setItem('desin.recent', JSON.stringify(['/a.desin', 3, 'x'.repeat(4097)]));
  expect(readRecent()).toEqual(['/a.desin']);
});
test('a path\'s file name and folder; a name given another extension', () => {
  expect(baseName('/Users/me/Movies/rose.desin')).toBe('rose.desin');
  expect(folderOf('/Users/me/Movies/rose.desin')).toBe('/Users/me/Movies');
  expect(folderOf('/rose.desin')).toBe('/');
  expect(baseName('C:\\clips\\rose.mp4')).toBe('rose.mp4');
  expect(withExt('/Users/me/rose.desin', 'mp4')).toBe('/Users/me/rose.mp4');
  expect(withExt('Untitled', 'desin')).toBe('Untitled.desin');
  expect(withExt('/a.b/rose', 'png')).toBe('/a.b/rose.png');
  expect(withExt('a.tar.gz', 'png')).toBe('a.tar.png');
});
test('a file read from disk is typed by its extension, as a browser types a dropped file', () => {
  expect(typeOf('/a/clip.MOV')).toBe('video/quicktime');
  expect(typeOf('/a/beat.wav')).toBe('audio/wav');
  expect(typeOf('/a/p.desin')).toBe('');
  expect(typeOf('/a.mp4/readme')).toBe('');
  expect(typeOf('/a/x.constructor')).toBe('');   // looked up, never an object's own keys
  expect(typeOf('mp4')).toBe('');                 // a name with no extension
  // one table: what the dialogs offer is what the library takes, by kind
  expect(extensions('song').every((e) => kindOf({ name: `a.${e}`, type: '' }) === 'song')).toBe(true);
  expect(extensions('video', 'picture')).toEqual(expect.arrayContaining(['mp4', 'mov', 'webm', 'png', 'jpg']));
  expect(extensions('video', 'picture', 'song')).toHaveLength(18);
});

// a disk holding `files`, each path with its bytes
const disk = (files: Record<string, string>) => async () => ({
  exists: async (path: string) => Object.hasOwn(files, path),
  readFile: async (path: string) => {
    if (!Object.hasOwn(files, path)) throw new Error('missing');
    return new TextEncoder().encode(files[path]);
  },
});
const item = (name: string, added = 1): Item => ({ id: `1:${name}`, name, kind: 'video', size: 1, added, seconds: 0, thumb: null });

test('the desktop library keeps a file read from disk where it is, and drops it from the list once it has gone', async () => {
  const files: Record<string, string> = { '/m/a.mp4': 'a', '/m/b.mp4': 'b' };
  const lib = diskLibrary(disk(files));
  for (const name of ['a.mp4', 'b.mp4']) await lib.put(item(name), await readPath(`/m/${name}`, disk(files)));
  expect((await lib.list()).map((i) => [i.name, (i as Item & { path: string }).path])).toEqual([['a.mp4', '/m/a.mp4'], ['b.mp4', '/m/b.mp4']]);
  const file = await lib.file('1:b.mp4');
  expect([file?.name, file?.type, await file?.text()]).toEqual(['b.mp4', 'video/mp4', 'b']);
  delete files['/m/a.mp4'];
  expect((await lib.list()).map((i) => i.name)).toEqual(['b.mp4']);
  expect(JSON.parse(localStorage.getItem('desin.library')!).map((i: Item) => i.name)).toEqual(['b.mp4']);   // and stays dropped
  await lib.remove('1:b.mp4');
  expect(await lib.list()).toEqual([]);
  expect(await lib.file('1:b.mp4')).toBeNull();
});
test('the desktop library refuses a file whose path it does not know', async () => {
  const lib = diskLibrary(disk({}));
  await expect(lib.put(item('a.mp4'), new File(['a'], 'a.mp4'))).rejects.toThrow();
  expect(await lib.list()).toEqual([]);
});
test('the desktop code is a build-time choice: a test (or a web build) is not the desktop app', () => {
  expect(import.meta.env.TAURI_ENV_PLATFORM).toBeUndefined();
  expect(isDesktop).toBe(false);
});
test('an item whose file cannot be checked (its access lost) is hidden but kept; only one that has gone is dropped', async () => {
  const files: Record<string, string> = { '/m/a.mp4': 'a', '/m/b.mp4': 'b' };
  const lib = diskLibrary(disk(files));
  for (const name of ['a.mp4', 'b.mp4']) await lib.put(item(name), await readPath(`/m/${name}`, disk(files)));
  delete files['/m/b.mp4'];
  const lost = async () => ({ ...(await disk(files)()), exists: async (path: string) => {
    if (path === '/m/a.mp4') throw new Error('forbidden path');
    return Object.hasOwn(files, path);
  } });
  expect(await diskLibrary(lost).list()).toEqual([]);
  expect(JSON.parse(localStorage.getItem('desin.library')!).map((i: Item) => i.name)).toEqual(['a.mp4']);
  expect((await lib.list()).map((i) => i.name)).toEqual(['a.mp4']);   // and back once it can be checked
});
test('a desktop library row that is not a whole item is skipped, never used or thrown on', async () => {
  const good = { ...item('a.mp4'), path: '/m/a.mp4' };
  const bad = [null, 'x', { ...good, id: '1:b', name: 42 }, { ...good, id: '1:c', kind: 'virus' }, { ...good, id: '1:d', size: '1' },
    { ...good, id: '1:e', thumb: 'https://example.com/x.png' }, { ...good, id: '1:f', demo: true }, { ...good, id: '1:g', path: 7 }];
  localStorage.setItem('desin.library', JSON.stringify([...bad, good]));
  const lib = diskLibrary(disk({ '/m/a.mp4': 'a' }));
  expect((await lib.list()).map((i) => i.id)).toEqual([good.id]);
  for (const id of ['1:b', '1:c', '1:d', '1:e', '1:f', '1:g']) expect(await lib.file(id), id).toBeNull();
});
