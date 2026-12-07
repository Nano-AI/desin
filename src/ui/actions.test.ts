import { beforeEach, expect, test, vi } from 'vitest';
import {
  add, addFrom, addVariable, applyAnalysis, canWire, cancelExport, dropOnWire, offerFor, wire, exportVideo, loadSource, pictureFrom, place,
  remove, removeVariable, renameVariable, replacesSong, say, seek, select, setBpm, setCodeText, setDuration, setFirstBeat, setKeyList,
  setSlider, setSongOffset, setTemplate, shownParams, tidyUp,
  toggleRamp, unwire, openProject, restore, undo, redo, newProject, sortDrop, missingSong, stillSize,
  wireOptions, disconnectNode, hasOwnUndo, insertWord, DEMO, demoWanted, start, lengthOnLoad, hint, spacePlays, scrub, snap, searchNodes,
  wireTargets, addToLibrary, removeFromLibrary, relink, openMedia, useFromLibrary, saveProject, dragItem, dropItem, windowDrag,
  openDroppedPaths, loadSong, OFFER, videoSound, setSliderFormula, foldCode, canFold, pullFormula,
  addFrame, moveFrame, removeFrame, renameFrame, resizeFrame, startLive, stopLive, setShuffle, toggleShuffle, addFolder, fFills, openDropped, setShuffleSet, removeSet,
} from './actions';
import type { Input, Listening, NotListening } from '../audio/capture';
import { LiveAnalysis } from '../audio/live';
import { frameAround } from '../model/layout';
import { chooseProjectsFolder, newFolderProject } from './actions';
import { readPath } from './desktop';
import { pathOf } from './desktop';
import type { FolderProject } from './folders';
import { StartDialog } from './StartDialog';
import { idOf, setBackend, type Backend, type Item, type Kind } from './library';
import { PATHS } from './icons';
import { GROUP, HINT } from './words';
import { compile, MAX_CODE } from '../model/expr';
import { SCRIPT_WORDS } from './CodeEditor';
import { createProject, MAX_NODES, needsVideo } from '../model/graph';
import { drivesOf, numberValue } from '../model/params';
import { serialise } from '../model/file';
import { EFFECTS, REGISTRY } from '../model/registry';
import { PACK } from '../effects';
import { TEMPLATES } from '../model/templates';
import type { NodeId, NodeType, PictureType, Project, Timing } from '../model/types';
import { followLive, lampLit, media, quietFrom, timing, usable, watchQuiet } from './media';
import { followShuffle, startAt, type Clip } from './shuffle';
import { sourceTime } from '../model/time';
import { GROUPS, movedFrom, rings, type Point } from './Picker';
import { curve } from './Plot';
import { format, Slider } from './Slider';
import { boxShown, Knob } from './Knobs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { clockText, lengthText, shouldCommit } from './Timeline';
import { clock, history, store } from './store';

// The desktop app, where a test turns it on: its save dialog (answering `answer`), its writes and its window title are
// recorded here, a write waiting for `held` where a test gives one; reading a file by path is the real code, over a stub disk.
const desktop = vi.hoisted(() => ({
  on: false, title: null as string | null, asked: [] as string[], answer: null as string | null, written: [] as string[][], held: null as Promise<void> | null,
  ...folders(),
}));
// Project folders: the files on disk by path, which a project reads its media from (the real readPath, given no disk of
// its own); the paths of the project files that are folder projects'; the names in the projects folder; and what was
// made, linked, titled a folder project, kept as the projects folder and listed in it. A folder dialog answers `answer`.
function folders() {
  return {
    files: {} as Record<string, string>, folders: [] as string[], taken: [] as string[], made: [] as string[], linked: [] as string[][],
    linkFails: false, titledFolder: false, kept: null as string | null, listing: {} as Record<string, FolderProject[]>,
  };
}
vi.mock('./desktop', async (importOriginal) => {
  const real = await importOriginal<typeof import('./desktop')>();
  const { join, nameProblem } = await import('./folders');
  const disk = async () => ({
    exists: async (path: string) => Object.hasOwn(desktop.files, path),
    readFile: async (path: string) => {
      if (!Object.hasOwn(desktop.files, path)) throw new Error('missing');
      return new TextEncoder().encode(desktop.files[path]);
    },
  });
  return {
    ...real,
    get isDesktop() { return desktop.on; },
    pickSave: async (path: string) => { desktop.asked.push(path); return desktop.answer; },
    writePath: async (path: string, blob: Blob) => { await desktop.held; desktop.written.push([path, await blob.text()]); },
    setTitle: async (path: string | null, folder = false) => { desktop.title = path; desktop.titledFolder = folder; },
    writeRecent: () => {},
    readPath: (path: string, fs?: Parameters<typeof real.readPath>[1], name?: string) => real.readPath(path, fs ?? disk, name),
    isFolderProject: async (path: string) => desktop.folders.includes(path),
    makeProject: async (folder: string, name: string) => {
      const problem = nameProblem(name, desktop.taken);
      if (!problem) desktop.made.push(join(folder, name.trim()));
      return problem;
    },
    linkMedia: async (file: File, project: string) => {
      if (desktop.linkFails) throw new Error('not allowed');
      desktop.linked.push([real.pathOf(file)!, project]);
      return `media/${file.name}`;
    },
    pickFolder: async () => desktop.answer,
    filesIn: async (folder: string) => Object.keys(desktop.files).filter((p) => p.startsWith(`${folder}/`)),
    writeProjectsFolder: (path: string) => { desktop.kept = path; },
    listProjects: async (folder: string) => desktop.listing[folder] ?? [],
  };
});

// The media library in memory, as IndexedDB is not in node; `put` rejects when the browser's space is used up.
function memory(full = false): Backend {
  const kept = new Map<string, { item: Item; file: File }>();
  return {
    list: async () => [...kept.values()].map((r) => r.item),
    put: async (item, file) => { if (full) throw new DOMException('', 'QuotaExceededError'); kept.set(item.id, { item, file }); },
    file: async (id) => kept.get(id)?.file ?? null,
    remove: async (id) => { kept.delete(id); },
  };
}

// reset keeps the video, as the app does; no test here loads one for real. Nor the demo, unless a test says so: a new
// or opened project with no video asks for it, and this fetch never answers, so nothing changes after a test. The
// library starts empty.
beforeEach(() => {
  stopLive(); setShuffle(0); setShuffleSet(null); store.reset(); Object.assign(media, { sourceFile: null, video: null, clip: null });
  vi.unstubAllGlobals(); vi.stubGlobal('fetch', () => new Promise(() => {}));
  setBackend(memory());
  Object.assign(desktop, { on: false, title: null, asked: [], answer: null, written: [], held: null, ...folders() });
});

// a song decoded, as a browser would: three seconds of silence
function decodesSongs() {
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData() {
      return { length: 3 * 44100, numberOfChannels: 1, sampleRate: 44100, duration: 3, getChannelData: () => new Float32Array(3 * 44100) };
    }
  });
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => f());
  vi.stubGlobal('Audio', class { src = ''; pause() {} });
}

