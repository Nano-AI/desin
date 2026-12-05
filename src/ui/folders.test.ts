import { expect, test } from 'vitest';
import { exportPath, inMedia, linkNames, linksTo, listed, nameProblem, namedAfterFolder, projectFile, resolveMedia } from './folders';

test('a project name is trimmed, 1 to 80 long, with no character a file system refuses, no dot or space at its ends, and new there', () => {
  expect(nameProblem('  Rose  ', [])).toBeNull();
  expect(nameProblem('x'.repeat(80), [])).toBeNull();
  for (const name of ['', '   ', 'x'.repeat(81)]) expect(nameProblem(name, []), name).toBe('length');
  for (const c of ['/', '\\', ':', '*', '?', '"', '<', '>', '|', '\u0000', '\u0007', '\t', '\u001f', '\u007f', '\u0085']) {
    expect(nameProblem(`a${c}b`, []), JSON.stringify(c)).toBe('character');
  }
  for (const name of ['.', '..', '.rose', 'rose.', 'rose .']) expect(nameProblem(name, []), name).toBe('dot');
  expect(nameProblem('Rose', ['rose', 'other'])).toBe('taken');   // without regard to case
  expect(nameProblem(' ROSE ', ['rose'])).toBe('taken');
  expect(nameProblem('rose 2', ['rose'])).toBeNull();
});

test('a project file is a folder project\'s only when named after the folder it is in', () => {
  expect(namedAfterFolder('/p/rose/rose.desin')).toBe(true);
  expect(namedAfterFolder('C:\\p\\rose\\rose.desin')).toBe(true);
  expect(namedAfterFolder('/p/rose/other.desin')).toBe(false);
  expect(namedAfterFolder('/p/rose/rose.json')).toBe(false);
  expect(namedAfterFolder('/rose.desin')).toBe(false);
  expect(projectFile('/p', 'rose')).toBe('/p/rose/rose.desin');
  expect(projectFile('C:\\p', 'rose')).toBe('C:\\p\\rose\\rose.desin');
});

test('a media path that is not absolute is inside the project\'s folder, with the folder\'s own separator', () => {
  expect(resolveMedia('/p/rose/rose.desin', 'media/clip.mp4')).toBe('/p/rose/media/clip.mp4');
  expect(resolveMedia('C:\\p\\rose\\rose.desin', 'media/clip 2.mp4')).toBe('C:\\p\\rose\\media\\clip 2.mp4');
  for (const path of ['/Users/me/clip.mp4', 'C:\\clips\\clip.mp4', 'D:/clips/clip.mp4', '\\\\server\\clip.mp4']) {
    expect(resolveMedia('/p/rose/rose.desin', path)).toBe(path);
  }
});

test('a file already in a folder project\'s media folder is named by its path inside the folder', () => {
  expect(inMedia('/p/rose/rose.desin', '/p/rose/media/clip.mp4')).toBe('media/clip.mp4');
  expect(inMedia('C:\\p\\rose\\rose.desin', 'C:\\p\\rose\\media\\clip.mp4')).toBe('media/clip.mp4');
  expect(inMedia('/p/rose/rose.desin', '/Movies/clip.mp4')).toBeNull();
  expect(inMedia('/p/rose/rose.desin', '/p/rose/media/old/clip.mp4')).toBeNull();
  expect(inMedia('/p/rose/rose.desin', '/p/other/media/clip.mp4')).toBeNull();
});

test('a link takes its file\'s name, else the next free one numbered before its extension; taken names come first, to be reused if the same file', () => {
  expect(linkNames('clip.mp4', [])).toEqual(['clip.mp4']);
  expect(linkNames('clip.mp4', ['clip.mp4', 'other.mp4'])).toEqual(['clip.mp4', 'clip 2.mp4']);
  // in any case, each taken name as it is spelt there
  expect(linkNames('clip.mp4', ['Clip.MP4', 'clip 2.mp4', 'clip 4.mp4'])).toEqual(['Clip.MP4', 'clip 2.mp4', 'clip 3.mp4']);
  expect(linkNames('a.tar.gz', ['a.tar.gz'])).toEqual(['a.tar.gz', 'a.tar 2.gz']);
  expect(linkNames('notes', ['notes'])).toEqual(['notes', 'notes 2']);
  expect(linkNames('.beat', ['.beat'])).toEqual(['.beat', '.beat 2']);
});

test('a folder project\'s media path is a link to a file of that name, numbered or not', () => {
  expect(linksTo('media/clip.mp4', 'clip.mp4')).toBe(true);
  expect(linksTo('media/clip 12.mp4', 'clip.mp4')).toBe(true);
  expect(linksTo('media/notes 2', 'notes')).toBe(true);
  expect(linksTo('media/Clip 2.MP4', 'clip.mp4')).toBe(true);
  for (const path of ['media/clip 2.mov', 'media/clipper.mp4', 'media/clip x.mp4', 'media/clip .mp4', 'media/other.mp4', 'clip.mp4', 'other/clip.mp4']) {
    expect(linksTo(path, 'clip.mp4'), path).toBe(false);
  }
  // only a file in media itself
  for (const [path, name] of [['media/a/b.mp4', 'a/b.mp4'], ['media/../b.mp4', '../b.mp4'], ['media/a\\b.mp4', 'a\\b.mp4']]) {
    expect(linksTo(path, name), path).toBe(false);
  }
});

test('a projects folder lists the folders found to hold a project, newest first; a tie by name', () => {
  expect(listed('/p', [{ name: 'a', changed: 1 }, { name: 'b', changed: null }, { name: 'd', changed: 3 }, { name: 'c', changed: 3 }])).toEqual([
    { name: 'c', path: '/p/c/c.desin', changed: 3 }, { name: 'd', path: '/p/d/d.desin', changed: 3 }, { name: 'a', path: '/p/a/a.desin', changed: 1 },
  ]);
});

test('a folder project exports and snapshots into its exports folder, under its name', () => {
  expect(exportPath('/p/rose/rose.desin', 'mp4')).toBe('/p/rose/exports/rose.mp4');
  expect(exportPath('C:\\p\\rose\\rose.desin', 'png')).toBe('C:\\p\\rose\\exports\\rose.png');
});
