import { beforeEach, expect, test } from 'vitest';
import {
  add, addFrom, applyAnalysis, canWire, cancelExport, dropOnWire, offerFor, wire, exportVideo, insert, loadSource, pictureFrom, place, remove,
  replacesSong, say, seek, select, setBpm, setCodeText, setDuration, setFirstBeat, setKeyList, setSlider, setSongOffset, shownParams, tidyUp,
  toggleRamp, unwire, usable, openProject, restore, wireParam, wirePicture,
} from './actions';
import { MAX_NODES } from '../model/graph';
import { serialise } from '../model/file';
import { media, timing } from './media';
import { rings, type Point } from './Picker';
import { format, snap } from './Slider';
import { clockText, lengthText, shouldCommit } from './Timeline';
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
test('an untouched number box does not commit', () => {
  expect(shouldCommit('12.2', lengthText(12.236))).toBe(false);
  expect(shouldCommit('12.3', lengthText(12.236))).toBe(true);
  expect(shouldCommit('', lengthText(12.236))).toBe(false);
  expect(shouldCommit('0.50', format(0.5, 0.01))).toBe(false);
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
test('a second export press while one is starting or running does nothing', async () => {
  let runs = 0;
  const deps = { canExport: () => true, download() {}, exportMp4: async () => { runs++; return { blob: new Blob([]), frames: 0 }; } };
  await Promise.all([exportVideo(deps), exportVideo(deps)]);
  expect(runs).toBe(1);
  await exportVideo(deps);   // and once it is done, it runs again
  expect(runs).toBe(2);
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
  // the picker still shows its tiles, disabled, rather than opening empty
  expect(offerFor({ from: 'source' })).toEqual(offerFor());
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
test('a slider shows whole steps as integers and finer steps with two decimals', () => {
  expect(format(12, 1)).toBe('12');
  expect(format(0.5, 0.01)).toBe('0.50');
});
test('a typed value is kept in its range and on its steps', () => {
  const amount = { min: 0, max: 1, step: 0.01 }, size = { min: 4, max: 48, step: 1 }, wide = { min: -1000, max: 1000, step: 0.01 };
  expect(snap(0.123, amount)).toBe(0.12); expect(snap(7, amount)).toBe(1); expect(snap(-2, amount)).toBe(0);
  expect(snap(12.6, size)).toBe(13); expect(snap(2, size)).toBe(4);
  expect(snap(0.12, wide)).toBe(0.12); expect(snap(-5000, wide)).toBe(-1000);
  expect(snap(0.4, { min: 0.25, max: 16, step: 0.25 })).toBe(0.5);
});
test('a code node shows the inputs its formula reads and the wired ones; a broken formula keeps the last shown', () => {
  const c = add('code', 0, 0);   // 'a'
  const shown = () => shownParams(store.get().project.nodes[c]).map((d) => d.name);
  expect(shown()).toEqual(['a']);
  setCodeText(c, 'sin(t * 3) * 0.5 + 0.5'); expect(shown()).toEqual([]);
  setCodeText(c, 'b + d'); expect(shown()).toEqual(['b', 'd']);
  setCodeText(c, 'b + d +'); expect(shown()).toEqual(['b', 'd']);   // while typing
  const k = add('kick', 0, 0); wire(k, { node: c, param: 'c' });
  expect(shown()).toEqual(['b', 'c', 'd']);                           // a wire never goes out of sight
  expect(shownParams(store.get().project.nodes[k]).map((d) => d.name)).toEqual(['decay']);
});
test('an opened project does not inherit the last formulas of the one before', async () => {
  const c = add('code', 0, 0); setCodeText(c, 'b');
  expect(shownParams(store.get().project.nodes[c]).map((d) => d.name)).toEqual(['b']);
  const p = store.get().project;
  await openProject(new File([serialise({ ...p, nodes: { ...p.nodes, [c]: { ...p.nodes[c], code: 'b +' } } })], 'x.json'));
  expect(shownParams(store.get().project.nodes[c]).map((d) => d.name)).toEqual([]);
});
// the picker's groups as the menu sees them: picture 10, make 4, music 5, time 5, logic 8
const GROUP_SIZES = [10, 4, 5, 5, 8];
const SIZE = 86;
const apart = (ps: Point[], why: string) => {
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++)
    expect(Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y), `${why}: ${i} and ${j}`).toBeGreaterThanOrEqual(SIZE - 1e-9);
};
const inside = (ps: Point[], box: { width: number; height: number }, why: string) => {
  for (const p of ps) {
    expect(p.x - SIZE / 2, why).toBeGreaterThanOrEqual(-1e-9); expect(p.x + SIZE / 2, why).toBeLessThanOrEqual(box.width + 1e-9);
    expect(p.y - SIZE / 2, why).toBeGreaterThanOrEqual(-1e-9); expect(p.y + SIZE / 2, why).toBeLessThanOrEqual(box.height + 1e-9);
  }
};
const cases: [number[], number | null][] = [[GROUP_SIZES, 0], [GROUP_SIZES, 4], [GROUP_SIZES, null], [[10], 0], [[5, 8], 1], [[4], 0]];
test('the menu keeps every item apart and inside the canvas, even from a corner', () => {
  const box = { width: 800, height: 600 };
  for (const at of [{ x: 0, y: 0 }, { x: 800, y: 600 }, { x: 800, y: 0 }, { x: 400, y: 300 }]) {
    for (const [sizes, open] of cases) {
      const { inner, outer } = rings(at, box, sizes, open);
      const why = `${sizes} open ${open} at ${at.x},${at.y}`;
      expect(inner, why).toHaveLength(sizes.length > 1 ? sizes.length : 0);
      expect(outer, why).toHaveLength(sizes.length === 1 ? sizes[0] : open === null ? 0 : sizes[open]);
      apart([...inner, ...outer], why); inside([...inner, ...outer], box, why);
    }
  }
});
test('on a short canvas the rings shrink to fit, and never overlap even when they cannot', () => {
  for (const box of [{ width: 800, height: 420 }, { width: 800, height: 390 }, { width: 800, height: 360 }, { width: 800, height: 200 }, { width: 300, height: 300 }]) {
    for (const [sizes, open] of cases) {
      const { inner, outer } = rings({ x: 400, y: 0 }, box, sizes, open);
      apart([...inner, ...outer], `${box.width}x${box.height} ${sizes} open ${open}`);
    }
  }
  const box = { width: 800, height: 420 };   // too short for the full menu, tall enough for a smaller one
  const { inner, outer } = rings({ x: 400, y: 0 }, box, GROUP_SIZES, 4);
  inside([...inner, ...outer], box, 'shrunk');
});
test('the clock reads position / length', () => {
  expect(clockText(4, 12.2)).toBe('0:04 / 0:12');
});
test('a video sound replaces no song or a video sound, never a song the user dropped', () => {
  expect(replacesSong('video', null)).toBe(true);
  expect(replacesSong('video', 'video')).toBe(true);    // the next video's sound replaces the last video's
  expect(replacesSong('video', 'user')).toBe(false);    // a dropped song is kept
});
test('a song the user chose wins over a video sound, whichever finishes first', () => {
  expect(replacesSong('user', 'video')).toBe(true);     // the video's sound came first: the song replaces it
  expect(replacesSong('video', 'user')).toBe(false);    // the song came first: the video's sound, finishing later, is dropped
  expect(replacesSong('user', 'user')).toBe(true);
});
test('effect tiles start from the loose wire\'s picture, else the selected picture, else the video', () => {
  expect(pictureFrom()).toBe('source');
  insert({ to: 'out', index: 0 }, 'glitch'); const g = store.get().selected!;
  expect(pictureFrom()).toBe(g);
  const c = add('crt', 0, 0);
  expect(pictureFrom({ from: g })).toBe(g);
  select('out'); expect(pictureFrom()).toBe('source');   // out feeds nothing
  const k = add('kick', 0, 0);
  expect(pictureFrom({ from: k })).toBe('source');
  select(c); expect(pictureFrom({ at: { to: 'out', index: 0 } })).toBe(c);
});
test('a card dropped on a wire over another card makes room, in one store update', () => {
  insert({ to: 'out', index: 0 }, 'glitch'); const g = store.get().selected!;   // source 0, glitch 130, out 260
  const c = add('crt', 0, 300); place(c, 150, 0);                               // over the glitch and the out
  let updates = 0; const off = store.subscribe(() => updates++);
  dropOnWire(c, { to: 'out', index: 0 });
  off();
  const xs = (ids: string[]) => ids.map((id) => store.get().project.nodes[id].x);
  expect(xs(['source', g, c, 'out'])).toEqual([0, 130, 150, 500]);
  expect(store.get().project.nodes.out.inputs).toEqual([c]);
  expect(updates).toBe(1);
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