// a new picture node on the wire into out, selected
function onOut(type: PictureType): NodeId {
  const id = addFrom(type, 130, 0, { from: store.get().project.nodes.out.inputs[0]! });
  wire(id, { to: 'out', index: 0 });
  return id;
}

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
test('toggleRamp turns a fixed slider into start/end and back', () => {
  const g = onOut('glitch');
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
  applyAnalysis({ bpm: 128, firstBeat: 0.1, hits: { kick: [0.1], snare: [], hat: [] } }, 180, 'song.mp3');
  expect(store.get().project.bpm).toBe(128); expect(timing().hits.kick).toEqual([0.1]);
});
test('RF2: tempo and offsets are clamped and never NaN', () => {
  applyAnalysis({ bpm: 120, firstBeat: 0, hits: { kick: [], snare: [], hat: [] } }, 30, 'song.mp3');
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
test("the video's own sound is decoded for the export only when its slider can be above 0 and the song is not that sound", async () => {
  const rates: number[] = [], sound = { sampleRate: 1 };
  let fails = false;
  vi.stubGlobal('OfflineAudioContext', class {
    constructor(_channels: number, _length: number, rate: number) { rates.push(rate); }
    async decodeAudioData() { if (fails) throw new Error('no sound'); return sound; }
  });
  Object.assign(media, { sourceFile: new File(['x'], 'v.mp4'), video: {} });
  expect(videoSound()).toBeNull();                                   // the slider at 0: nothing decoded
  setSlider('source', 'sound', { start: 0.5 });
  expect(await videoSound()).toBe(sound);                            // no song: at 48000
  Object.assign(media, { songBuffer: { sampleRate: 44100 }, songFrom: 'user' });
  expect(await videoSound()).toBe(sound);                            // at the song's rate
  expect(rates).toEqual([48000, 44100]);
  media.songFrom = 'video';
  expect(videoSound()).toBeNull();                                   // the song is that sound already
  media.songFrom = 'user'; fails = true;
  expect(await videoSound()).toBeNull();                             // a video with no sound
  setSlider('source', 'sound', { start: 0, end: 0.3 });
  expect(videoSound()).not.toBeNull();                               // ramped up
  setSlider('source', 'sound', { end: 0 });
  expect(videoSound()).toBeNull();
  wire(add('kick', 0, 0), { node: 'source', param: 'sound' });
  expect(videoSound()).not.toBeNull();                               // wired
  setSliderFormula('source', 'sound', 'kick');
  expect(videoSound()).not.toBeNull();                               // a formula of its own
  media.video = null;
  expect(videoSound()).toBeNull();                                   // a picture has no sound
});
test('reset forgets the song', () => {
  applyAnalysis({ bpm: 128, firstBeat: 0.1, hits: { kick: [0.1], snare: [], hat: [] } }, 180, 'song.mp3');
  store.reset();
  expect(media.songDuration).toBe(0); expect(timing().hits.kick).toEqual([]);
});

test('a bad project file leaves the current project alone', async () => {
  onOut('crt'); const before = store.get().project;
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
  onOut('crt'); const saved = store.get().project;
  store.reset(); onOut('glitch'); clock.t = 3;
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
  const g = onOut('glitch'); const k = add('kick', 0, 0);
  wire(k, { node: g, param: 'amount' });
  expect(store.get().project.nodes[g].params.amount.from).toBe(k);
  unwire({ node: g, param: 'amount' });
  expect(store.get().project.nodes[g].params.amount.from).toBeNull();
});
test('a refused wire changes nothing', () => {
  const g = onOut('glitch'); const before = store.get().project;
  wire('out', { to: g, index: 0 }); wire(g, { node: g, param: 'amount' });
  expect(store.get().project).toBe(before);
});
test('RF4: removing the selected node clears the selection and its wires', () => {
  const g = onOut('glitch'); const k = add('kick', 0, 0);
  wire(k, { node: g, param: 'amount' }); remove(k);
  expect(store.get().selected).toBeNull();
  expect(store.get().project.nodes[g].params.amount.from).toBeNull();
});
test('dropOnWire inserts an existing node into a wire', () => {
  const a = onOut('ascii'); const g = onOut('glitch');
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
  expect(add('kick', 0, 0)).toBe(''); expect(addFrom('crt', 0, 0, { from: 'source' })).toBe('');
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
  const g = onOut('glitch');
  const slider = offerFor({ at: { node: g, param: 'amount' } });
  expect(slider).toContain('kick'); expect(slider).toContain('noise');
  const k = addFrom('kick', 0, 0, { at: { node: g, param: 'amount' } });
  expect(store.get().project.nodes[g].params.amount.from).toBe(k);
  const c = add('code', 0, 0);
  const plus = offerFor({ at: { node: c, param: '+' } });                      // a code node's + pin
  expect(plus).toContain('kick'); expect(plus).not.toContain('noise');        // a picture cannot drive a number node
  expect(offerFor()).toContain('fill');   // no wire: everything
});
test('the over time toggle shows its word beside its icon, is named by it, and says whether it is on', () => {
  const g = onOut('glitch');
  const n = () => store.get().project.nodes[g];
  const toggle = () => renderToStaticMarkup(createElement(Slider, { node: g, def: shownParams(n())[0], param: n().params.amount, marks: null, ramp: true }))
    .match(/<button class="ramp".*?<\/button>/)?.[0];
  expect(toggle()).toMatch(/^<button class="ramp" aria-pressed="false"><svg [^>]*aria-hidden="true"[^>]*>.*<\/svg><span>Over time<\/span><\/button>$/);
  toggleRamp(g, 'amount');
  expect(toggle()).toContain('aria-pressed="true"');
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
test('a code node shows every variable, in order, whatever its formula reads', () => {
  const c = add('code', 0, 0);
  const shown = () => shownParams(store.get().project.nodes[c]).map((d) => d.name);
  expect(shown()).toEqual([]);
  addVariable(c); addVariable(c); expect(shown()).toEqual(['a', 'b']);
  setCodeText(c, 'b + 1'); expect(shown()).toEqual(['a', 'b']);
  setCodeText(c, 'b +'); expect(shown()).toEqual(['a', 'b']);
  const k = add('kick', 0, 0);
  expect(shownParams(store.get().project.nodes[k]).map((d) => d.name)).toEqual(['decay']);
});
test('adding, renaming and removing a variable are each one undo step', () => {
  const c = add('code', 0, 0);
  const node = () => store.get().project.nodes[c];
  addVariable(c); expect(node().vars).toEqual(['a']);
  setCodeText(c, 'a * 2');
  expect(renameVariable(c, 'a', 'speed')).toBe(true);
  expect(node()).toMatchObject({ vars: ['speed'], code: 'speed * 2' });
  removeVariable(c, 'speed');
  expect(node()).toMatchObject({ vars: [], code: 'speed * 2' });   // the formula as written: it says unknown name
  undo(); expect(node()).toMatchObject({ vars: ['speed'], code: 'speed * 2' });
  undo(); expect(node()).toMatchObject({ vars: ['a'], code: 'a * 2' });
  undo(); expect(node()).toMatchObject({ vars: ['a'], code: 'sin(t)' });
  undo(); expect(node().vars).toEqual([]);
  redo(); redo(); redo(); expect(node()).toMatchObject({ vars: ['speed'], code: 'speed * 2' });
});
test('a name that is taken or not a valid name is refused with a message, and nothing changes', () => {
  const c = add('code', 0, 0); addVariable(c); addVariable(c);   // a, b
  const before = store.get().project, steps = history.undo.length;
  for (const to of ['b', 'sin', '', 'Kick', 'two words']) {
    say(null);
    expect(renameVariable(c, 'a', to), to).toBe(false);
    expect(store.get().message).toBe("That name can't be used");
    expect(store.get().project).toBe(before);
  }
  expect(history.undo).toHaveLength(steps);
  // a formula the new name would make too long for a file, and a name the formula already reads
  setCodeText(c, `${Array(400).fill('a').join('+')}+t`);
  const long = store.get().project;
  for (const to of ['abcdefghijkl', 't']) {
    say(null);
    expect(renameVariable(c, 'a', to), to).toBe(false);
    expect(store.get().message).toBe("That name can't be used");
    expect(store.get().project).toBe(long);
  }
});
test('a number wire dropped on a code node\'s + pin makes a variable named after it, in one undo step', () => {
  const c = add('code', 0, 0); const k = add('kick', 0, 0); const g = onOut('glitch');
  const plus = { node: c, param: '+' };
  expect(canWire(k, plus)).toBe(true);
  expect(canWire(g, plus)).toBe(false);          // a picture
  expect(canWire('source', plus)).toBe(false);
  expect(canWire(k, { node: k, param: '+' })).toBe(false);   // only a code node has one
  wire(k, plus);
  expect(store.get().project.nodes[c]).toMatchObject({ vars: ['kick'], params: { kick: { start: 0, end: null, from: k } } });
  undo();
  expect(store.get().project.nodes[c]).toMatchObject({ vars: [], params: {} });
  for (let i = 0; i < 8; i++) addVariable(c);
  expect(store.get().project.nodes[c].vars).toHaveLength(8);
  expect(canWire(k, plus)).toBe(false);          // eight is the most
  expect(wireOptions({ node: c, param: 'a' }).map((o) => o.id)).toEqual([k]);
});
test('a number let go over the canvas, then code picked: the new code node takes it as a variable', () => {
  const k = add('kick', 0, 0);
  expect(offerFor({ from: k })).toContain('code');
  const c = addFrom('code', 0, 0, { from: k });
  expect(store.get().project.nodes[c]).toMatchObject({ vars: ['kick'], params: { kick: { from: k } } });
});
test('a word goes in at the caret', () => {
  expect(insertWord('a + ', 4, 4, 'kick')).toEqual({ code: 'a + kick', caret: 8 });
  expect(insertWord('a + b', 0, 0, 'kick')).toEqual({ code: 'kick a + b', caret: 5 });
});
test('a word is kept apart from a word it would run into', () => {
  expect(insertWord('kick', 4, 4, 'and')).toEqual({ code: 'kick and', caret: 8 });
  expect(insertWord('kick', 0, 0, 'not')).toEqual({ code: 'not kick', caret: 4 });
  expect(insertWord('sin()', 4, 4, 't')).toEqual({ code: 'sin(t)', caret: 5 });    // no space after a bracket
  expect(insertWord('0.5', 3, 3, 'sin()')).toEqual({ code: '0.5 sin()', caret: 8 }); // still inside the brackets
});
test('a text node\'s template, typed, is one undo step a burst; a pause of a second starts another', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(5000);
  const n = add('text', 0, 0);
  const text = () => store.get().project.nodes[n].text;
  expect(text()).toBe('BPM {bpm}\nBAR {floor(bar) + 1}');
  for (const typed of ['S', 'SP', 'SPE', 'SPEED']) setTemplate(n, typed);
  now.mockReturnValue(6001);
  setTemplate(n, 'SPEED {kick}');
  undo(); expect(text()).toBe('SPEED');
  undo(); expect(text()).toBe('BPM {bpm}\nBAR {floor(bar) + 1}');
  redo(); redo(); expect(text()).toBe('SPEED {kick}');
  now.mockRestore();
});
test('a pressed word is a step of the app\'s undo, and redo puts it back', () => {
  const c = add('code', 0, 0);   // 'sin(t)'
  const code = () => store.get().project.nodes[c].code;
  setCodeText(c, insertWord('sin(t)', 6, 6, ' * 2').code);
  expect(code()).toBe('sin(t) * 2');
  undo(); expect(code()).toBe('sin(t)');
  redo(); expect(code()).toBe('sin(t) * 2');
});
test('the plot keeps a curve and readable labels for any values', () => {
  expect(curve({ values: [0, 2, 1], lo: 0, hi: 2 })).toEqual({ points: '0,1 1,0 2,0.5', hi: '2.00', lo: '0.00' });
  expect(curve({ values: [3, 3], lo: 3, hi: 3 }).points).toBe('0,0.5 1,0.5');   // flat: the middle
  // a range too wide to subtract is drawn flat, not lost
  expect(curve({ values: [-1e308, 1e308], lo: -1e308, hi: 1e308 })).toEqual({ points: '0,0.5 1,0.5', hi: '1.0e+308', lo: '-1.0e+308' });
  expect(curve({ values: [0, 2500000], lo: 0, hi: 2500000 }).hi).toBe('2.5e+6');
  expect(curve({ values: [0, 1e6], lo: 0, hi: 1e6 }).hi).toBe('1000000.00');
});
test('a comparison sign stands apart, unless a space is already there', () => {
  expect(insertWord('kick', 4, 4, '>')).toEqual({ code: 'kick > ', caret: 7 });
  expect(insertWord('kick ', 5, 5, '>=')).toEqual({ code: 'kick >= ', caret: 8 });
  expect(insertWord('a  b', 2, 2, '==')).toEqual({ code: 'a == b', caret: 4 });
  // nothing before it at the start of the text, or right after a bracket
  expect(insertWord('', 0, 0, '>')).toEqual({ code: '> ', caret: 2 });
  expect(insertWord('kick', 0, 0, '<=')).toEqual({ code: '<= kick', caret: 3 });
  expect(insertWord('if()', 3, 3, '>')).toEqual({ code: 'if(> )', caret: 5 });
});
test('a word replaces the selection', () => {
  expect(insertWord('a + b * 2', 4, 9, 'hat')).toEqual({ code: 'a + hat', caret: 7 });
});
test('a word with brackets leaves the caret inside the first pair', () => {
  expect(insertWord('1 + ', 4, 4, 'if(, , )')).toEqual({ code: '1 + if(, , )', caret: 7 });
  expect(insertWord('t', 0, 1, 'sin()')).toEqual({ code: 'sin()', caret: 4 });
});
test('a script word goes in exactly as written, with the caret where typing goes on', () => {
  expect(SCRIPT_WORDS.map((w) => [w.group, w.word, w.insert])).toEqual([['script', '=', ' = '], ['script', 'loop', 'for i in 1..8 {\n  \n}'], ['script', '//', '// ']]);
  const [eq, loop, slash] = SCRIPT_WORDS;
  expect(insertWord('x', 1, 1, eq.insert, eq.caret)).toEqual({ code: 'x = ', caret: 4 });
  expect(insertWord('', 0, 0, loop.insert, loop.caret)).toEqual({ code: 'for i in 1..8 {\n  \n}', caret: 18 });   // on the empty line
  expect(insertWord('kick', 0, 0, slash.insert, slash.caret)).toEqual({ code: '// kick', caret: 3 });
  // Tab's two spaces, in place of the selection
  expect(insertWord('ab', 1, 1, '  ', 2)).toEqual({ code: 'a  b', caret: 3 });
  expect(insertWord('a+b', 1, 2, '  ', 2)).toEqual({ code: 'a  b', caret: 3 });
  expect(insertWord('a'.repeat(MAX_CODE - 2), 0, 0, eq.insert, eq.caret)).toEqual({ code: 'a'.repeat(MAX_CODE - 2), caret: 0 });
  // the loop, a line typed into it and the name after it: a number to plot
  const c = compile(insertWord('', 0, 0, loop.insert, loop.caret).code.replace('\n  \n', '\n  n += i\n') + '\nn');
  expect(c.ok && c.run({})).toBe(36);
});
test('a word that would make the formula too long is refused, and the text stays as it was', () => {
  const full = 'a'.repeat(MAX_CODE - 3);
  expect(insertWord(full, 3, 3, 'sin()')).toEqual({ code: full, caret: 3 });
  expect(insertWord(full, 3, 3, 'pi')).toEqual({ code: full, caret: 3 });      // 'pi' fits, but not with a space each side
  expect(insertWord(full, full.length, full.length, 'pi').code).toHaveLength(MAX_CODE);   // exactly full still fits
});
// the types there were before the effect packs (src/effects): the exact lists below name these and leave the packs' out
const old = (types: NodeType[]) => types.filter((t) => !Object.hasOwn(PACK, t));
const inGroups = (types: NodeType[]) => GROUPS.map((g) => types.filter((t) => REGISTRY[t].group === g));
// how many types each group shown offers, as the picker counts them: a group with none is left out
const sizesOf = (types: NodeType[]) => inGroups(types).map((g) => g.length).filter((n) => n > 0);
const GROUP_SIZES = sizesOf(OFFER);
test('the menu\'s groups hold every type offered exactly once, and none more than twelve', () => {
  expect(GROUPS).toEqual(['look', 'tone', 'light', 'blur', 'warp', 'depth', 'liquid', 'glass', 'print', 'tiles', 'blend', 'make', 'music', 'time',
    'logic']);
  const offer = offerFor();
  for (const t of offer) expect(GROUPS.filter((g) => REGISTRY[t].group === g), t).toHaveLength(1);
  for (const g of inGroups(offer)) expect(g.length).toBeLessThanOrEqual(12);
  expect(inGroups(old(offer))).toEqual([
    ['ascii', 'crt', 'pixelate', 'halftone', 'dither', 'vhs', 'glitch'], ['edge', 'glow', 'rgbsplit', 'exposure', 'colour', 'palette'],
    [], ['blur'], ['mirror', 'move', 'wave', 'displace'], [], [], [], [], [], ['mix', 'switch'], ['fill', 'gradient', 'shape', 'noise'],
    ['beat', 'kick', 'snare', 'hat', 'wobble'],
    ['time', 'progress', 'beatcount', 'random', 'keys', 'count', 'total'],
    ['value', 'add', 'multiply', 'invert', 'greater', 'pick', 'every', 'between', 'normalize', 'code'],
  ]);
});
test('a picture let go offers every effect, so every group that holds one: all but make, music, time and logic', () => {
  const offer = offerFor({ from: 'source' });
  expect(offer).toEqual(EFFECTS);
  for (const t of offer) expect(['make', 'music', 'time', 'logic'], t).not.toContain(REGISTRY[t].group);
  expect(inGroups(old(offer)).flat()).toEqual(old(offer));   // every type, in its group's place
});
// the menu's tiles as boxes round their centres: a group's 76 x 60, an item's 92 x 78
type Tile = Point & { w: number; h: number };
const tilesOf = ({ inner, outer }: { inner: Point[]; outer: Point[] }): Tile[] =>
  [...inner.map((p) => ({ ...p, w: 76, h: 60 })), ...outer.map((p) => ({ ...p, w: 92, h: 78 }))];
const overlap = (a: Tile, b: Tile) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
// how far a tile's nearest point is from p
const gap = (p: Point, t: Tile) => Math.hypot(Math.max(0, Math.abs(t.x - p.x) - t.w / 2), Math.max(0, Math.abs(t.y - p.y) - t.h / 2));
// The most the menu may hold, fifteen groups of twelve, each open in turn; the eleven groups of twelve a picture wire may
// offer; and the menu as the registry has it now, in full (with the frame's tile after the groups, as an empty one) and
// from a picture.
const FULL = GROUPS.map(() => 12);
const PICTURE_FULL = FULL.slice(0, 11);
const PICTURE_SIZES = sizesOf(EFFECTS);
const cases: [number[], number | null][] = [...FULL.map((_, i): [number[], number] => [FULL, i]), [FULL, null],
  [[...FULL, 0], 14], [[...GROUP_SIZES, 0], 0], [[...GROUP_SIZES, 0], null],
  [PICTURE_FULL, 0], [PICTURE_FULL, null], [GROUP_SIZES, 0], [GROUP_SIZES, null], [PICTURE_SIZES, 0], [PICTURE_SIZES, null],
  [[10], 0], [[5, 8], 1], [[4], 0], [[1], 0], [[0], 0]];
test('the menu\'s tiles never overlap each other or the hub, and stay inside a canvas at least 620 across, even from a corner', () => {
  for (const box of [{ width: 800, height: 600 }, { width: 1000, height: 800 }, { width: 1400, height: 700 }, { width: 900, height: 500 },
    { width: 300, height: 300 }]) {
    const { width: w, height: h } = box;
    for (const at of [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: 0, y: h }, { x: w, y: h }, { x: w / 2, y: h / 2 }]) {
      for (const [sizes, open] of cases) {
        const r = rings(at, box, sizes, open);
        const why = `${w}x${h} ${sizes} open ${open} at ${at.x},${at.y}`;
        expect(r.inner, why).toHaveLength(sizes.length > 1 ? sizes.length : 0);
        expect(r.outer, why).toHaveLength(sizes.length === 1 ? sizes[0] : open === null ? 0 : sizes[open]);
        expect(r.hub, `${why}: room in the hub for its words`).toBeGreaterThanOrEqual(80);
        const tiles = tilesOf(r);
        for (let i = 0; i < tiles.length; i++) {
          for (let j = i + 1; j < tiles.length; j++) expect(overlap(tiles[i], tiles[j]), `${why}: ${i} and ${j}`).toBe(false);
          expect(gap(r.c, tiles[i]), `${why}: ${i} and the hub`).toBeGreaterThan(r.hub);
          // as drawn, scaled by k about c: inside once the canvas is 620 across, or whenever it needed scaling less than 0.7
          if (Math.min(w, h) < 620 && r.k === 0.7) continue;
          const { k, c } = r, t = { x: c.x + k * (tiles[i].x - c.x), y: c.y + k * (tiles[i].y - c.y), w: k * tiles[i].w, h: k * tiles[i].h };
          const e = 1e-9;
          expect(t.x - t.w / 2 >= -e && t.x + t.w / 2 <= w + e && t.y - t.h / 2 >= -e && t.y + t.h / 2 <= h + e, `${why}: ${i} inside`).toBe(true);
        }
      }
    }
  }
});
test('pointing in the add menu counts once the pointer has moved 6 px from where the menu opened', () => {
  // opened at 100, 50 in a canvas whose corner is at 300, 40 on the page: the spot is 400, 90 there
  const at = { x: 100, y: 50 }, rect = { left: 300, top: 40 };
  expect(movedFrom(at, rect, 400, 90)).toBe(false);
  expect(movedFrom(at, rect, 405, 90)).toBe(false);
  expect(movedFrom(at, rect, 404, 94)).toBe(false);   // 5.7 px
  expect(movedFrom(at, rect, 406, 90)).toBe(true);
  expect(movedFrom(at, rect, 400, 84)).toBe(true);
  expect(movedFrom(at, rect, 100, 50)).toBe(true);   // the canvas's own frame is not the page's
});
test('a canvas shorter than the menu draws it smaller, down to 0.7', () => {
  // fifteen groups of twelve need about 819 across (the ring of groups sets the size, not a group's twelve); at 620 that
  // is 0.757, still above the floor
  const k = (side: number) => rings({ x: 0, y: 0 }, { width: 1000, height: side }, FULL, 0).k;
  expect(k(900)).toBe(1);
  expect(k(820)).toBe(1);
  expect(k(620)).toBeCloseTo(0.757, 3);
  expect(k(560)).toBe(0.7);
  expect(k(300)).toBe(0.7);
  expect(rings({ x: 0, y: 0 }, { width: 1000, height: 500 }, [4], 0).k).toBe(1);   // a smaller menu needs less
});
test('typing in the add menu finds a type by its name, its kind or its group, names that start with the words first', () => {
  const all = offerFor();
  const was = old(all);   // the exact lists name the types there were before the packs
  expect(searchNodes(was, 'gl')).toEqual(['glitch', 'glow']);
  expect(searchNodes(was, 'GL')).toEqual(['glitch', 'glow']);
  expect(searchNodes(was, 'bend')).toEqual(['mirror', 'move', 'wave', 'displace']);   // the warp group's label
  expect(searchNodes(was, 'pixelate')).toEqual(['pixelate']);                         // its kind, shown as "pixels"
  expect(searchNodes(was, 'colour')).toEqual(['colour', 'edge', 'glow', 'rgbsplit', 'exposure', 'palette']);   // blur is in Blur
  expect(searchNodes(all, '')).toEqual([]);
  expect(searchNodes(was, 'zzz')).toEqual([]);
  expect(searchNodes(was, 'e')).toHaveLength(10);
  for (const q of 'abcdefghijklmnopqrstuvwxyz0123456789') expect(searchNodes(all, q).length, q).toBeLessThanOrEqual(10);
  expect(searchNodes(old(offerFor({ from: 'source' })), 'time')).toEqual([]);   // only what is offered
});
test('the clock reads position / length; live, the time alone', () => {
  expect(clockText(4, 12.2)).toBe('0:04 / 0:12');
  expect(clockText(3725.4)).toBe('62:05');
});
test('a video sound replaces no song or a video sound, never a song the user dropped', () => {
  expect(replacesSong('video', null, null, 'v.mp4', null)).toBe(true);
  expect(replacesSong('video', 'video', 'old.mp4', 'v.mp4', 'old.mp4')).toBe(true);    // the next video's sound replaces the last video's
  expect(replacesSong('video', 'user', 's.mp3', 'v.mp4', null)).toBe(false);           // a dropped song is kept
});
test('a song the user chose wins over a video sound, whichever finishes first', () => {
  expect(replacesSong('user', 'video', 'v.mp4', 's.mp3', 'v.mp4')).toBe(true);   // the video's sound came first: the song replaces it
  expect(replacesSong('video', 'user', 's.mp3', 'v.mp4', null)).toBe(false);     // the song came first: the video's sound, finishing later, is dropped
  expect(replacesSong('user', 'user', 's.mp3', 't.mp3', null)).toBe(true);
});
test('effect tiles start from the loose wire\'s picture, else the selected picture, else the video', () => {
  expect(pictureFrom()).toBe('source');
  const g = onOut('glitch');
  expect(pictureFrom()).toBe(g);
  const c = add('crt', 0, 0);
  expect(pictureFrom({ from: g })).toBe(g);
  select('out'); expect(pictureFrom()).toBe('source');   // out feeds nothing
  const k = add('kick', 0, 0);
  expect(pictureFrom({ from: k })).toBe('source');
  select(c); expect(pictureFrom({ at: { to: 'out', index: 0 } })).toBe(c);
});
test('a card dropped on a wire over another card makes room, in one store update', () => {
  const g = onOut('glitch');   // source 0, glitch 130, out 240
  const c = add('crt', 0, 300); place(c, 150, 0);                               // over the glitch and the out
  let updates = 0; const off = store.subscribe(() => updates++);
  dropOnWire(c, { to: 'out', index: 0 });
  off();
  const xs = (ids: string[]) => ids.map((id) => store.get().project.nodes[id].x);
  expect(xs(['source', g, c, 'out'])).toEqual([0, 130, 150, 480]);   // out moves one column (240) right
  expect(store.get().project.nodes.out.inputs).toEqual([c]);
  expect(updates).toBe(1);
});
test('canWire asks the model, wire makes either kind', () => {
  const g = onOut('glitch'); const k = add('kick', 0, 0);
  expect(canWire(k, { node: g, param: 'amount' })).toBe(true);
  expect(canWire(k, { to: g, index: 0 })).toBe(false);
  expect(canWire(g, { node: g, param: 'amount' })).toBe(false);
  wire(k, { node: g, param: 'amount' }); wire('source', { to: 'out', index: 0 });
  expect(store.get().project.nodes[g].params.amount.from).toBe(k);
  expect(store.get().project.nodes.out.inputs).toEqual(['source']);
});

const none = { kick: [], snare: [], hat: [] };
test('the same song dropped again keeps a corrected tempo; another song brings its own', () => {
  restore(serialise({ ...createProject(), bpm: 174, firstBeat: 0.1, media: { source: null, song: 'a.mp3' } }));   // a reload
  applyAnalysis({ bpm: 87, firstBeat: 0.2, hits: { kick: [1], snare: [], hat: [] } }, 180, 'a.mp3');
  expect(store.get().project).toMatchObject({ bpm: 174, firstBeat: 0.1, media: { song: 'a.mp3' } });
  expect(timing().hits.kick).toEqual([1]);
  applyAnalysis({ bpm: 100, firstBeat: 0.3, hits: none }, 180, 'b.mp3');
  expect(store.get().project).toMatchObject({ bpm: 100, firstBeat: 0.3, media: { song: 'b.mp3' } });
});
test('a song the project names, not loaded and not the video\'s own sound, is asked for', () => {
  restore(serialise({ ...createProject(), media: { source: 'v.mp4', song: 's.mp3' } }));
  expect(missingSong()).toBe('s.mp3');
  restore(serialise({ ...createProject(), media: { source: 'v.mp4', song: 'v.mp4' } }));
  expect(missingSong()).toBeNull();
  restore(serialise({ ...createProject(), media: { source: 'v.mp4', song: null } }));
  expect(missingSong()).toBeNull();
});

test('undo after remove brings the node and its wires back; redo removes it again', () => {
  const g = onOut('glitch'); const k = add('kick', 0, 0); wire(k, { node: g, param: 'amount' });
  select(g); remove(g);
  expect(store.get().project.nodes[g]).toBeUndefined();
  undo();
  expect(store.get().project.nodes.out.inputs).toEqual([g]);
  expect(store.get().project.nodes[g].params.amount.from).toBe(k);
  redo();
  expect(store.get().project.nodes[g]).toBeUndefined();
  expect(store.get().project.nodes.out.inputs).toEqual(['source']);
});
test('undo clears a selection the restored project does not have', () => {
  const k = add('kick', 0, 0);
  expect(store.get().selected).toBe(k);
  undo();
  expect(store.get().selected).toBeNull();
});
test('twenty slider moves inside a second are one undo step; a pause of a second starts another', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(5000);
  const g = onOut('glitch');
  for (let i = 1; i <= 20; i++) setSlider(g, 'amount', { start: i / 50 });
  expect(store.get().project.nodes[g].params.amount.start).toBe(0.4);
  now.mockReturnValue(6001);
  setSlider(g, 'amount', { start: 0.9 });
  undo(); expect(store.get().project.nodes[g].params.amount.start).toBe(0.4);
  undo(); expect(store.get().project.nodes[g].params.amount.start).toBe(0.5);   // the default it started at
  expect(store.get().project.nodes[g].params.amount).toEqual({ start: 0.5, end: null, from: null });
  undo(); expect(store.get().project.nodes.out.inputs).toEqual(['source']);    // the wire into out
  now.mockRestore();
});
test('a card value dragged moves a step a pixel, a tenth of one when fine, and stays in its range', () => {
  const g = onOut('glitch');   // amount: 0 to 1 in steps of 0.01
  const amount = () => store.get().project.nodes[g].params.amount.start;
  scrub(g, 'amount', 0.5, 10, false); expect(amount()).toBe(0.6);
  scrub(g, 'amount', 0.5, 10, true); expect(amount()).toBe(0.51);
  scrub(g, 'amount', 0.5, 3, true); expect(amount()).toBe(0.5);   // on its steps
  scrub(g, 'amount', 0.5, 1000, false); expect(amount()).toBe(1);
  scrub(g, 'amount', 0.5, -1000, false); expect(amount()).toBe(0);
  const s = add('shape', 0, 0);   // sides: 0 to 12 in whole steps
  scrub(s, 'sides', 0, 7, false); expect(store.get().project.nodes[s].params.sides.start).toBe(7);
  const c = add('code', 0, 0); addVariable(c);   // a variable: -1000 to 1000 in steps of 0.01
  scrub(c, 'a', 0, -25, false); expect(store.get().project.nodes[c].params.a.start).toBe(-0.25);
});
test('ten value drags in a row are one undo step', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(5000);
  const g = onOut('glitch');
  for (let dx = 1; dx <= 10; dx++) scrub(g, 'amount', 0.5, dx, false);
  expect(store.get().project.nodes[g].params.amount.start).toBe(0.6);
  undo(); expect(store.get().project.nodes[g].params.amount.start).toBe(0.5);
  undo(); expect(store.get().project.nodes.out.inputs).toEqual(['source']);   // the step before: the wire into out
  now.mockRestore();
});
test('New, Open, an autosave and the first start replace the project as a whole (the canvas fits it); undo does not', async () => {
  const version = () => store.get().projectVersion, v = version();
  newProject('neon'); expect(version()).toBe(v + 1);
  await openProject(new File([serialise(createProject())], 'x.json')); expect(version()).toBe(v + 2);
  undo(); redo(); expect(version()).toBe(v + 2);
  restore(serialise(createProject())); expect(version()).toBe(v + 3);
  void start(null); expect(version()).toBe(v + 4);   // its graph is set at once; the demo it then fetches never comes
});
test('tempo, offsets and length are undoable', () => {
  applyAnalysis({ bpm: 120, firstBeat: 0, hits: none }, 30, 's.mp3');
  setBpm(90); setDuration(20); setSongOffset(3);
  undo(); undo(); undo();
  expect(store.get().project).toMatchObject({ bpm: 120, duration: 10, songOffset: 0 });
});
test('a new edit clears redo', () => {
  add('kick', 0, 0); undo();
  add('time', 0, 0); const p = store.get().project;
  redo();
  expect(store.get().project).toBe(p);
});
test('loading a song clears the history', () => {
  const k = add('kick', 0, 0);
  applyAnalysis({ bpm: 120, firstBeat: 0, hits: none }, 30, 's.mp3');
  undo();
  expect(store.get().project.nodes[k]).toBeDefined();
});
test('undo keeps the names of the files loaded now', async () => {
  const k = add('kick', 0, 0);
  media.sourceFile = new File([], 'v.mp4'); media.songFile = new File([], 's.mp3');
  const opened = { ...createProject(), media: { source: 'v.mp4', song: 's.mp3' } };
  await openProject(new File([serialise(opened)], 'p.json'));
  expect(store.get().project.nodes[k]).toBeUndefined();
  undo();
  expect(store.get().project.nodes[k]).toBeDefined();
  expect(store.get().project.media).toEqual({ source: 'v.mp4', song: 's.mp3' });
});
test('the history never holds more than 100 steps', () => {
  for (let i = 0; i < 150; i++) add('time', 0, 0);
  for (let i = 0; i < 150; i++) undo();
  expect(Object.keys(store.get().project.nodes)).toHaveLength(2 + 50);
});
test('undo does nothing while exporting', () => {
  add('kick', 0, 0); const p = store.get().project;
  store.set({ exporting: { done: 0, total: 1 } });
  undo();
  expect(store.get().project).toBe(p);
});

