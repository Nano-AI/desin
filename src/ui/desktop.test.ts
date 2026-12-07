import { beforeEach, expect, test, vi } from 'vitest';
import {
  baseName, diskLibrary, filesIn, folderOf, isDesktop, isFolderProject, linkMedia, listProjects, makeProject, pathOf, readPath, readProjectsFolder, readRecent,
  remember, withExt, writeProjectsFolder,
} from './desktop';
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

// Folders on a disk: each path a folder (null) or a file (its modified time; `file`: the file a link at it leads to,
// which stat reports as that file); and what was made and what was linked, in order. Names are exact, as on Linux.
function folders(entries: Record<string, null | { changed: number; file?: string }>) {
  const made: string[] = [], linked: string[][] = [], inodes = new Map<string, number>();
  const at = (path: string) => (Object.hasOwn(entries, path) ? entries[path] : undefined);
  const inode = (file: string) => { if (!inodes.has(file)) inodes.set(file, inodes.size + 1); return inodes.get(file)!; };
  const fs = async () => ({
    readDir: async (dir: string) => {
      if (at(dir) !== null) throw new Error('not a folder');
      return Object.keys(entries).filter((p) => folderOf(p) === dir).map((p) => ({ name: baseName(p), isDirectory: entries[p] === null }));
    },
    stat: async (path: string) => {
      const e = at(path);
      if (e === undefined) throw new Error('missing');
      return { isFile: e !== null, isDirectory: e === null, mtime: e ? new Date(e.changed) : null, dev: 1, ino: inode(e?.file ?? path) };
    },
    mkdir: async (path: string) => {
      if (at(path) !== undefined || at(folderOf(path)) !== null) throw new Error('cannot make');
      entries[path] = null; made.push(path);
    },
  });
  const link = async (src: string, dst: string) => {
    if (at(dst) !== undefined) throw new Error('already there');
    entries[dst] = { changed: 0, file: src }; linked.push([src, dst]);
    return 'symlink';
  };
  return { fs, link, made, linked, entries };
}

test('the projects folder lists the folders holding a project named after them and a media folder, newest first', async () => {
  const { fs } = folders({
    '/p': null, '/p/rose': null, '/p/rose/rose.desin': { changed: 1 }, '/p/rose/media': null,
    '/p/tape': null, '/p/tape/tape.desin': { changed: 2 }, '/p/tape/media': null,
    '/p/bare': null, '/p/bare/bare.desin': { changed: 3 },                    // no media folder
    '/p/odd': null, '/p/odd/other.desin': { changed: 4 }, '/p/odd/media': null, // not named after its folder
    '/p/file.desin': { changed: 5 },                                          // not a folder
  });
  expect(await listProjects('/p', fs)).toEqual([
    { name: 'tape', path: '/p/tape/tape.desin', changed: 2 }, { name: 'rose', path: '/p/rose/rose.desin', changed: 1 },
  ]);
  expect(await isFolderProject('/p/rose/rose.desin', fs)).toBe(true);
  expect(await isFolderProject('/p/bare/bare.desin', fs)).toBe(false);
  expect(await isFolderProject('/p/odd/other.desin', fs)).toBe(false);
  expect(await isFolderProject('/elsewhere/x/x.desin', fs)).toBe(false);   // one that cannot be checked is not
});

test('a folder added to the library: every file in it and in the folders inside it, nothing outside it', async () => {
  const { fs } = folders({
    '/v': null, '/v/a.mp4': { changed: 0 }, '/v/notes.txt': { changed: 0 }, '/v/sub': null, '/v/sub/b.wav': { changed: 0 },
    '/v/sub/deeper': null, '/v/sub/deeper/c.png': { changed: 0 }, '/w': null, '/w/d.mp4': { changed: 0 },
  });
  expect((await filesIn('/v', fs)).sort()).toEqual(['/v/a.mp4', '/v/notes.txt', '/v/sub/b.wav', '/v/sub/deeper/c.png']);
});

