import { beforeEach, expect, test } from 'vitest';
import {
  applyAnalysis, cancelExport, exportVideo, insert, loadSource, plug, remove, say, seek, setBpm, setDuration, setFirstBeat, setSlider,
  setSongOffset, toggleRamp, usable, openProject, restore,
} from './actions';
import { serialise } from '../model/file';
import { media, timing } from './media';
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
test('analysis sets tempo and hits', () => {
  applyAnalysis({ bpm: 128, firstBeat: 0.1, hits: { kick: [0.1], snare: [], hat: [] } }, 180);
  expect(store.get().project.bpm).toBe(128); expect(timing().hits.kick).toEqual([0.1]);
});
test('RF2: tempo and offsets are clamped and never NaN', () => {
  applyAnalysis({ bpm: 120, firstBeat: 0, hits: { kick: [], snare: [], hat: [] } }, 30);
  setBpm(NaN); expect(store.get().project.bpm).toBe(120);
  setBpm(5); expect(store.get().project.bpm).toBe(40);
  setBpm(999); expect(store.get().project.bpm).toBe(240);
  setSongOffset(-4); expect(store.get().project.songOffset).toBe(0);
  setSongOffset(1e6); expect(store.get().project.songOffset).toBeCloseTo(29.9);
  setFirstBeat(99); expect(store.get().project.firstBeat).toBeCloseTo(60 / 240);
});
test('plug adds a signal to a slider', () => {
  insert({ to: 'out', index: 0 }, 'glitch'); const g = store.get().selected!;
  plug('kick', g, 'amount');
  const [s] = store.get().project.nodes[g].params.amount.signals;
  expect(store.get().project.nodes[s].type).toBe('kick');
});
test('RF5: no WebCodecs gives a plain message', async () => {
  await exportVideo({ canExport: () => false, exportMp4: async () => { throw new Error('unreachable'); }, download() {} });
  expect(store.get().message).toBe('export needs a newer browser');
  expect(store.get().exporting).toBeNull();
});
test('RF5: cancelling leaves no download and no message', async () => {
  let downloaded = false;
  const run = exportVideo({
    canExport: () => true, download() { downloaded = true; },
    exportMp4: o => new Promise((_, reject) => o.signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError')))),
  });
  expect(store.get().exporting).not.toBeNull();
  cancelExport(); await run;
  expect(downloaded).toBe(false); expect(store.get().exporting).toBeNull(); expect(store.get().message).toBeNull();
});
test('a failed export says so and unlocks the interface', async () => {
  await exportVideo({ canExport: () => true, download() {}, exportMp4: async () => { throw new Error('boom'); } });
  expect(store.get().message).toBe("export didn't work"); expect(store.get().exporting).toBeNull();
});
test('reset forgets the song', () => {
  applyAnalysis({ bpm: 128, firstBeat: 0.1, hits: { kick: [0.1], snare: [], hat: [] } }, 180);
  store.reset();
  expect(media.songDuration).toBe(0); expect(timing().hits.kick).toEqual([]);
});

test('a bad project file leaves the current project alone', async () => {
  insert({ to: 'out', index: 0 }, 'crt'); const before = store.get().project;
  await openProject(new File(['{nope'], 'x.json', { type: 'application/json' }));
  expect(store.get().project).toBe(before);
  expect(store.get().message).toBe("that file isn't a desin project");
});
test('restore ignores unreadable autosaves', () => {
  const before = store.get().project;
  restore('{nope'); restore(null);
  expect(store.get().project).toBe(before);
});
test('opening a project replaces the graph and resets selection and playhead', async () => {
  insert({ to: 'out', index: 0 }, 'crt'); const saved = store.get().project;
  store.reset(); insert({ to: 'out', index: 0 }, 'glitch'); clock.t = 3;
  await openProject(new File([serialise(saved)], 'a.json'));
  expect(store.get().project).toEqual(saved);
  expect(store.get().selected).toBeNull(); expect(clock.t).toBe(0);
});