test('new starts over at time 0, keeps the loaded song\'s tempo, and is undoable', () => {
  applyAnalysis({ bpm: 128, firstBeat: 0.2, hits: none }, 30, 's.mp3');
  media.songFile = new File([], 's.mp3');
  const k = add('kick', 0, 0); setDuration(20); clock.t = 4;
  newProject();
  const p = store.get().project;
  expect(p.nodes).toEqual(createProject().nodes);
  expect(p).toMatchObject({ bpm: 128, firstBeat: 0.2, duration: 10, media: { source: null, song: 's.mp3' } });
  expect(clock.t).toBe(0); expect(store.get().selected).toBeNull();
  undo();
  expect(store.get().project.nodes[k]).toBeDefined();
});
test('new with nothing loaded is a fresh project', () => {
  restore(serialise({ ...createProject(), bpm: 90, duration: 30, media: { source: 'v.mp4', song: 's.mp3' } }));
  newProject();
  expect(store.get().project).toEqual(createProject());
});
const template = (id: string) => TEMPLATES.find((t) => t.id === id)!.build();
test('new from a template takes its graph, and one undo brings the old graph back; an unknown template is empty', () => {
  const k = add('kick', 0, 0); const old = store.get().project.nodes;
  newProject('tape');
  expect(store.get().project.nodes).toEqual(template('tape').nodes);
  undo();
  expect(store.get().project.nodes).toBe(old);
  expect(store.get().project.nodes[k]).toBeDefined();
  newProject('nope');
  expect(store.get().project.nodes).toEqual(createProject().nodes);
});
test('new from a template stays undoable once the demo has loaded', async () => {
  // the demo served, and a song decoded, as a browser would; node has no video element, so only the beat loads
  vi.stubGlobal('fetch', async () => new Response(new Blob(['x'])));
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData() {
      return { length: 3 * 44100, numberOfChannels: 1, sampleRate: 44100, duration: 3, getChannelData: () => new Float32Array(3 * 44100) };
    }
  });
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => f());
  vi.stubGlobal('Audio', class { src = ''; pause() {} });
  add('kick', 0, 0); const old = store.get().project.nodes;
  newProject('tape');
  await vi.waitFor(() => expect(media.songFile?.name).toBe(DEMO.song));
  expect(store.get().project.media.song).toBe(DEMO.song);
  undo();
  expect(store.get().project.nodes).toBe(old);
  expect(store.get().project.media.song).toBe(DEMO.song);   // the loaded beat keeps its name
});
test('a load takes the clip\'s length for a bare graph or when asked; otherwise the project keeps its own', () => {
  const bare = { ...createProject(), duration: 30 }, made = { ...template('terminal'), duration: 30 };
  expect(lengthOnLoad(bare, 12.2, false)).toBe(12.2);
  expect(lengthOnLoad(made, 12.2, false)).toBe(30);
  expect(lengthOnLoad(made, 12.2, true)).toBe(12.2);
  expect(lengthOnLoad(bare, null, false)).toBe(10);   // a picture has no length of its own
  expect(lengthOnLoad(made, null, true)).toBe(10);
  expect(lengthOnLoad(bare, 4000, false)).toBe(600);
});
test('new from a template keeps the loaded video\'s length and name', () => {
  media.sourceFile = new File([], 'v.mp4');
  restore(serialise({ ...createProject(), duration: 30, media: { source: 'v.mp4', song: null } }));
  newProject('neon');
  expect(store.get().project).toMatchObject({ duration: 30, media: { source: 'v.mp4', song: null } });
});
test('the demo is wanted where nothing is loaded and the project names it; the beat also where it names no song beside no video or the demo clip', () => {
  const none = { source: false, song: false };
  expect(demoWanted({ source: null, song: null }, none)).toEqual({ source: true, song: true });
  expect(demoWanted({ source: DEMO.source, song: null }, none)).toEqual({ source: true, song: true });
  expect(demoWanted({ source: DEMO.source, song: 'beat.mp3' }, none)).toEqual({ source: true, song: false });
  // a video of the person's own and no song: its own sound is the song, so no beat
  expect(demoWanted({ source: 'my.mp4', song: null }, none)).toEqual({ source: false, song: false });
  expect(demoWanted({ source: 'my.mp4', song: DEMO.song }, none)).toEqual({ source: false, song: true });
  expect(demoWanted({ source: null, song: DEMO.song }, { source: true, song: false })).toEqual({ source: false, song: true });
  expect(demoWanted({ source: null, song: null }, { source: false, song: true }).song).toBe(false);
  // the Use the demo clip button works it out as if the project named the demo clip already
  expect(demoWanted({ source: DEMO.source, song: null }, { source: false, song: false }).song).toBe(true);
});
test('an autosave naming a video of its own and no song gains no song at start; its tempo and first beat stay as saved', async () => {
  const fetched: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => { fetched.push(url); return new Response(new Blob(['x'])); });
  decodesSongs();
  await start(serialise({ ...template('terminal'), bpm: 97, firstBeat: 0.3, media: { source: 'my.mp4', song: null } }));
  expect(store.get().project).toMatchObject({ bpm: 97, firstBeat: 0.3, media: { source: 'my.mp4', song: null } });
  expect(media.songFile).toBeNull();
  expect(fetched).toEqual([]);
});
test('a video\'s sound replaces the stand-in beat; the stand-in beat fills only an empty slot', () => {
  expect(replacesSong('video', 'demo', DEMO.song, 'v.mp4', DEMO.source)).toBe(true);
  expect(replacesSong('demo', 'video', 'v.mp4', DEMO.song, null)).toBe(false);
  expect(replacesSong('demo', 'user', 's.mp3', DEMO.song, null)).toBe(false);
  expect(replacesSong('demo', null, null, DEMO.song, null)).toBe(true);
  expect(replacesSong('demo', null, DEMO.song, DEMO.song, null)).toBe(true);
  expect(replacesSong('demo', null, 's.mp3', DEMO.song, null)).toBe(false);   // the project names a song of its own
  expect(replacesSong('user', 'demo', DEMO.song, 's.mp3', null)).toBe(true);
  // the beat named but not loaded yet (on its way): a video's sound takes its place
  expect(replacesSong('video', null, DEMO.song, 'v.mp4', DEMO.source)).toBe(true);
});
test('a video of the person\'s own in place of the demo clip makes the project as long as it; the next keeps the length', async () => {
  const waiting = playsVideos(7);
  store.set({ project: { ...template('terminal'), duration: 12.2, media: { source: DEMO.source, song: DEMO.song } } });
  const mine = loadSource(new File(['mine'], 'mine.mp4', { type: 'video/mp4' }));
  await vi.waitFor(() => expect(waiting).toHaveLength(1));
  waiting[0](); await mine;
  expect(store.get().project).toMatchObject({ duration: 7, media: { source: 'mine.mp4' } });
  setDuration(20);
  const next = loadSource(new File(['next'], 'next.mp4', { type: 'video/mp4' }));
  await vi.waitFor(() => expect(waiting).toHaveLength(2));
  waiting[1](); await next;
  expect(store.get().project.duration).toBe(20);
});
test('on the demo project a video with sound takes the stand-in beat\'s place; a silent one leaves the beat playing', async () => {
  vi.stubGlobal('fetch', async () => new Response(new Blob(['x'])));
  decodesSongs();
  await start(null);   // node plays no video: only the beat loads
  expect(media.songFile?.name).toBe(DEMO.song);
  expect(media.songFrom).toBe('demo');
  const waiting = playsVideos(7);
  let tried = 0;
  vi.stubGlobal('OfflineAudioContext', class { async decodeAudioData() { tried++; throw new Error('no sound'); } });
  const silent = loadSource(new File(['quiet'], 'quiet.mp4', { type: 'video/mp4' }));
  waiting[0](); await silent;
  await vi.waitFor(() => expect(tried).toBe(1));
  await new Promise((r) => setTimeout(r));
  expect(media.songFile?.name).toBe(DEMO.song);
  expect(store.get().project.media).toEqual({ source: 'quiet.mp4', song: DEMO.song });
  decodesSongs();
  const loud = loadSource(new File(['loud'], 'loud.mp4', { type: 'video/mp4' }));
  waiting[1](); await loud;
  await vi.waitFor(() => expect(media.songFile?.name).toBe('loud.mp4'));
  expect(media.songFrom).toBe('video');
  expect(store.get().project.media.song).toBe('loud.mp4');
});
test('a video with sound dropped while the demo downloads keeps its sound: the beat does not take its place', async () => {
  const pending: (() => void)[] = [];
  vi.stubGlobal('fetch', () => new Promise<Response>((r) => pending.push(() => r(new Response(new Blob(['x']))))));
  decodesSongs();
  const run = start(null);
  await vi.waitFor(() => expect(pending).toHaveLength(2));
  const waiting = playsVideos(7);
  const mine = loadSource(new File(['mine'], 'mine.mp4', { type: 'video/mp4' }));
  waiting[0](); await mine;
  pending.forEach((serve) => serve()); await run;   // the demo arrives while the video's sound is still being analysed
  await vi.waitFor(() => expect(media.songFile?.name).toBe('mine.mp4'));
  await new Promise((r) => setTimeout(r));
  expect(media.songFrom).toBe('video');
  expect(store.get().project.media).toEqual({ source: 'mine.mp4', song: 'mine.mp4' });
});
test('the demo beat used from the library is a song the person chose: a video\'s sound does not replace it', async () => {
  vi.stubGlobal('fetch', async () => new Response(new Blob(['x'])));
  decodesSongs();
  await useFromLibrary('demo:song');
  expect(media.songFile?.name).toBe(DEMO.song);
  expect(media.songFrom).toBe('user');
  expect(replacesSong('video', media.songFrom, DEMO.song, 'v.mp4', null)).toBe(false);
});
test('a demo that cannot be fetched leaves the starter project as it is, says so, and loads neither file', async () => {
  decodesSongs();   // a beat that did arrive would load
  const offline = async () => { throw new TypeError('offline'); };
  const noClip = async (url: string) => new Response('x', { status: url.endsWith('.mp4') ? 404 : 200 });
  for (const fetcher of [offline, noClip]) {
    store.reset();
    vi.stubGlobal('fetch', fetcher);
    await expect(start(null)).resolves.toBeUndefined();
    expect(store.get().project).toEqual(template('terminal'));
    expect(store.get().message).toBe("Couldn't load the demo clip");
    expect([media.sourceFile, media.songFile]).toEqual([null, null]);
    expect(history.undo).toEqual([]);
  }
});
// The first visit as a browser gives it: the demo served, its clip played (12.2 s, silent) and its beat decoded, with
// the hits a real beat has (node analyses silence). Returns the video loads, as playsVideos does.
async function demoOnScreen(): Promise<(() => void)[]> {
  decodesSongs();
  vi.stubGlobal('fetch', async (url: string) => new Response(new Blob([url])));
  vi.stubGlobal('OfflineAudioContext', class {
    async decodeAudioData(data: ArrayBuffer) {
      if (new TextDecoder().decode(data).endsWith('.mp4')) throw new Error('no sound');
      return { length: 3 * 44100, numberOfChannels: 1, sampleRate: 44100, duration: 3, getChannelData: () => new Float32Array(3 * 44100) };
    }
  });
  const waiting = playsVideos(12.2);
  const run = start(null);
  await vi.waitFor(() => expect(waiting).toHaveLength(1));
  waiting[0](); await run;
  expect([media.sourceFile?.name, media.songFile?.name, media.songFrom]).toEqual([DEMO.source, DEMO.song, 'demo']);
  media.hits = { kick: [0.5], snare: [1], hat: [0.25] };
  return waiting;
}
const projectFile = (p: Project) => new File([serialise(p)], 'p.json');
const mine = () => projectFile({ ...template('terminal'), bpm: 97, media: { source: 'my.mp4', song: null } });
test('Open of a project naming a video of its own and no song lets the demo go: no beat plays or drives the hits, and its video is asked for', async () => {
  await demoOnScreen();
  await openProject(mine());
  expect(media.songFile).toBeNull();
  expect(media.songFrom).not.toBe('demo');
  expect(timing().hits).toEqual({ kick: [], snare: [], hat: [] });
  expect(media.sourceFile).toBeNull();   // the result asks: drop my.mp4 again
  expect(needsVideo(store.get().project)).toBe(true);
  expect(store.get().project).toMatchObject({ bpm: 97, media: { source: 'my.mp4', song: null } });
  expect(missingSong()).toBeNull();
  expect(history.undo).toHaveLength(1);
});
test('undo of that Open brings back the demo project with its demo loaded again; redo lets the demo go again', async () => {
  const waiting = await demoOnScreen();
  const demo = store.get().project;
  await openProject(mine());
  undo();
  expect(store.get().project).toMatchObject({ nodes: demo.nodes, media: { source: DEMO.source, song: DEMO.song } });
  expect(demoWanted(store.get().project.media, { source: false, song: false })).toEqual({ source: true, song: true });
  await vi.waitFor(() => expect(waiting).toHaveLength(2));
  waiting[1]();
  await vi.waitFor(() => expect(media.songFile?.name).toBe(DEMO.song));
  await new Promise((r) => setTimeout(r));
  expect([media.sourceFile?.name, media.songFrom]).toEqual([DEMO.source, 'demo']);
  expect(store.get().project).toMatchObject({ duration: demo.duration, bpm: demo.bpm, media: { source: DEMO.source, song: DEMO.song } });
  expect([history.undo.length, history.redo.length]).toEqual([0, 1]);   // the Open can be done again
  redo();
  expect([media.sourceFile, media.songFile]).toEqual([null, null]);
  expect(store.get().project).toMatchObject({ bpm: 97, media: { source: 'my.mp4', song: null } });
  expect(history.undo).toHaveLength(1);
});
test('Open of a project naming the demo clip and no song keeps both stand-ins', async () => {
  await demoOnScreen();
  await openProject(projectFile({ ...template('print'), media: { source: DEMO.source, song: null } }));
  expect([media.sourceFile?.name, media.songFile?.name, media.songFrom]).toEqual([DEMO.source, DEMO.song, 'demo']);
  expect(timing().hits.kick).toEqual([0.5]);
  expect(history.undo).toHaveLength(1);
});
test('Open of a project naming a video of its own and the demo beat keeps the beat and asks for the video', async () => {
  await demoOnScreen();
  await openProject(projectFile({ ...template('print'), media: { source: 'my.mp4', song: DEMO.song } }));
  expect([media.sourceFile, media.songFile?.name, media.songFrom]).toEqual([null, DEMO.song, 'demo']);
  expect(timing().hits.kick).toEqual([0.5]);
  expect(missingSong()).toBeNull();
  expect(history.undo).toHaveLength(1);
});
test('an undo or redo while the demo is on its way does not fetch it again', async () => {
  const fetched: string[] = [];
  vi.stubGlobal('fetch', (url: string) => { fetched.push(url); return new Promise(() => {}); });
  void start(null);
  await vi.waitFor(() => expect(fetched).toHaveLength(2));
  add('kick', 0, 0); undo(); redo();
  await new Promise((r) => setTimeout(r));
  expect(fetched).toHaveLength(2);
});
test('a song the person chose stays across an Open of a project naming it, and of one naming another, which asks for nothing new', async () => {
  decodesSongs();
  await loadSong(new File(['s'], 's.mp3', { type: 'audio/mpeg' }));
  expect(media.songFrom).toBe('user');
  await openProject(projectFile({ ...createProject(), media: { source: 'v.mp4', song: 's.mp3' } }));
  expect([media.songFile?.name, media.songFrom, missingSong()]).toEqual(['s.mp3', 'user', null]);
  await openProject(projectFile({ ...createProject(), media: { source: 'v.mp4', song: 'other.mp3' } }));
  expect([media.songFile?.name, media.songFrom, missingSong()]).toEqual(['s.mp3', 'user', null]);   // as before
  expect(media.sourceFile).toBeNull();   // its video is asked for
});
test('the first visit opens the terminal template, with nothing to undo', () => {
  add('kick', 0, 0);
  start(null);
  expect(store.get().project).toEqual(template('terminal'));
  undo();
  expect(store.get().project).toEqual(template('terminal'));
});
test('a later visit opens the autosave', () => {
  const saved = { ...template('print'), media: { source: 'v.mp4', song: null } };
  start(serialise(saved));
  expect(store.get().project).toEqual(saved);
});

