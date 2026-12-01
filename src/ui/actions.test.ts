import { beforeEach, expect, test } from 'vitest';
import {
  add, addFrom, applyAnalysis, canWire, cancelExport, dropOnWire, offerFor, wire, exportVideo, insert, loadSource, place, remove, say, seek, setBpm, setCodeText, setDuration,
  setFirstBeat, setKeyList, setSlider, setSongOffset, tidyUp, toggleRamp, unwire, usable, openProject, restore, wireParam, wirePicture,
} from './actions';
import { MAX_NODES } from '../model/graph';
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

test('add puts an unconnected node on the canvas and selects it', () => {
  const id = add('kick', 40, 50);
  expect(store.get().selected).toBe(id);
  expect(store.get().project.nodes[id]).toMatchObject({ type: 'kick', x: 40, y: 50 });
});
test('wiring a number into an effect and unwiring it', () => {
  insert({ to: 'out', index: 0 }, 'glitch'); const g = store.get().selected!; const k = add('kick', 0, 0);
  wireParam(k, { node: g, param: 'amount' });
  expect(store.get().project.nodes[g].params.amount.from).toBe(k);
  unwire({ node: g, param: 'amount' });
  expect(store.get().project.nodes[g].params.amount.from).toBeNull();
});
test('a refused wire changes nothing', () => {
  insert({ to: 'out', index: 0 }, 'glitch'); const g = store.get().selected!; const before = store.get().project;
  wirePicture('out', { to: g, index: 0 }); wireParam(g, { node: g, param: 'amount' });
  expect(store.get().project).toBe(before);
});
test('RF4: removing the selected node clears the selection and its wires', () => {
  insert({ to: 'out', index: 0 }, 'glitch'); const g = store.get().selected!; const k = add('kick', 0, 0);
  wireParam(k, { node: g, param: 'amount' }); remove(k);
  expect(store.get().selected).toBeNull();
  expect(store.get().project.nodes[g].params.amount.from).toBeNull();
});
test('dropOnWire inserts an existing node into a wire', () => {
  insert({ to: 'out', index: 0 }, 'ascii'); const a = store.get().selected!; insert({ to: 'out', index: 0 }, 'glitch'); const g = store.get().selected!;
  dropOnWire(a, { to: 'out', index: 0 });
  expect(store.get().project.nodes.out.inputs).toEqual([a]); expect(store.get().project.nodes[a].inputs).toEqual([g]);
});
test('place, setCodeText, setKeyList and tidyUp go through the model', () => {
  const c = add('code', 0, 0); place(c, 300, 120); setCodeText(c, 'a + 1');
  expect(store.get().project.nodes[c]).toMatchObject({ x: 300, y: 120, code: 'a + 1' });
  const k = add('keys', 0, 0); setKeyList(k, [{ t: 0.9, v: 1 }, { t: 0.1, v: 0 }]);
  expect(store.get().project.nodes[k].keys).toEqual([{ t: 0.1, v: 0 }, { t: 0.9, v: 1 }]);
  tidyUp(); expect(store.get().project.nodes.source.x).toBeLessThan(store.get().project.nodes.out.x);
});
test('an action the model refuses leaves the store alone', () => {
  const id = add('time', 0, 0);
  while (Object.keys(store.get().project.nodes).length < MAX_NODES) add('time', 0, 0);
  const before = store.get();
  expect(add('kick', 0, 0)).toBe(''); insert({ to: 'out', index: 0 }, 'crt');
  remove('out'); place(id, NaN, 0); dropOnWire('out', { to: 'out', index: 0 });
  expect(store.get()).toBe(before);
});

// what a wire let go over empty canvas offers, and what picking from that offer builds
test('a picture output let go offers effects, and the new one takes it as its input', () => {
  const offer = offerFor({ from: 'source' });
  expect(offer).toContain('glitch'); expect(offer).toContain('mix');
  for (const t of ['fill', 'noise', 'kick', 'time', 'add'] as const) expect(offer, t).not.toContain(t);
  const id = addFrom('glitch', 10, 20, { from: 'source' });
  expect(store.get().selected).toBe(id);
  expect(store.get().project.nodes[id]).toMatchObject({ type: 'glitch', x: 10, y: 20, inputs: ['source'] });
  const before = store.get();
  expect(addFrom('kick', 0, 0, { from: 'source' })).toBe('');   // cannot take it: nothing is added
  expect(store.get()).toBe(before);
});
test('a number output let go offers whatever has a slider, and wires into its first one', () => {
  const k = add('kick', 0, 0);
  const offer = offerFor({ from: k });
  for (const t of ['glitch', 'ascii', 'fill', 'add', 'every'] as const) expect(offer, t).toContain(t);
  for (const t of ['time', 'progress', 'keys'] as const) expect(offer, t).not.toContain(t);
  const a = addFrom('ascii', 0, 0, { from: k });
  expect(store.get().project.nodes[a].params.size.from).toBe(k);
  const n = addFrom('add', 0, 0, { from: k });
  expect(store.get().project.nodes[n].params.a.from).toBe(k);
});
test('an input let go offers what can feed it, and the new node feeds it', () => {
  const offer = offerFor({ at: { to: 'out', index: 0 } });
  expect(offer).toContain('ascii'); expect(offer).toContain('noise');
  expect(offer).not.toContain('kick');
  const n = addFrom('noise', 0, 0, { at: { to: 'out', index: 0 } });
  expect(store.get().project.nodes.out.inputs).toEqual([n]);
  insert({ to: 'out', index: 0 }, 'glitch'); const g = store.get().selected!;
  const slider = offerFor({ at: { node: g, param: 'amount' } });
  expect(slider).toContain('kick'); expect(slider).toContain('noise');
  const k = addFrom('kick', 0, 0, { at: { node: g, param: 'amount' } });
  expect(store.get().project.nodes[g].params.amount.from).toBe(k);
  const c = add('code', 0, 0);
  expect(offerFor({ at: { node: c, param: 'a' } })).not.toContain('noise');   // a picture cannot drive a number node
  expect(offerFor()).toContain('fill');   // no wire: everything
});
test('canWire asks the model, wire makes either kind', () => {
  insert({ to: 'out', index: 0 }, 'glitch'); const g = store.get().selected!; const k = add('kick', 0, 0);
  expect(canWire(k, { node: g, param: 'amount' })).toBe(true);
  expect(canWire(k, { to: g, index: 0 })).toBe(false);
  expect(canWire(g, { node: g, param: 'amount' })).toBe(false);
  wire(k, { node: g, param: 'amount' }); wire('source', { to: 'out', index: 0 });
  expect(store.get().project.nodes[g].params.amount.from).toBe(k);
  expect(store.get().project.nodes.out.inputs).toEqual(['source']);
});