test('a new project makes its folder, media and exports; a bad or taken name makes nothing', async () => {
  const { fs, made } = folders({ '/p': null, '/p/Rose': null });
  expect(await makeProject('/p', ' Tape ', fs)).toBeNull();
  expect(made).toEqual(['/p/Tape', '/p/Tape/media', '/p/Tape/exports']);
  expect(await makeProject('/p', 'rose', fs)).toBe('taken');
  expect(await makeProject('/p', 'a/b', fs)).toBe('character');
  expect(made).toHaveLength(3);
});

test('a file is linked into a folder project\'s media under its own name, and then read from there', async () => {
  const { fs, link, linked } = folders({ '/p/rose/media': null, '/m/clip.mp4': { changed: 0 } });
  const file = await readPath('/m/clip.mp4', disk({ '/m/clip.mp4': 'c' }));
  expect(await linkMedia(file, '/p/rose/rose.desin', fs, link)).toBe('media/clip.mp4');
  expect(linked).toEqual([['/m/clip.mp4', '/p/rose/media/clip.mp4']]);
  expect(pathOf(file)).toBe('/p/rose/media/clip.mp4');
  expect(await linkMedia(file, '/p/rose/rose.desin', fs, link)).toBe('media/clip.mp4');   // in place: not linked again
  expect(linked).toHaveLength(1);
});

test('a media name already taken is reused when it is the same file, else the link is numbered; nothing is replaced', async () => {
  const { fs, link, linked, entries } = folders({
    '/p/rose/media': null, '/m/clip.mp4': { changed: 0 }, '/n/clip.mp4': { changed: 0 }, '/o/clip.mp4': { changed: 0 },
    '/p/rose/media/Clip.mp4': { changed: 0, file: '/m/clip.mp4' },     // a link to /m/clip.mp4, spelt in another case
    '/p/rose/media/clip 2.mp4': { changed: 0, file: '/n/clip.mp4' },
  });
  const files = disk({ '/m/clip.mp4': 'm', '/n/clip.mp4': 'n', '/o/clip.mp4': 'o' });
  expect(await linkMedia(await readPath('/m/clip.mp4', files), '/p/rose/rose.desin', fs, link)).toBe('media/Clip.mp4');
  expect(await linkMedia(await readPath('/n/clip.mp4', files), '/p/rose/rose.desin', fs, link)).toBe('media/clip 2.mp4');
  expect(linked).toEqual([]);
  expect(await linkMedia(await readPath('/o/clip.mp4', files), '/p/rose/rose.desin', fs, link)).toBe('media/clip 3.mp4');
  expect(linked).toEqual([['/o/clip.mp4', '/p/rose/media/clip 3.mp4']]);
  // a link whose file has gone (stat fails through it) is not the same file: its name is stepped round
  entries['/p/rose/media/clip 2.mp4'] = { changed: 0, file: '/gone/clip.mp4' };
  const broken = async () => {
    const f = await fs();
    return { ...f, stat: async (p: string) => { if (p.endsWith('clip 2.mp4')) throw new Error('broken'); return f.stat(p); } };
  };
  expect(await linkMedia(await readPath('/n/clip.mp4', files), '/p/rose/rose.desin', broken, link)).toBe('media/clip 4.mp4');
});

test('the projects folder is kept in the app\'s storage; anything but a path reads as none', () => {
  expect(readProjectsFolder()).toBeNull();
  writeProjectsFolder('/Users/me/desin');
  expect(readProjectsFolder()).toBe('/Users/me/desin');
  localStorage.setItem('desin.projects', 'x'.repeat(4097));
  expect(readProjectsFolder()).toBeNull();
});

test('a file read from a link may take the name the project gives it', async () => {
  const file = await readPath('/p/rose/media/beat 2.wav', disk({ '/p/rose/media/beat 2.wav': 'b' }), 'beat.wav');
  expect([file.name, file.type, pathOf(file)]).toEqual(['beat.wav', 'audio/wav', '/p/rose/media/beat 2.wav']);
});