test('of several files dropped, the first project, the first video or picture and the first song are opened', () => {
  const f = (name: string, type: string) => new File([], name, { type });
  const files = [f('a.mp3', 'audio/mpeg'), f('notes.txt', 'text/plain'), f('b.mp4', 'video/mp4'), f('c.json', ''), f('d.png', 'image/png'),
    f('e.wav', 'audio/wav'), f('g.json', 'application/json')];
  const { project, source, song } = sortDrop(files);
  expect([project?.name, source?.name, song?.name]).toEqual(['c.json', 'b.mp4', 'a.mp3']);
  expect(sortDrop([f('notes.txt', 'text/plain')]).source?.name).toBe('notes.txt');   // so it is told it is not a video
});
test('a .desin file dropped is a project; paths dropped on the desktop app are sorted by name before any is read', () => {
  const dropped = [{ name: 'beat.wav', type: 'audio/wav', path: '/m/beat.wav' }, { name: 'rose.desin', type: '', path: '/p/rose.desin' }];
  expect(sortDrop(dropped)).toEqual({ project: dropped[1], source: undefined, song: dropped[0] });
});
test('files dropped on the desktop app during an export are not read', async () => {
  const before = store.get().project;
  store.set({ exporting: { done: 0, total: 1 } });
  await openDroppedPaths(['/p/a.desin', '/m/clip.mp4']);   // reading either here would fail and say so
  expect(store.get().message).toBeNull();
  expect(store.get().project).toBe(before);
});
test('a picture that will not open says so', async () => {
  await loadSource(new File(['x'], 'a.png', { type: 'image/png' }));
  expect(store.get().message).toBe("can't open that picture");
  await loadSource(new File(['x'], 'a.mp4', { type: 'video/mp4' }));
  expect(store.get().message).toBe("this browser can't play that video");
});
test('R7: a picture is drawn with its long side no longer than 1920, keeping its shape', () => {
  expect(stillSize(4000, 3000)).toEqual([1920, 1440]);
  expect(stillSize(3000, 4000)).toEqual([1440, 1920]);
  expect(stillSize(8000, 1000)).toEqual([1920, 240]);
  expect(stillSize(640, 480)).toEqual([640, 480]);
});

test('R1: a loose end hanging from a node the project no longer has fits nothing, and changes nothing', () => {
  const g = add('glitch', 0, 0); remove(g);   // as an undo would take it away
  const before = store.get();
  expect(offerFor({ from: g })).toEqual([]);
  expect(offerFor({ at: { to: g, index: 0 } })).toEqual([]);
  expect(offerFor({ at: { node: g, param: 'amount' } })).toEqual([]);
  expect(addFrom('crt', 0, 0, { from: g })).toBe('');
  expect(addFrom('kick', 0, 0, { at: { node: g, param: 'amount' } })).toBe('');
  expect(store.get()).toBe(before);
  expect(canWire(g, { to: 'out', index: 0 })).toBe(false);
  expect(canWire('source', { to: g, index: 0 })).toBe(false);
  expect(canWire('source', { node: g, param: 'amount' })).toBe(false);
});
test('R2: a video\'s own sound does not take the place of a different song the project names', () => {
  restore(serialise({ ...createProject(), bpm: 174, firstBeat: 0.1, media: { source: null, song: 'beat.wav' } }));   // a reload
  const named = store.get().project.media.song;
  expect(replacesSong('video', media.songFrom, named, 'rose.webm', null)).toBe(false);   // rose.webm, with sound, is dropped
  expect(media.songFile).toBeNull();
  expect(store.get().project).toMatchObject({ bpm: 174, firstBeat: 0.1 });
  expect(missingSong()).toBe('beat.wav');
  expect(replacesSong('video', null, 'beat.wav', 'rose.webm', 'v.mp4')).toBe(false);   // likewise after another video
  expect(replacesSong('video', null, 'rose.webm', 'rose.webm', null)).toBe(true);       // the song was this video's own sound
  expect(replacesSong('video', null, null, 'rose.webm', null)).toBe(true);              // the project names no song
  // the song was the sound of the video this one replaces (a.mp4 / a.mp4, reloaded, then b.mp4 dropped): b's sound takes over
  expect(replacesSong('video', null, 'a.mp4', 'b.mp4', 'a.mp4')).toBe(true);
});
test('R3: a song that was the video\'s own sound is asked for unless the video\'s prompt already asks for it', () => {
  restore(serialise({ ...createProject(), media: { source: 'v.mp4', song: 'v.mp4' } }));
  expect(missingSong()).toBeNull();                       // the result shows the video, and asks for v.mp4
  addFrom('fill', 0, 0, { at: { to: 'out', index: 0 } });   // fill -> out: the video is not needed, nothing asks for it
  expect(missingSong()).toBe('v.mp4');
  media.sourceFile = new File([], 'v.mp4');               // dropped: its sound is on its way, or could not be read
  expect(missingSong()).toBeNull();                       // asking for the same file again cannot help
});
test('R4: undo keys are left to the fields you type in', () => {
  expect(hasOwnUndo('textarea', 'textarea')).toBe(true);
  expect(hasOwnUndo('textarea', 'textarea', 'notes')).toBe(true);
  // the formula box takes words the browser never saw typed: its undo is the app's; a text node's box keeps to the same
  expect(hasOwnUndo('textarea', 'textarea', 'formula')).toBe(false);
  expect(hasOwnUndo('textarea', 'textarea', 'Text')).toBe(false);
  expect(hasOwnUndo('textarea', 'textarea', 'amount formula')).toBe(false);   // a slider's formula box: the same
  expect(hasOwnUndo('input', 'text', 'formula')).toBe(true);
  expect(hasOwnUndo('input', 'number')).toBe(true);
  expect(hasOwnUndo('input', 'text')).toBe(true);
  for (const type of ['range', 'checkbox', 'button']) expect(hasOwnUndo('input', type), type).toBe(false);
  expect(hasOwnUndo('button', 'submit')).toBe(false);
  expect(hasOwnUndo('div', '')).toBe(false);
});
test('every node says what it does in one short sentence; every group has a name, a sentence and an icon', () => {
  expect(Object.keys(HINT).sort()).toEqual(Object.keys(REGISTRY).sort());
  for (const [type, text] of Object.entries(HINT)) {
    expect(text, type).toMatch(/\.$/);
    expect(text.length, type).toBeLessThanOrEqual(60);
  }
  // every group the menu has, whether or not a pack has filled it yet
  expect(Object.keys(GROUP).sort()).toEqual([...GROUPS].sort());
  for (const [type, d] of Object.entries(REGISTRY)) expect(GROUPS, type).toContain(d.group);
  for (const [group, { icon }] of Object.entries(GROUP)) expect(Object.keys(PATHS), group).toContain(icon);
});
test('removing a node clears the sentence its card put in the hint line; a refused remove leaves it', () => {
  const k = add('kick', 0, 0);
  hint('pointed at');
  remove(k);
  expect(store.get().hint).toBeNull();
  hint('pointed at');
  remove('out');
  expect(store.get().hint).toBe('pointed at');
});
test('a hint changes neither the project nor the undo history', () => {
  add('kick', 0, 0);
  const { project } = store.get(), steps = history.undo.length;
  expect(store.get().hint).toBeNull();
  hint('x');
  expect(store.get().hint).toBe('x');
  expect(store.get().project).toBe(project); expect(history.undo).toHaveLength(steps);
  hint(null);
  expect(store.get().hint).toBeNull();
});
// a focused element's closest(), for an element inside the given selectors
const around = (...found: string[]) => (selector: string) => selector.split(',').some((s) => found.includes(s.trim()));
test('Space plays from the page, the canvas and the timeline; a field, a button, a card, a wire, the panel, a menu or a dialog keeps it', () => {
  expect(spacePlays('body', '', around())).toBe(true);
  expect(spacePlays('div', '', around('.react-flow__pane'))).toBe(true);
  expect(spacePlays('input', 'range', around('.timeline'))).toBe(true);           // the scrub bar
  expect(spacePlays('div', '', around('.react-flow__node'))).toBe(false);         // a card: the canvas selects it with Space
  expect(spacePlays('path', '', around('.react-flow__edge'))).toBe(false);        // a wire, likewise
  expect(spacePlays('input', 'text', around())).toBe(false);
  expect(spacePlays('input', 'number', around())).toBe(false);
  expect(spacePlays('textarea', 'textarea', around())).toBe(false);
  expect(spacePlays('button', 'submit', around())).toBe(false);                   // Space presses it
  expect(spacePlays('input', 'range', around('.knobs'))).toBe(false);             // a slider in the panel
  expect(spacePlays('div', '', around('[data-radix-popper-content-wrapper]'))).toBe(false);   // a list or right-click menu
  expect(spacePlays('div', '', around('.radial'))).toBe(false);                   // the add menu
  expect(spacePlays('a', '', around('dialog'))).toBe(false);
});
test('R5: undo brings back the names of files not dropped again yet', () => {
  restore(serialise({ ...createProject(), media: { source: 'a.mp4', song: 'beat.wav' } }));
  newProject();
  expect(store.get().project.media).toEqual({ source: null, song: null });
  undo();
  expect(store.get().project.media).toEqual({ source: 'a.mp4', song: 'beat.wav' });
});
test('R8: an opened project\'s song offset is kept inside the loaded song', async () => {
  applyAnalysis({ bpm: 120, firstBeat: 0, hits: none }, 30, 's.mp3');
  await openProject(new File([serialise({ ...createProject(), songOffset: 100 })], 'p.json'));
  expect(store.get().project.songOffset).toBeCloseTo(29.9);
  store.reset();
  await openProject(new File([serialise({ ...createProject(), songOffset: 100 })], 'p.json'));
  expect(store.get().project.songOffset).toBe(100);       // no song: it waits for the song to come back
});

test('a slider\'s wire list holds the numbers and pictures that may drive it, never the node itself or out', () => {
  const g = onOut('glitch'); const k = add('kick', 0, 0); const n = add('noise', 0, 0);
  expect(wireOptions({ node: g, param: 'amount' })).toEqual([
    { id: 'source', name: 'video', family: 'picture' },
    { id: k, name: 'kick', family: 'number' },
    { id: n, name: 'noise', family: 'picture' },
  ]);
});
test('a picture input\'s wire list holds pictures only, never one that would close a loop, and always the one wired now', () => {
  const g = onOut('glitch'); add('kick', 0, 0); const n = add('noise', 0, 0);
  const c = add('crt', 0, 0); wire(g, { to: c, index: 0 });   // c reads g
  expect(canWire('source', { to: g, index: 0 })).toBe(false);   // already wired: nothing to change
  expect(wireOptions({ to: g, index: 0 }).map((o) => o.id)).toEqual(['source', n]);
});
test('disconnect clears every wire into and out of a node, in one store update and one undo step', () => {
  const g = onOut('glitch'); const k = add('kick', 0, 0); const a = onOut('ascii');   // video -> glitch -> ascii -> out
  wire(k, { node: g, param: 'amount' }); wire(g, { node: a, param: 'colour' });
  let updates = 0; const off = store.subscribe(() => updates++);
  disconnectNode(g);
  off();
  const p = store.get().project;
  expect(p.nodes[g].inputs).toEqual([null]); expect(p.nodes[g].params.amount.from).toBeNull();
  expect(p.nodes[a].inputs).toEqual([null]); expect(p.nodes[a].params.colour.from).toBeNull();
  expect(p.nodes.out.inputs).toEqual([a]);
  expect(updates).toBe(1);
  undo();
  expect(store.get().project.nodes[a].params.colour.from).toBe(g); expect(store.get().project.nodes[g].inputs).toEqual(['source']);
  const t = add('time', 0, 0); const before = store.get();
  disconnectNode(t);
  expect(store.get()).toBe(before);
});

// The terminal template (video -> ascii -> glitch -> out, kick on glitch's amount), with ascii also on a mix node's
// amount, and a code node with two variables.
function wiringScene() {
  store.set({ project: template('terminal') });
  const p = store.get().project;
  const [ascii, glitch, k] = (['ascii', 'glitch', 'kick'] as const).map((t) => Object.keys(p.nodes).find((id) => p.nodes[id].type === t)!);
  const mix = add('mix', 0, 0), c = add('code', 0, 0);
  addVariable(c); addVariable(c);
  wire(ascii, { node: mix, param: 'amount' });
  return { ascii, glitch, k, mix, c };
}
test('a number dragged out lights every number param it can drive and a code node\'s + pin, and no picture input', () => {
  const { ascii, k, mix, c } = wiringScene();
  // not glitch's amount: that is kick's already, and a drop there changes nothing; nor kick's own decay
  expect(wireTargets({ from: k })).toEqual(new Set([
    'source p:sound', `${ascii} p:size`, `${ascii} p:green`, `${ascii} p:set`, `${mix} p:amount`, `${mix} p:mode`, `${c} p:a`, `${c} p:b`, `${c} p:+`,
  ]));
});
test('the video dragged out lights every picture input and every param that takes a picture, and nothing on a number node', () => {
  const { ascii, glitch, mix } = wiringScene();
  // not ascii's input: the video is wired there already
  expect(wireTargets({ from: 'source' })).toEqual(new Set([
    `${glitch} in0`, 'out in0', `${mix} in0`, `${mix} in1`,
    `${ascii} p:size`, `${ascii} p:green`, `${ascii} p:set`, `${ascii} p:colour`, `${glitch} p:amount`, `${mix} p:amount`, `${mix} p:mode`,
  ]));
});
test('an input dragged out lights the outputs of pictures that would not make a loop, never its own node\'s or out', () => {
  const { glitch, mix } = wiringScene();
  // not ascii's: it is wired there already
  expect(wireTargets({ at: { to: glitch, index: 0 } })).toEqual(new Set(['source out', `${mix} out`]));
});
test('a code node with eight variables does not light its + pin', () => {
  const { k, c } = wiringScene();
  for (let i = 0; i < 6; i++) addVariable(c);
  const fits = wireTargets({ from: k });
  expect(fits).toContain(`${c} p:h`);
  expect(fits).not.toContain(`${c} p:+`);
});
test('a dragged wire never lights a pin that would make a loop', () => {
  const { ascii, glitch, k, mix, c } = wiringScene();
  // glitch and mix read ascii (mix through a param), so neither may feed it
  expect(wireTargets({ at: { node: ascii, param: 'size' } })).toEqual(new Set(['source out', `${k} out`, `${c} out`]));
  // and glitch's output may not go back into ascii, which feeds it
  expect([...wireTargets({ from: glitch })].filter((pin) => pin.startsWith(`${ascii} `))).toEqual([]);
  expect(wireTargets({ from: glitch })).toContain(`${mix} in0`);
});

// the media library: what is kept, listed, used and found again
const MESSAGE = "That file is in use but couldn't be kept in the library";
const measured = async (_: Blob | string, kind: Kind) => ({ seconds: kind === 'picture' ? 0 : 75, thumb: kind === 'song' ? null : 'data:image/jpeg,x' });
test('files added to the library are listed after the demo pair, newest first, measured; the same file twice is one item', async () => {
  const clip = new File(['clip'], 'a.mp4', { type: 'video/mp4' }), beat = new File(['beat'], 'b.wav', { type: 'audio/wav' });
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  await addToLibrary([clip, new File(['{}'], 'p.json', { type: 'application/json' })], undefined, measured);   // not media: not kept
  now.mockReturnValue(2000);
  await addToLibrary([beat], undefined, measured);
  now.mockRestore();
  const library = store.get().library;
  expect(library.map((i) => [i.name, i.kind, !!i.demo])).toEqual([
    [DEMO.source, 'video', true], [DEMO.song, 'song', true], ['b.wav', 'song', false], ['a.mp4', 'video', false],
  ]);
  expect(library[3]).toEqual({ id: idOf('a.mp4', 4), name: 'a.mp4', kind: 'video', size: 4, added: 1000, seconds: 75, thumb: 'data:image/jpeg,x' });
  expect(library[2]).toMatchObject({ seconds: 75, thumb: null });
  await addToLibrary([clip], undefined, measured);
  expect(store.get().library).toHaveLength(4);
});
test('removing takes an item out of the library, never a demo item', async () => {
  const clip = new File(['clip'], 'a.mp4', { type: 'video/mp4' });
  await addToLibrary([clip], undefined, measured);
  await removeFromLibrary(idOf('a.mp4', 4));
  expect(store.get().library.map((i) => i.name)).toEqual([DEMO.source, DEMO.song]);
  for (const { id } of store.get().library) await removeFromLibrary(id);
  expect(store.get().library.map((i) => i.name)).toEqual([DEMO.source, DEMO.song]);
});
test('a song chosen is kept in the library once it plays; a file that does not open is not kept', async () => {
  decodesSongs();
  const beat = new File(['beat'], 'b.wav', { type: 'audio/wav' });
  await openMedia(beat, 'song');
  expect(media.songFile).toBe(beat);
  await vi.waitFor(() => expect(store.get().library.map((i) => i.name)).toContain('b.wav'));
  await openMedia(new File(['x'], 'c.png', { type: 'image/png' }), 'source');   // node draws no pictures
  expect(store.get().message).toBe("can't open that picture");
  await new Promise((r) => setTimeout(r));
  expect(store.get().library.map((i) => i.name)).not.toContain('c.png');
});
test('a file the library cannot keep is still in use, and says so', async () => {
  decodesSongs();
  setBackend(memory(true));
  const beat = new File(['beat'], 'b.wav', { type: 'audio/wav' });
  await openMedia(beat, 'song');
  await vi.waitFor(() => expect(store.get().message).toBe(MESSAGE));
  expect(media.songFile).toBe(beat);
  expect(store.get().project.media.song).toBe('b.wav');
  // one added in the drawer is not in use
  say(null);
  await addToLibrary([new File(['x'], 'c.wav', { type: 'audio/wav' })], undefined, measured);
  expect(store.get().message).toBe("That file couldn't be kept in the library");
});
test('a project naming a song in the library opens with it, its undo steps kept; a name not there is left to its prompt', async () => {
  decodesSongs();
  const seen = counting();
  await addToLibrary([new File(['beat'], 'beat.wav', { type: 'audio/wav' })], undefined, measured);
  add('kick', 0, 0);
  await openProject(new File([serialise({ ...createProject(), media: { source: null, song: 'beat.wav' } })], 'p.json'));
  expect(media.songFile?.name).toBe('beat.wav');
  expect(missingSong()).toBeNull();
  expect(history.undo).toHaveLength(2);   // the kick, and the open
  await new Promise((r) => setTimeout(r));
  expect(seen.puts).toBe(1);              // not stored again
  store.reset();
  let reads = 0;
  setBackend({ ...memory(), list: async () => { reads++; return []; } });
  restore(serialise({ ...createProject(), media: { source: null, song: 'other.wav' } }));
  const before = store.get().project;
  await relink();
  expect(store.get().project).toBe(before);
  expect(media.songFile).toBeNull();
  expect(missingSong()).toBe('other.wav');
  expect(reads).toBe(1);
  // the demo's names are never looked for: start loads the demo
  restore(serialise({ ...createProject(), media: { source: DEMO.source, song: DEMO.song } }));
  await relink();
  expect(reads).toBe(1);
});
// a library that counts what is stored in it
function counting(): { puts: number } {
  const lib = memory(), seen = { puts: 0 };
  setBackend({ ...lib, put: (item, file) => { seen.puts++; return lib.put(item, file); } });
  return seen;
}
test('a song used from the library becomes the song, and is not stored again', async () => {
  decodesSongs();
  const seen = counting();
  await addToLibrary([new File(['beat'], 'beat.wav', { type: 'audio/wav' })], undefined, measured);
  const [item] = store.get().library.filter((i) => !i.demo);
  await useFromLibrary(item.id);
  expect(media.songFile?.name).toBe('beat.wav');
  expect(store.get().project.media.song).toBe('beat.wav');
  await new Promise((r) => setTimeout(r));
  expect(seen.puts).toBe(1);
  // removed meanwhile, in another tab: said, and the list read again
  setBackend(memory());
  await useFromLibrary(item.id);
  expect(store.get().message).toBe('That item is no longer in the library');
  expect(store.get().library.map((i) => i.name)).toEqual([DEMO.source, DEMO.song]);
});
// A browser's video element, enough for loadSource: 640 x 360, `seconds` long, loaded only when the test says so. The
// loads waiting, in the order they were asked for.
function playsVideos(seconds: number): (() => void)[] {
  const waiting: (() => void)[] = [];
  vi.stubGlobal('document', {
    createElement: () => {
      let loaded = () => {};
      return {
        videoWidth: 640, videoHeight: 360, duration: seconds, pause() {}, removeAttribute() {}, load() {},
        addEventListener(event: string, f: () => void) { if (event === 'loadeddata') loaded = f; },
        set src(_: string) { waiting.push(() => loaded()); },
      };
    },
  });
  return waiting;
}
test('relink loads the media and leaves the project as it was: a bare graph keeps the length set, and the undo steps', async () => {
  const waiting = playsVideos(12);
  await addToLibrary([new File(['clip'], 'clip.mp4', { type: 'video/mp4' })], undefined, measured);
  restore(serialise({ ...createProject(), media: { source: 'clip.mp4', song: null } }));   // video into out, nothing else
  setDuration(30);
  const project = store.get().project, steps = history.undo;
  const run = relink();
  await vi.waitFor(() => expect(waiting).toHaveLength(1));
  waiting[0](); await run;
  expect(media.sourceFile?.name).toBe('clip.mp4');
  expect(store.get().project).toEqual(project);   // a dropped clip would set its own 12 s
  expect(history.undo).toBe(steps);
});
test('a video dropped while relink loads the library\'s copy wins, whichever loads first, and clears the undo steps', async () => {
  const waiting = playsVideos(12);
  await addToLibrary([new File(['clip'], 'clip.mp4', { type: 'video/mp4' })], undefined, measured);
  const mine = new File(['mine'], 'mine.mp4', { type: 'video/mp4' });
  for (const first of [0, 1]) {   // 0: relink's copy loads first; 1: the dropped one does
    store.reset(); Object.assign(media, { sourceFile: null, video: null }); waiting.length = 0;
    restore(serialise({ ...createProject(), media: { source: 'clip.mp4', song: null } }));
    add('kick', 0, 0);
    const run = relink();
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    const drop = loadSource(mine);
    const loads = [run, drop];
    waiting[first](); await loads[first];
    waiting[1 - first](); await loads[1 - first];
    expect(media.sourceFile, `first ${first}`).toBe(mine);
    expect(store.get().project.media.source).toBe('mine.mp4');
    expect(history.undo, `first ${first}`).toEqual([]);   // a dropped file clears them; relink does not put them back
  }
});
test('relink takes the newest of the items with the name the project gives', async () => {
  decodesSongs();
  const lib = memory(); setBackend(lib);
  const older = new File(['older'], 'beat.wav', { type: 'audio/wav' }), newer = new File(['new'], 'beat.wav', { type: 'audio/wav' });
  const item = (f: File, added: number): Item => ({ id: idOf(f.name, f.size), name: f.name, kind: 'song', size: f.size, added, seconds: 0, thumb: null });
  await lib.put(item(older, 1000), older); await lib.put(item(newer, 2000), newer);   // listed oldest first
  restore(serialise({ ...createProject(), media: { source: null, song: 'beat.wav' } }));
  await relink();
  expect(media.songFile).toBe(newer);
});
test('undo and redo find a project\'s media in the library, keeping the undo steps', async () => {
  decodesSongs();
  const beat = new File(['beat'], 'beat.wav', { type: 'audio/wav' });
  await addToLibrary([beat], undefined, measured);
  // undo: a New taken back brings back a project naming a song not loaded
  restore(serialise({ ...createProject(), media: { source: null, song: 'beat.wav' } }));
  newProject();
  undo();
  await vi.waitFor(() => expect(media.songFile?.name).toBe('beat.wav'));
  await new Promise((r) => setTimeout(r));
  expect(history.redo).toHaveLength(1);
  // redo: an open taken back and done again, its song put in the library in between
  store.reset(); setBackend(memory());
  await openProject(new File([serialise({ ...createProject(), media: { source: null, song: 'beat.wav' } })], 'p.json'));
  expect(missingSong()).toBe('beat.wav');
  await addToLibrary([beat], undefined, measured);
  undo(); redo();
  await vi.waitFor(() => expect(media.songFile?.name).toBe('beat.wav'));
  await new Promise((r) => setTimeout(r));
  expect(history.undo).toHaveLength(1);
});
test('a file with no type is sorted by its name, as the library sorts it', async () => {
  const webm = new File(['x'], 'a.webm', { type: '' }), mp3 = new File(['x'], 'b.mp3', { type: '' });
  expect(sortDrop([new File([], 'notes.txt', { type: 'text/plain' }), mp3, webm])).toEqual({ project: undefined, source: webm, song: mp3 });
  await loadSource(webm);
  expect(store.get().message).toBe("this browser can't play that video");   // node plays none; not "not a video"
});

// the desktop app: a project file on disk, read by the real code; and what Save wrote, as [path, length]
const onDisk = (path: string, p: Project) =>
  readPath(path, async () => ({ exists: async () => true, readFile: async () => new TextEncoder().encode(serialise(p)) }));
const lasting = (duration: number): Project => ({ ...createProject(), duration });
const writes = () => desktop.written.map(([path, text]) => [path, JSON.parse(text).duration]);
test('in the app, Save writes the project on screen to the file it came from, through undo and redo', async () => {
  desktop.on = true;
  await openProject(await onDisk('/p/A.desin', lasting(11)));
  await openProject(await onDisk('/p/B.desin', lasting(22)));
  expect(desktop.title).toBe('/p/B.desin');
  undo();
  expect(desktop.title).toBe('/p/A.desin');
  await saveProject();
  redo();
  expect(desktop.title).toBe('/p/B.desin');
  await saveProject();
  expect(desktop.asked).toEqual([]);
  expect(writes()).toEqual([['/p/A.desin', 11], ['/p/B.desin', 22]]);
  expect(store.get().recent).toEqual(['/p/B.desin', '/p/A.desin']);   // undo and redo do not reorder it
});
test('in the app, New leaves the project with no file, so Save asks; undoing New brings the file back', async () => {
  desktop.on = true;
  await openProject(await onDisk('/p/A.desin', lasting(11)));
  newProject();
  expect(desktop.title).toBeNull();
  await saveProject();   // asked, and cancelled: nothing written
  expect([desktop.asked, desktop.written]).toEqual([['Untitled.desin'], []]);
  undo();
  await saveProject();
  expect(writes()).toEqual([['/p/A.desin', 11]]);
  // Save as asks, offering the file's own place, and the project moves to the file chosen
  desktop.answer = '/p/C.desin';
  await saveProject(true);
  expect(desktop.asked.at(-1)).toBe('/p/A.desin');
  expect(desktop.title).toBe('/p/C.desin');
});
test('in the app, Save as moves every step of the project to the file chosen: an undo after it still saves there', async () => {
  desktop.on = true;
  await openProject(await onDisk('/p/A.desin', lasting(11)));
  setDuration(13); add('kick', 0, 0);   // two edits
  desktop.answer = '/p/C.desin';
  await saveProject(true);
  undo();
  expect(desktop.title).toBe('/p/C.desin');
  await saveProject();
  expect(desktop.asked).toEqual(['/p/A.desin']);   // Save as only
  expect(writes()).toEqual([['/p/C.desin', 13], ['/p/C.desin', 13]]);
  expect(desktop.written[1][1]).not.toContain('"kick"');   // the undone state, written to C, never to A
});
test('in the app, a new project saved once keeps its file through undo to before the save', async () => {
  desktop.on = true;
  newProject();
  setDuration(12); add('kick', 0, 0);
  desktop.answer = '/p/C.desin';
  await saveProject();
  add('time', 0, 0);
  undo(); undo();
  expect(desktop.title).toBe('/p/C.desin');
  await saveProject();
  expect(desktop.asked).toEqual(['Untitled.desin']);   // the first Save only
  expect(writes()).toEqual([['/p/C.desin', 12], ['/p/C.desin', 12]]);
});
test('in the app, undo while a Save is being written leaves the file with the document saved', async () => {
  desktop.on = true;
  await openProject(await onDisk('/p/A.desin', lasting(11)));
  newProject();
  setDuration(12);   // one edit
  desktop.answer = '/p/C.desin';
  let write = () => {};
  desktop.held = new Promise((r) => { write = r; });
  const saving = saveProject();
  await new Promise((r) => setTimeout(r));   // C chosen, and being written
  undo(); undo();   // back past the New, to A
  write(); await saving;
  expect(desktop.title).toBe('/p/A.desin');
  await saveProject();
  redo(); redo();
  expect(desktop.title).toBe('/p/C.desin');
  await saveProject();
  expect(desktop.asked).toEqual(['Untitled.desin']);   // the first Save only
  expect(writes()).toEqual([['/p/C.desin', 12], ['/p/A.desin', 11], ['/p/C.desin', 12]]);
});
test('in the app, a library item dragged out of the drawer is used once, whether the window or the page hears the drop', async () => {
  decodesSongs();
  const lib = memory();
  let reads = 0;
  setBackend({ ...lib, file: (id) => { reads++; return lib.file(id); } });
  await addToLibrary([new File(['beat'], 'beat.wav', { type: 'audio/wav' })], undefined, measured);
  const id = idOf('beat.wav', 4);
  desktop.on = true;
  dragItem(id); windowDrag('drop', []); dropItem(id);           // the window hears it first
  dragItem(id); dropItem(id); windowDrag('drop', []);           // the page does
  dragItem(id); windowDrag('leave', []); windowDrag('drop', []);   // dragged out of the window, or cancelled
  expect(reads).toBe(2);
  desktop.on = false;
  dropItem(id);   // the web uses the drop the page hears, as before
  expect(reads).toBe(3);
  await vi.waitFor(() => expect(media.songFile?.name).toBe('beat.wav'));
  await new Promise((r) => setTimeout(r));
});
test('each file relink looks for stands alone: a song that cannot be read leaves the video to load', async () => {
  const waiting = playsVideos(12);
  const lib = memory();
  setBackend({ ...lib, file: async (id) => { if (id.endsWith('beat.wav')) throw new Error('unreadable'); return lib.file(id); } });
  await addToLibrary([new File(['clip'], 'clip.mp4', { type: 'video/mp4' }), new File(['beat'], 'beat.wav', { type: 'audio/wav' })], undefined, measured);
  restore(serialise({ ...createProject(), media: { source: 'clip.mp4', song: 'beat.wav' } }));
  const run = relink();
  await vi.waitFor(() => expect(waiting).toHaveLength(1));
  waiting[0](); await run;
  expect(media.sourceFile?.name).toBe('clip.mp4');
  expect(missingSong()).toBe('beat.wav');
});

test('a slider\'s formula, typed, is one undo step a burst; taking it away is another', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(5000);
  const g = onOut('glitch');
  const amount = () => store.get().project.nodes[g].params.amount;
  for (const typed of ['k', 'ki', '', 'k', 'kick']) setSliderFormula(g, 'amount', typed);
  expect(amount()).toEqual({ start: 0.5, end: 1, from: null, code: 'kick' });
  setSliderFormula(g, 'amount', null);
  expect(amount()).toStrictEqual({ start: 0.5, end: 1, from: null });
  undo(); expect(amount().code).toBe('kick');
  undo(); expect(amount()).toStrictEqual({ start: 0.5, end: null, from: null });
  redo(); redo(); expect(amount()).toStrictEqual({ start: 0.5, end: 1, from: null });
  now.mockRestore();
});

const SONG: Timing = { bpm: 120, firstBeat: 0, songOffset: 0, hits: { kick: [0.6, 1.1, 2.3], snare: [], hat: [] } };
test('a code node with no variables moves into the sliders it drives, which keep their marks and values, in one undo step', () => {
  const g = onOut('glitch'), r = add('text', 0, 0), a = add('add', 0, 0), c = add('code', 0, 0);
  const code = 'within(bar, 0.25, 1) * kick';
  setCodeText(c, code);
  wire(c, { node: g, param: 'amount' }); setSlider(g, 'amount', { start: 0.2, end: 0.8 });
  wire(c, { node: r, param: 'type' }); wire(c, { node: a, param: 'a' });
  const before = store.get().project, steps = history.undo.length;
  const values = (p: Project) => [0, 0.7, 1.2, 2.4].flatMap((t) =>
    [drivesOf(p, g, t, SONG).amount.value, drivesOf(p, r, t, SONG).type.value, numberValue(p, a, t, SONG)]);
  expect(canFold(c)).toBe(true);
  expect(foldCode(c)).toBe(true);
  const p = store.get().project;
  expect(p.nodes[c]).toBeUndefined();
  expect(p.nodes[g].params.amount).toEqual({ start: 0.2, end: 0.8, from: null, code });
  expect(p.nodes[r].params.type).toEqual({ start: 1, end: 0, from: null, code });   // type starts at its max: its second mark is the min
  expect(p.nodes[a].params.a).toEqual({ start: 0, end: null, from: null, code });
  expect(values(p)).toEqual(values(before));
  expect(values(p).some((v) => v !== values(p)[0])).toBe(true);   // the values move
  expect(history.undo).toHaveLength(steps + 1);
  undo(); expect(store.get().project).toEqual(before);
});
test('a code node with variables, a loop or a formula that does not work, or one feeding a variable or nothing, stays', () => {
  const driving = (code: string) => {
    const id = add('code', 0, 0);
    setCodeText(id, code);
    wire(id, { node: add('glitch', 0, 0), param: 'amount' });
    return id;
  };
  const vars = driving('a * 2'); addVariable(vars);
  const intoCode = driving('beat'); wire(intoCode, { node: add('code', 0, 0), param: '+' });
  const intoText = driving('beat'); wire(intoText, { node: add('text', 0, 0), param: '+' });
  const loop = driving('n = 0\nfor i in 1..4 { n += i }\nn'), broken = driving('sin('), alone = add('code', 0, 0);
  const kick = add('kick', 0, 0); wire(kick, { node: add('glitch', 0, 0), param: 'amount' });
  for (const id of [vars, intoCode, intoText, loop, broken, alone, kick, 'ghost']) {
    const p = store.get().project;
    expect(canFold(id), id).toBe(false);
    expect(foldCode(id), id).toBe(false);
    expect(store.get().project).toBe(p);
  }
});
test('a slider\'s formula pulled out is a code node beside it, wired in, the marks kept, in one undo step', () => {
  const g = onOut('glitch'); place(g, 480, 96);
  setSliderFormula(g, 'amount', 'kick * 2'); setSlider(g, 'amount', { start: 0.2 });
  const before = store.get().project, steps = history.undo.length;
  const c = pullFormula(g, 'amount');
  const p = store.get().project;
  expect(p.nodes[c]).toMatchObject({ type: 'code', code: 'kick * 2', vars: [] });
  expect(p.nodes[c].x).toBeLessThan(480);
  expect(p.nodes[g].params.amount).toStrictEqual({ start: 0.2, end: 1, from: c });
  for (const t of [0.5, 0.6, 0.8]) expect(drivesOf(p, g, t, SONG)).toEqual(drivesOf(before, g, t, SONG));
  expect(store.get().selected).toBe(c);
  expect(history.undo).toHaveLength(steps + 1);
  undo(); expect(store.get().project).toEqual(before);
  // a slider with no formula, or none to pull out of, gives nothing
  const back = store.get().project;
  for (const [node, param] of [[g, 'nope'], ['source', 'sound'], ['ghost', 'amount']]) {
    expect(pullFormula(node, param)).toBe('');
    expect(store.get().project).toBe(back);
  }
});

test('a slider holding a formula shows it in a box, with the parser\'s message under it, between low and high', () => {
  const g = onOut('glitch'), a = add('add', 0, 0);
  const row = (node: NodeId, param: string) => {
    const p = store.get().project, n = p.nodes[node];
    return renderToStaticMarkup(createElement(Knob, { project: p, node: n, d: shownParams(n).find((d) => d.name === param)! }));
  };
  setSliderFormula(g, 'amount', 'sin(');
  const html = row(g, 'amount');
  expect(html).toMatch(/<button class="word" aria-pressed="true"><svg [^>]*>.*?<\/svg><span>Formula<\/span><\/button><textarea class="formula" aria-label="amount formula"[^>]*>sin\(<\/textarea>/);
  expect(html).toContain('<span class="error">line 1: missing bracket</span>');
  expect(html).toContain('<span>Pull out as a node</span>');
  expect(html.match(/aria-label="amount (low|high)"/g)).toEqual(['aria-label="amount low"', 'aria-label="amount high"']);
  expect(html).not.toContain('Over time');
  setSliderFormula(g, 'amount', 'for i in 1..2 { i }');
  expect(row(g, 'amount')).toContain('<span class="error">Loops need a code node.</span>');
  setSliderFormula(g, 'amount', 'beat');
  expect(row(g, 'amount')).not.toContain('class="error"');
  // a number node takes the value as it is: no slider
  setSliderFormula(a, 'a', 'beat');
  expect(row(a, 'a')).not.toContain('type="range"');
});

// The test set-up has no DOM (vitest's node environment, and no jsdom), so a row cannot be mounted and its box focused:
// this follows the one piece that decides whether the box is up through what focusing and emptying a formula do to it.
test('a formula emptied while its box is focused keeps the box until the box is left', () => {
  const g = onOut('glitch');
  setSliderFormula(g, 'amount', 'kick');                 // a formula typed earlier, or opened from a file
  const code = () => store.get().project.nodes[g].params.amount.code;
  let held = false;                                      // nothing pressed: the box is up for the formula alone
  expect(boxShown(code(), held)).toBe(true);
  held = true;                                           // the box is focused
  setSliderFormula(g, 'amount', '');                     // Backspace to empty: the formula is gone
  expect(code()).toBeUndefined();
  expect(boxShown(code(), held)).toBe(true);             // the box stays to be typed in again
  setSliderFormula(g, 'amount', 'k');
  expect(boxShown(code(), held)).toBe(true);
  setSliderFormula(g, 'amount', '');
  held = false;                                          // left empty: the box goes, and the wire list is back
  expect(boxShown(code(), held)).toBe(false);
});

// frames
test('a frame added goes round the selected node, with room for its name, else 400 x 300 at the middle of the view; it is selected', () => {
  const k = add('kick', 480, 320);   // selected
  const steps = history.undo.length;
  addFrame();
  const p = store.get().project;
  expect(p.frames).toEqual({ f1: { id: 'f1', name: '', ...frameAround(p, [k]) } });
  expect(p.frames!.f1).toMatchObject({ x: 448, y: 272, w: 240 });
  expect(store.get().selected).toBe('f1');
  expect(history.undo).toHaveLength(steps + 1);
  select(null);
  addFrame({ x: 1000, y: 500 });
  expect(store.get().project.frames!.f2).toEqual({ id: 'f2', name: '', x: 800, y: 352, w: 400, h: 300 });
  expect(store.get().selected).toBe('f2');
});
test('a frame is renamed, resized, moved with what it holds and removed, each one undo step; removed, its nodes stay', () => {
  const k = add('kick', 480, 320);
  addFrame();
  const steps = history.undo.length;
  renameFrame('f1', 'beat'); renameFrame('f1', 'beats');   // a burst of typing is one step
  expect(store.get().project.frames!.f1.name).toBe('beats');
  expect(history.undo).toHaveLength(steps + 1);
  resizeFrame('f1', { w: 600, h: 200 });
  expect(store.get().project.frames!.f1).toMatchObject({ x: 448, y: 272, w: 600, h: 200 });
  expect(history.undo).toHaveLength(steps + 2);
  moveFrame('f1', 448 + 160, 272 - 32); moveFrame('f1', 448 + 160, 272);   // a burst of arrow keys is one step too
  expect(store.get().project.nodes[k]).toMatchObject({ x: 640, y: 320 });
  expect(history.undo).toHaveLength(steps + 3);
  undo();
  expect(store.get().project.nodes[k]).toMatchObject({ x: 480, y: 320 });
  expect(store.get().selected).toBe('f1');   // still there, so still selected
  redo();
  removeFrame('f1');
  expect(store.get().project).not.toHaveProperty('frames');
  expect(store.get().project.nodes[k]).toMatchObject({ x: 640, y: 320 });
  expect(store.get().selected).toBeNull();
  expect(history.undo).toHaveLength(steps + 4);
  undo();
  expect(store.get().project.frames!.f1.name).toBe('beats');
});

// project folders, in the app: what Save wrote, as [path, media]
const savedMedia = () => desktop.written.map(([path, text]) => [path, JSON.parse(text).media]);
const clipOnDisk = () => readPath('/m/clip.mp4', async () => ({ exists: async () => true, readFile: async () => new Uint8Array([1]) }));
test('in the app, a new project is a folder in the projects folder, written at once with its video linked in and titled with its name', async () => {
  desktop.on = true;
  store.set({ projectsFolder: '/p', project: { ...createProject(), media: { source: 'clip.mp4', song: null } } });
  media.sourceFile = await clipOnDisk();   // the video on screen, read from disk; New keeps it
  expect(await newFolderProject(' Rose ', 'neon')).toBeNull();
  expect(desktop.made).toEqual(['/p/Rose']);
  expect(desktop.linked).toEqual([['/m/clip.mp4', '/p/Rose/Rose.desin']]);
  expect(savedMedia()).toEqual([['/p/Rose/Rose.desin', { source: 'clip.mp4', song: null, sourcePath: 'media/clip.mp4' }]]);
  expect(Object.values(store.get().project.nodes).some((n) => n.type === 'edge')).toBe(true);   // the template's graph
  expect([desktop.title, desktop.titledFolder]).toEqual(['/p/Rose/Rose.desin', true]);
  expect(store.get().recent).toEqual([]);   // listed in its folder, not among the recent files
  await saveProject();   // Save asks nothing
  expect([desktop.asked, desktop.written.map(([path]) => path)]).toEqual([[], ['/p/Rose/Rose.desin', '/p/Rose/Rose.desin']]);
});
test('in the app, a new project\'s name that cannot be used says why, and nothing is made or written', async () => {
  desktop.on = true;
  desktop.taken = ['rose'];
  store.set({ projectsFolder: '/p' });
  const before = store.get().project;
  expect(await newFolderProject('Rose', 'empty')).toBe('taken');
  expect(await newFolderProject('a:b', 'empty')).toBe('character');
  expect(await newFolderProject('', 'empty')).toBe('length');
  expect([desktop.made, desktop.written, store.get().project]).toEqual([[], [], before]);
});
test('in the app, a folder project saves its media linked in and named inside it, and exports into its exports folder; a lone file as before', async () => {
  desktop.on = true;
  desktop.folders = ['/p/rose/rose.desin'];
  await openProject(await onDisk('/p/rose/rose.desin', lasting(11)));
  expect([desktop.title, desktop.titledFolder, store.get().recent]).toEqual(['/p/rose/rose.desin', true, []]);
  media.sourceFile = await clipOnDisk();
  await saveProject();
  expect(savedMedia()).toEqual([['/p/rose/rose.desin', { source: null, song: null, sourcePath: 'media/clip.mp4' }]]);
  const exporter = { canExport: () => true, exportMp4: async () => { throw new Error('asked first'); }, download: () => {} };
  await exportVideo(exporter);
  expect(desktop.asked).toEqual(['/p/rose/exports/rose.mp4']);
  // a link that cannot be made leaves the file where it is, named by its whole path: the project is still saved
  desktop.linkFails = true;
  await saveProject();
  expect(savedMedia()[1]).toEqual(['/p/rose/rose.desin', { source: null, song: null, sourcePath: '/m/clip.mp4' }]);
  expect(store.get().message).toBe("clip.mp4 couldn't be put in the project folder");   // and it says so
  desktop.linkFails = false;
  // a lone project file
  await openProject(await onDisk('/p/A.desin', lasting(12)));
  expect([desktop.title, desktop.titledFolder, store.get().recent]).toEqual(['/p/A.desin', false, ['/p/A.desin']]);
  await saveProject();
  await exportVideo(exporter);
  expect(savedMedia()[2]).toEqual(['/p/A.desin', { source: null, song: null, sourcePath: '/m/clip.mp4' }]);
  expect(desktop.asked.at(-1)).toBe('/p/A.mp4');
  expect(desktop.linked).toHaveLength(1);
});
test('in the app, a folder project reads its media from inside its folder; a file it cannot read is named in the message line, and the project opens', async () => {
  decodesSongs();
  desktop.on = true;
  desktop.folders = ['/p/rose/rose.desin'];
  desktop.files = { '/p/rose/media/beat 2.wav': 'beat' };   // a link numbered: the project names its file beat.wav
  const named = { source: 'clip.mp4', song: 'beat.wav', sourcePath: 'media/clip.mp4', songPath: 'media/beat 2.wav' };
  await openProject(await onDisk('/p/rose/rose.desin', { ...lasting(11), media: named }));
  expect(store.get().project.duration).toBe(11);
  expect([media.songFile?.name, pathOf(media.songFile!)]).toEqual(['beat.wav', '/p/rose/media/beat 2.wav']);
  expect(store.get().project.media.song).toBe('beat.wav');
  expect(store.get().message).toBe('clip.mp4 is missing');
  // both gone
  desktop.files = {};
  await openProject(await onDisk('/p/rose/rose.desin', { ...lasting(12), media: { ...named, song: 'drums.wav', songPath: 'media/drums.wav' } }));
  expect(store.get().message).toBe('clip.mp4 and drums.wav are missing');
  // a lone project whose file has gone still just asks for it, as before
  await openProject(await onDisk('/p/A.desin', { ...lasting(13), media: { source: 'clip.mp4', song: null, sourcePath: '/m/clip.mp4' } }));
  expect(store.get().message).toBeNull();
  // a path not named after the file the project names is not read: that file was replaced since
  desktop.files = { '/p/rose/media/other.mp4': 'x' };
  const read = vi.fn();
  vi.stubGlobal('document', { createElement: () => { read(); return { addEventListener() {}, set src(_: string) {} }; } });
  await openProject(await onDisk('/p/rose/rose.desin', { ...lasting(14), media: { ...named, song: null, songPath: undefined, sourcePath: 'media/other.mp4' } }));
  expect(read).not.toHaveBeenCalled();
});
test('in the app, the projects folder is chosen in the folder dialog, kept, and its projects listed', async () => {
  desktop.on = true;
  const rose: FolderProject = { name: 'rose', path: '/me/desin/rose/rose.desin', changed: 1 };
  desktop.listing = { '/me/desin': [rose] };
  await chooseProjectsFolder();   // cancelled
  expect([store.get().projectsFolder, desktop.kept]).toEqual([null, null]);
  desktop.answer = '/me/desin';
  await chooseProjectsFolder();
  expect([store.get().projectsFolder, desktop.kept, store.get().projects]).toEqual(['/me/desin', '/me/desin', [rose]]);
});
test('in the app, a Save pressed while one is being written waits for it, then writes the project as it was pressed; a project made meanwhile too', async () => {
  desktop.on = true;
  await openProject(await onDisk('/p/A.desin', lasting(11)));
  media.sourceFile = await clipOnDisk();
  const other = await readPath('/m/other.mp4', async () => ({ exists: async () => true, readFile: async () => new Uint8Array([1]) }));
  let write = () => {};
  desktop.held = new Promise((r) => { write = r; });
  const first = saveProject();
  setDuration(13);   // an edit while A is being written, then Save again
  const second = saveProject();
  media.sourceFile = other;   // another video loaded before the second's turn: it writes the one loaded when pressed
  store.set({ projectsFolder: '/p' });
  const made = newFolderProject('Rose', 'empty');
  await new Promise((r) => setTimeout(r));
  expect(desktop.written).toEqual([]);   // none is written before the first is done
  write(); await Promise.all([first, second, made]);
  expect(writes().slice(0, 2)).toEqual([['/p/A.desin', 11], ['/p/A.desin', 13]]);
  expect(savedMedia().slice(0, 2).map(([, m]) => m.sourcePath)).toEqual(['/m/clip.mp4', '/m/clip.mp4']);
  expect(desktop.written.map(([path]) => path).slice(2)).toEqual(['/p/Rose/Rose.desin']);
});
test('the desktop start screen: with no projects folder, choosing one; with one, its projects and its actions; under them the recent files not listed', () => {
  // each button's first words, and the title
  const shown = () => {
    const html = renderToStaticMarkup(createElement(StartDialog, { ref: { current: null }, onClose: () => {} }));
    return [/<h2[^>]*>(.*?)<\/h2>/.exec(html)![1], ...[...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1].split(/<[^>]+>/).find(Boolean))];
  };
  // the web's: the templates for live after the others
  const forLive = (live: boolean) => TEMPLATES.filter((t) => t.id.startsWith('live-') === live).map((t) => t.name);
  expect(shown()).toEqual(['Start from', ...forLive(false), ...forLive(true), 'Cancel']);
  desktop.on = true;
  store.set({ recent: ['/x/lone.desin', '/p/rose/rose.desin'] });
  expect(shown()).toEqual(['Projects', 'Choose a projects folder', 'lone.desin', 'rose.desin', 'Cancel']);
  store.set({ projectsFolder: '/p', projects: [
    { name: 'tape', path: '/p/tape/tape.desin', changed: 2 }, { name: 'rose', path: '/p/rose/rose.desin', changed: 1 },
  ] });
  expect(shown()).toEqual(['Projects', 'tape', 'rose', 'New project', 'Open another', 'Change folder', 'lone.desin', 'Cancel']);
});

// Live, with the input stubbed: one the browser grants at once, as a fake microphone is; each start makes a real
// analysis at 48 kHz. `stops` counts the inputs let go, `ended` is what an input calls when its sound stops by itself.
function granted() {
  const got = { opened: [] as Input[], stops: 0, ended: () => {}, analysis: null as LiveAnalysis | null };
  const open = async (input: Input, ended: () => void): Promise<Listening> => {
    got.opened.push(input); got.ended = ended;
    const analysis = got.analysis = new LiveAnalysis(48000);
    return { analysis, stop: () => { got.stops++; } };
  };
  return { got, open };
}
test('live: starting plays from 0, stopping lets the input go, pauses and rewinds; neither touches the project or its history', async () => {
  const { got, open } = granted();
  setDuration(12);
  const project = store.get().project, steps = history.undo.length;
  seek(4);
  await startLive('mic', open);
  expect([store.get().live, store.get().playing, clock.t, got.opened]).toEqual([{ input: 'mic', shuffle: 0, shuffleSet: null }, true, 0, ['mic']]);
  await startLive('tab', open);   // live already: nothing
  expect(got.opened).toEqual(['mic']);
  clock.t = 30;
  stopLive();
  expect([store.get().live, store.get().playing, clock.t, got.stops]).toEqual([null, false, 0, 1]);
  stopLive();                     // not live: nothing
  expect(got.stops).toBe(1);
  expect([store.get().project, history.undo.length]).toEqual([project, steps]);
});
test('live: two presses while the browser is asking open one input', async () => {
  const { got, open } = granted();
  await Promise.all([startLive('mic', open), startLive('mic', open)]);
  expect(got.opened).toEqual(['mic']);
});
test('live: a refusal leaves live off and says why', async () => {
  const cases: [Input, NotListening, string][] = [
    ['mic', 'refused', 'the microphone was not allowed'], ['tab', 'refused', 'sharing was not allowed'],
    ['tab', 'silent', 'that share has no sound: share again and tick its sound'], ['mic', 'missing', 'no microphone was found'],
    ['mic', 'old', 'live sound needs a newer browser'],
  ];
  for (const [input, why, said] of cases) {
    await startLive(input, async () => why);
    expect([store.get().live, store.get().playing, store.get().message], why).toEqual([null, false, said]);
  }
});
test("live: the timing is the sound's own while live, and the project's song's otherwise", async () => {
  applyAnalysis({ bpm: 100, firstBeat: 0.2, hits: { kick: [1], snare: [], hat: [] } }, 30, 'song.mp3');
  setSongOffset(4);
  const song = timing();
  expect(song).toEqual({ bpm: 100, firstBeat: 0.2, songOffset: 4, hits: { kick: [1], snare: [], hat: [] } });
  const { got, open } = granted();
  await startLive('mic', open);
  expect(timing()).toEqual({ bpm: 120, firstBeat: 0, songOffset: 0, hits: { kick: [], snare: [], hat: [] } });
  for (const band of ['kick', 'snare', 'hat'] as const) expect(timing().hits[band]).toBe(got.analysis!.timing().hits[band]);   // the live hits
  stopLive();
  expect(timing()).toEqual(song);
});
test('live: the playhead is the time heard wrapped by the length, and the timing carries what was wrapped off', async () => {
  setDuration(3);
  const { got, open } = granted();
  await startLive('mic', open);
  got.analysis!.push(new Float32Array(48000 * 7.5));   // 7.5 s heard
  followLive();
  expect([clock.t, timing().songOffset]).toEqual([1.5, 6]);   // the second pass's 1.5 s, the beat at 7.5 s
  store.set({ project: { ...store.get().project, duration: 0 } });
  followLive();
  expect([clock.t, timing().songOffset]).toEqual([7.5, 0]);   // no length: the whole of it
});
test('live: a hit arriving hands out new hits holding the same arrays, so count, total and normalize are worked out again; else the same', async () => {
  const { got, open } = granted();
  await startLive('mic', open);
  timing();
  stopLive();
  await startLive('mic', open);   // another input's hits are its own, though it has as many (none)
  const own = got.analysis!.timing().hits, before = timing().hits;
  expect(before.kick).toBe(own.kick);
  expect(timing().hits).toBe(before);
  const count = add('count', 0, 0);
  wire(add('kick', 0, 0), { node: count, param: 'a' });
  const p = store.get().project;
  expect(numberValue(p, count, 1.2, timing())).toBe(0);
  // a kick at 1 s: a 60 Hz sine dying in about 40 ms, faded in over 2 ms
  const x = new Float32Array(48000 * 1.5);
  for (let i = 0; i < 0.25 * 48000; i++) x[48000 + i] = Math.min(1, i / 96) * 0.9 * Math.sin((2 * Math.PI * 60 * i) / 48000) * Math.exp(-i / 48000 / 0.04);
  got.analysis!.push(x);
  expect(own.kick).toHaveLength(1);
  const after = timing().hits;
  expect(after).not.toBe(before);
  expect([after.kick, after.snare, after.hat].every((h, i) => h === [own.kick, own.snare, own.hat][i])).toBe(true);
  expect(timing().hits).toBe(after);
  expect(numberValue(p, count, 1.2, timing())).toBe(1);   // worked out again, with the kick
});
test('live: the sound stopping by itself stops live and says so', async () => {
  const { got, open } = granted();
  await startLive('tab', open);
  got.ended();
  expect([store.get().live, store.get().playing, store.get().message, got.stops]).toEqual([null, false, 'the sound stopped', 1]);
});
test('live: export is refused while live; a new or opened project stops it first, an unreadable file does not', async () => {
  const { got, open } = granted();
  await startLive('mic', open);
  let runs = 0;
  await exportVideo({ canExport: () => true, download() {}, exportMp4: async () => { runs++; return { blob: new Blob([]), frames: 0 }; } });
  expect([runs, store.get().exporting, store.get().live]).toEqual([0, null, { input: 'mic', shuffle: 0, shuffleSet: null }]);
  newProject('empty');
  expect([store.get().live, got.stops]).toEqual([null, 1]);
  await startLive('mic', open);
  await openProject(new File(['nope'], 'b.json'));
  expect(store.get().live).toEqual({ input: 'mic', shuffle: 0, shuffleSet: null });
  await openProject(new File([serialise(createProject())], 'a.json'));
  expect([store.get().live, store.get().playing, got.stops]).toEqual([null, false, 2]);
});

test('shuffle: off for the session until turned on, then every 8 bars; a count chosen; kept while live stops and starts; never in the project', async () => {
  const { open } = granted();
  await startLive('mic', open);
  const project = store.get().project, steps = history.undo;
  expect(store.get().live).toEqual({ input: 'mic', shuffle: 0, shuffleSet: null });
  toggleShuffle();
  expect(store.get().live?.shuffle).toBe(8);
  setShuffle(16);
  stopLive();
  expect(store.get().live).toBeNull();
  await startLive('tab', open);
  expect(store.get().live).toEqual({ input: 'tab', shuffle: 16, shuffleSet: null });
  toggleShuffle();
  expect(store.get().live?.shuffle).toBe(0);
  expect(store.get().project).toBe(project);
  expect(history.undo).toBe(steps);
});

// A video element as shuffle uses it, 320 x 180 and `seconds` long; `gone` once it has been let go
function element(seconds = 20) {
  const v = { videoWidth: 320, videoHeight: 180, duration: seconds, src: '', gone: false, pause() {}, load() {}, removeAttribute() { v.gone = true; } };
  return v as typeof v & HTMLVideoElement;
}
// Library videos opened for shuffle as a browser would, each 20 s: the names asked for in order, and of those made ready
// their elements and where each was put to start. A test may hold the next (`hold`) or have it refused (`fail`).
function clips() {
  const c = { opened: [] as string[], videos: [] as ReturnType<typeof element>[], at: [] as number[], hold: null as Promise<void> | null, fail: false };
  const open = async (file: File, r: number): Promise<Clip> => {
    c.opened.push(file.name);
    await c.hold;
    if (c.fail) throw new Error('cannot be drawn');
    const video = element(), at = startAt(20, r);
    c.videos.push(video); c.at.push(at);
    return { file, video, at };
  };
  return Object.assign(c, { open });
}
// Live, shuffling every 4 bars, with three videos (the first showing as the project's own), a picture and a song in the
// library. Silence leaves the grid at 120 bpm from 0: a line every 8 s, its clip made ready a bar (2 s) before.
// hear(s): the sound heard up to s seconds, then a frame.
async function shuffling(names = ['a.mp4', 'b.mp4', 'c.mp4']) {
  const files = names.map((n) => new File([n], n, { type: 'video/mp4' }));
  await addToLibrary([...files, new File(['p'], 'p.png', { type: 'image/png' }), new File(['s'], 's.wav', { type: 'audio/wav' })], undefined, measured);
  const own = element(30), c = clips(), { got, open } = granted();
  Object.assign(media, { sourceFile: files[0], video: own, sourceWidth: 640, sourceHeight: 360, sourceDuration: 30 });
  await startLive('mic', open);
  setShuffle(4);
  const hear = (s: number) => {
    const a = got.analysis!;
    a.push(new Float32Array(Math.round((s - a.seconds) * 48000)));
    followLive(); followShuffle(c.open);
  };
  hear(0);
  return { c, own, files, hear };
}
test('shuffle: a bar before a line the next video is made ready, and on the line it shows from a random point; the project, its history and its own video stay', async () => {
  const { c, own, files, hear } = await shuffling();
  store.set({ project: { ...store.get().project, media: { source: 'a.mp4', song: null } } });
  const project = store.get().project, steps = history.undo, version = store.get().mediaVersion;
  hear(5.9);
  expect(c.opened).toEqual([]);
  hear(6.1);
  await vi.waitFor(() => expect(c.at).toHaveLength(1));
  expect(['b.mp4', 'c.mp4']).toContain(c.opened[0]);   // never the one showing, a picture or a song
  hear(7.9);
  expect(media.video).toBe(own);                        // until the line, what shows stays
  expect(media.clip).toBeNull();
  hear(8.1);
  expect(media.clip?.file.name).toBe(c.opened[0]);
  expect(media.video).toBe(c.videos[0]);
  expect(own.gone).toBe(false);   // the project's own, kept aside to be put back
  expect([media.sourceWidth, media.sourceHeight, media.sourceDuration, store.get().mediaVersion]).toEqual([320, 180, 20, version + 1]);
  // placed by the live time heard: where it began now, and on through the project's loops from there
  expect(sourceTime(8.1 + media.clip!.shift, 20)).toBeCloseTo(c.at[0], 6);
  // the project untouched: its own video, length and names, no undo step, nothing said
  expect(media.sourceFile).toBe(files[0]);
  expect(store.get().project).toBe(project);
  expect([history.undo, store.get().message]).toEqual([steps, null]);
  // line after line, never the same twice in a row
  const shown = [c.opened[0]];
  for (let line = 16; line <= 56; line += 8) {
    hear(line - 1.9);
    await vi.waitFor(() => expect(c.at).toHaveLength(shown.length + 1));
    hear(line + 0.1);
    shown.push(media.clip!.file.name);
  }
  expect(shown.every((name, k) => k === 0 || name !== shown[k - 1])).toBe(true);
  expect(shown.every((name) => ['a.mp4', 'b.mp4', 'c.mp4'].includes(name))).toBe(true);
  expect(c.videos.slice(0, -1).every((v) => v.gone)).toBe(true);   // each let go as the next came
});
test('shuffle: one change at a time; a clip still loading when the next line is due is not stacked, and one that cannot be drawn is skipped for another', async () => {
  const { c, own, hear } = await shuffling(['d.mp4', 'e.mp4', 'f.mp4']);
  let go = () => {};
  c.hold = new Promise((r) => { go = r; });
  hear(6.1);
  await vi.waitFor(() => expect(c.opened).toHaveLength(1));
  hear(8.1); hear(14.1); hear(16.1);   // two lines pass while it loads
  expect(c.opened).toHaveLength(1);
  expect(media.video).toBe(own);
  go();
  await vi.waitFor(() => expect(c.at).toHaveLength(1));
  hear(16.2);                           // late: shown once ready
  const shown = media.clip!.file.name;
  expect(shown).toBe(c.opened[0]);
  c.fail = true;
  hear(22.1);
  await vi.waitFor(() => expect(c.opened).toHaveLength(2));
  await new Promise((r) => setTimeout(r));
  hear(24.1);
  expect(media.clip!.file.name).toBe(shown);   // nothing at that line
  c.fail = false;
  hear(30.1);
  await vi.waitFor(() => expect(c.at).toHaveLength(2));
  expect([shown, c.opened[1]]).not.toContain(c.opened[2]);   // neither the one showing nor the one that failed
  hear(32.1);
  expect(media.clip!.file.name).toBe(c.opened[2]);
});
test("shuffle: turned off before the line, the clip made ready is let go; on again, from the next line; leaving live puts the project's own video back", async () => {
  const { c, own, hear } = await shuffling(['g.mp4', 'h.mp4']);
  hear(6.1);
  await vi.waitFor(() => expect(c.at).toHaveLength(1));
  setShuffle(0);
  hear(8.1);
  expect([c.videos[0].gone, media.video === own, media.clip]).toEqual([true, true, null]);
  toggleShuffle();   // every 8 bars: a line every 16 s
  hear(9);
  hear(14.1);
  await vi.waitFor(() => expect(c.at).toHaveLength(2));
  hear(16.1);
  expect(media.video).toBe(c.videos[1]);
  const version = store.get().mediaVersion;
  stopLive();
  expect(media.video).toBe(own);
  expect([media.clip, media.sourceWidth, media.sourceHeight, media.sourceDuration]).toEqual([null, 640, 360, 30]);
  expect([c.videos[1].gone, own.gone, store.get().mediaVersion]).toEqual([true, false, version + 1]);
});
test("shuffle: a video loaded while a clip shows lets go of both the clip and the project's own", async () => {
  const waiting = playsVideos(12);
  const { c, own, hear } = await shuffling(['k.mp4', 'l.mp4']);
  hear(6.1);
  await vi.waitFor(() => expect(c.at).toHaveLength(1));
  hear(8.1);
  const load = loadSource(new File(['m'], 'm.mp4', { type: 'video/mp4' }));
  await vi.waitFor(() => expect(waiting).toHaveLength(1));
  waiting[0](); await load;
  expect([media.sourceFile?.name, media.clip, c.videos[0].gone, own.gone]).toEqual(['m.mp4', null, true, true]);
});
test("shuffle: in the app, Save writes the project's own video, never the clip showing", async () => {
  desktop.on = true;
  const named = { source: 'clip.mp4', song: null, sourcePath: '/m/clip.mp4' };
  await openProject(await onDisk('/p/A.desin', { ...createProject(), media: named }));
  const { c, hear } = await shuffling(['i.mp4', 'j.mp4']);
  media.sourceFile = await clipOnDisk();   // the project's own, read from disk
  hear(6.1);
  await vi.waitFor(() => expect(c.at).toHaveLength(1));
  hear(8.1);
  expect(['i.mp4', 'j.mp4']).toContain(media.clip?.file.name);
  await saveProject();
  expect(savedMedia()).toEqual([['/p/A.desin', named]]);
});
test('in the app, Add folder keeps every video, picture and song in the folder picked and in the folders inside it; cancelled, nothing', async () => {
  desktop.on = true;
  desktop.files = { '/v/a.mp4': 'a', '/v/notes.txt': 'n', '/v/sub/b.wav': 'b', '/v/sub/c.png': 'c', '/w/d.mp4': 'd' };
  const kept = () => store.get().library.filter((i) => !i.demo).map((i) => i.name).sort();
  await addFolder();   // cancelled
  expect(kept()).toEqual([]);
  desktop.answer = '/v';
  await addFolder();
  expect(kept()).toEqual(['a.mp4', 'b.wav', 'c.png']);
  expect(store.get().library.filter((i) => !i.demo).every((i) => i.set === 'v')).toBe(true);   // in a set named after the folder
});

// Live with the browser still asking: open waits for grant(), then grants as a browser would; `ended` is what the input
// would call if its sound stopped by itself
function asked() {
  const got = { opened: 0, stops: 0, grant: () => {}, ended: () => {} };
  const open = (_: Input, ended: () => void) => {
    got.opened++; got.ended = ended;
    return new Promise<Listening>((resolve) => { got.grant = () => resolve({ analysis: new LiveAnalysis(48000), stop: () => { got.stops++; } }); });
  };
  return { got, open };
}
test('live: a stop, New, Open, a dropped project or the sound ending while the browser asks wins; what it then grants is let go', async () => {
  const cases: [string, (got: ReturnType<typeof asked>['got']) => unknown][] = [
    ['stop', () => stopLive()],
    ['new', () => newProject('empty')],
    ['open', () => openProject(new File([serialise(createProject())], 'a.json'))],
    ['drop', () => openDropped([new File([serialise(createProject())], 'b.desin')])],
    ['ended', (got) => got.ended()],
  ];
  for (const [what, act] of cases) {
    const { got, open } = asked();
    const start = startLive('mic', open);
    await act(got);
    got.grant(); await start;
    expect([what, store.get().live, store.get().playing, got.stops]).toEqual([what, null, false, 1]);
  }
  expect(store.get().message).toBe('the sound stopped');
});
test('live: an export begun while the browser asks wins too; none starts while one runs', async () => {
  const { got, open } = asked();
  const start = startLive('mic', open);
  const exporting = exportVideo({
    canExport: () => true, download() {},
    exportMp4: ({ signal }) => new Promise((_, reject) => signal!.addEventListener('abort', () => reject(new Error('cancelled')))),
  });
  got.grant(); await start;
  expect([store.get().live, got.stops]).toEqual([null, 1]);
  await startLive('mic', open);
  expect(got.opened).toBe(1);
  cancelExport(); await exporting;
});
test('live: a second start while the browser asks opens nothing more; after a stop meanwhile, neither starts', async () => {
  const { got, open } = asked();
  const first = startLive('mic', open), second = startLive('tab', open);
  got.grant(); await Promise.all([first, second]);
  expect([got.opened, got.stops, store.get().live]).toEqual([1, 0, { input: 'mic', shuffle: 0, shuffleSet: null }]);
  stopLive();
  const third = startLive('mic', open);
  stopLive();
  const fourth = startLive('mic', open);   // the browser still asking for the third: nothing
  got.grant(); await Promise.all([third, fourth]);
  expect([got.opened, got.stops, store.get().live]).toEqual([2, 2, null]);
});
test('F fills the screen from the page, a button, a slider or a checkbox; not from a field, a list, a right-click menu or the Live menu', () => {
  expect(fFills('body', '', around())).toBe(true);
  expect(fFills('button', 'submit', around())).toBe(true);
  expect(fFills('input', 'range', around())).toBe(true);
  expect(fFills('input', 'checkbox', around())).toBe(true);
  expect(fFills('input', 'text', around())).toBe(false);
  expect(fFills('input', 'number', around())).toBe(false);
  expect(fFills('textarea', 'textarea', around())).toBe(false);
  expect(fFills('select', 'select-one', around())).toBe(false);
  expect(fFills('div', '', around('[contenteditable]'))).toBe(false);
  expect(fFills('div', '', around('[data-radix-popper-content-wrapper]'))).toBe(false);   // a list or right-click menu
  expect(fFills('button', 'submit', around('.live-menu'))).toBe(false);
});

// a file as a page's folder input gives it: its path inside the folder chosen, the folder first
function inFolder(path: string): File {
  const file = new File([path], path.split('/').pop()!, { type: 'video/mp4' });
  Object.defineProperty(file, 'webkitRelativePath', { value: path });
  return file;
}
const sets = () => Object.fromEntries(store.get().library.filter((i) => !i.demo).map((i) => [i.name, i.set ?? null]));
test('a folder added on the web keeps its files in a set named after it; a set given is kept, cut to 80; a file added again keeps its set', async () => {
  await addToLibrary([inFolder('house/a.mp4'), inFolder('house/deep/b.mp4'), new File(['c'], 'c.mp4', { type: 'video/mp4' })], undefined, measured);
  expect(sets()).toEqual({ 'a.mp4': 'house', 'b.mp4': 'house', 'c.mp4': null });
  await addToLibrary([new File(['house/a.mp4'], 'a.mp4', { type: 'video/mp4' })], undefined, measured);   // the same file, dropped
  await addToLibrary([new File(['d'], 'd.mp4', { type: 'video/mp4' })], 'x'.repeat(100), measured);
  expect(sets()).toMatchObject({ 'a.mp4': 'house', 'c.mp4': null, 'd.mp4': 'x'.repeat(80) });
});
test('a set is removed whole; the rest stays', async () => {
  await addToLibrary([inFolder('house/a.mp4'), inFolder('house/b.mp4'), inFolder('rap/c.mp4'), new File(['d'], 'd.mp4', { type: 'video/mp4' })], undefined, measured);
  await removeSet('house');
  expect(sets()).toEqual({ 'c.mp4': 'rap', 'd.mp4': null });
});
test('shuffle: another set chosen mid-set brings the next change at the next bar line, from that set; with the set gone, from every video', async () => {
  const { c, hear } = await shuffling(['a.mp4', 'b.mp4']);   // every 4 bars: a line every 8 s
  await addToLibrary(['h1.mp4', 'h2.mp4'].map((n) => new File([n], n, { type: 'video/mp4' })), 'house', measured);
  hear(2.1);
  setShuffleSet('house');
  expect(store.get().live?.shuffleSet).toBe('house');
  hear(2.2);                                                  // beat 4.4: the next bar line is beat 8, at 4 s
  await vi.waitFor(() => expect(c.at).toHaveLength(1));
  expect(['h1.mp4', 'h2.mp4']).toContain(c.opened[0]);
  hear(3.9);
  expect(media.clip).toBeNull();
  hear(4.1);
  expect(media.clip?.file.name).toBe(c.opened[0]);            // not 8 s on
  hear(6.1);                                                  // then on the 4-bar lines again, from the set
  await vi.waitFor(() => expect(c.at).toHaveLength(2));
  hear(8.1);
  expect(media.clip?.file.name).toBe(['h1.mp4', 'h2.mp4'].find((n) => n !== c.opened[0]));
  await removeSet('house');
  hear(14.1);
  await vi.waitFor(() => expect(c.at).toHaveLength(3));
  expect(['a.mp4', 'b.mp4']).toContain(c.opened[2]);
});
test("shuffle's set is the page session's, as its bar count is", async () => {
  setShuffleSet('house');
  const { open } = granted();
  await startLive('mic', open);
  expect(store.get().live).toEqual({ input: 'mic', shuffle: 0, shuffleSet: 'house' });
  setShuffleSet(null);
  expect(store.get().live?.shuffleSet).toBeNull();
});
test("a lamp is lit while its band's newest hit is under 0.12 s old", () => {
  expect(lampLit([], 5)).toBe(false);
  expect(lampLit([1, 4.9], 5)).toBe(true);
  expect(lampLit([4.875], 5)).toBe(false);    // 0.125 s old
  expect(lampLit([5], 5)).toBe(true);
  expect(lampLit([4.75, 2], 5)).toBe(false);  // only the newest counts
});
test('no sound: under 0.005, or none coming in, for 5 s on end from the start is said once a stretch, and cleared when sound comes back', () => {
  // frames every quarter second on the page's clock, to `end` s: the level and the seconds heard at each
  const said = (end: number, level: (t: number) => number, heard: (t: number) => number = (t) => t) => {
    let q = quietFrom(0);
    const out: [number, string][] = [];
    for (let k = 1; k <= end * 4; k++) {
      const t = k / 4, r = watchQuiet(q, t, level(t), heard(t));
      q = r.q;
      if (r.say) out.push([t, r.say]);
    }
    return out;
  };
  // silent from the start to 12 s, sound to 15 s, silent again
  expect(said(25, (t) => (t >= 12 && t < 15 ? 0.2 : 0.001))).toEqual([[5, 'quiet'], [12, 'back'], [19.75, 'quiet']]);
  expect(said(25, () => 0.2)).toEqual([]);
  expect(said(25, (t) => (t % 4 < 3 ? 0.001 : 0.3))).toEqual([]);   // quiet stretches under 5 s
  // loud, but no sound coming in from 10 s to 18 s (the level stands where it was)
  expect(said(25, () => 0.3, (t) => (t < 10 ? t : t < 18 ? 10 : t - 8))).toEqual([[15.25, 'quiet'], [18.25, 'back']]);
});
test('the New dialog shows the templates for live after the others, under their own heading', () => {
  const html = renderToStaticMarkup(createElement(StartDialog, { ref: { current: null }, onClose: () => {} }));
  const live = TEMPLATES.filter((t) => t.id.startsWith('live-'));
  expect(live.length).toBeGreaterThan(0);
  const heading = html.indexOf('>for live<');
  expect(heading).toBeGreaterThan(0);
  for (const t of TEMPLATES) expect(html.indexOf(`<span>${t.name}</span>`) > heading, t.id).toBe(t.id.startsWith('live-'));
});
