import { analyse, type Analysis } from '../audio/analyse';
import type * as Exporter from '../export/exportMp4';
import { compile } from '../model/expr';
import { parseProject, serialise } from '../model/file';
import {
  addNode, connectParam, connectPicture, disconnect, insertOnEdge, MAX_NODES, moveNode, removeNode, setCode, setKeys, setParam, setPosition,
} from '../model/graph';
import { makeRoom, tidy } from '../model/layout';
import { EFFECTS, MAKERS, NUMBERS, REGISTRY, type ParamDef } from '../model/registry';
import type { Edge, GraphNode, Key, NodeId, NodeType, PictureType, Port, Project } from '../model/types';
import { media, noSong, timing, type SongFrom } from './media';
import { resultPng } from './preview';
import { clock, store, type AppState } from './store';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const finite = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);

export function say(message: string | null): void { store.set({ message }); }
export function play(): void { store.set({ playing: true, message: null }); }
export function pause(): void { store.set({ playing: false, message: null }); }

// A graph function that refuses, or changes nothing, returns the same project: then the store is left untouched.
function commit(project: Project, patch: Partial<AppState> = {}): boolean {
  if (project === store.get().project) return false;
  store.set({ ...patch, project, message: null });
  return true;
}
const now = () => store.get().project;

// '' when the model refuses (the project is full)
export function add(type: NodeType, x: number, y: number): NodeId {
  const { project, id } = addNode(now(), type, x, y);
  return commit(project, { selected: id }) ? id : '';
}
export function insert(edge: Edge, type: PictureType): void {
  const { project, id } = insertOnEdge(now(), edge, type);
  commit(project, { selected: id });
}
export function wirePicture(from: NodeId, edge: Edge): void { commit(connectPicture(now(), from, edge)); }
export function wireParam(from: NodeId, port: Port): void { commit(connectParam(now(), from, port)); }

// One copy of the wiring rules: the graph functions decide, for a wire into a picture input or into a param.
const connect = (p: Project, from: NodeId, at: Edge | Port) => ('to' in at ? connectPicture(p, from, at) : connectParam(p, from, at));
export function canWire(from: NodeId, at: Edge | Port): boolean { return connect(now(), from, at) !== now(); }
export function wire(from: NodeId, at: Edge | Port): void { commit(connect(now(), from, at)); }

// everything a person may add; video and out are never offered
export const OFFER: NodeType[] = [...EFFECTS, ...MAKERS, ...NUMBERS];
// the loose end of a wire let go over empty canvas: dragged out of a node's output, or out of an input or param port
export type End = { from: NodeId } | { at: Edge | Port };

// A new node of `type` joined to a loose end: it feeds a dragged input, or takes a dragged output, a picture into
// its first input and a number into its first slider. Returns p and '' when the model refuses either step.
function addJoined(p: Project, type: NodeType, x: number, y: number, end: End): { project: Project; id: NodeId } {
  const { project: q, id } = addNode(p, type, x, y);
  if (q === p) return { project: p, id: '' };
  let r = q;
  if ('at' in end) r = connect(q, id, end.at);
  else if (REGISTRY[p.nodes[end.from].type].family === 'picture') r = q.nodes[id].inputs.length ? connectPicture(q, end.from, { to: id, index: 0 }) : q;
  else {
    const d = REGISTRY[type].params.find((x) => !x.map);
    r = d ? connectParam(q, end.from, { node: id, param: d.name }) : q;
  }
  return r === q ? { project: p, id: '' } : { project: r, id };
}
// one store update; '' when refused
export function addFrom(type: NodeType, x: number, y: number, end: End): NodeId {
  const { project, id } = addJoined(now(), type, x, y, end);
  return commit(project, { selected: id }) ? id : '';
}
// what the picker offers: everything, or only the types that can take the loose end. A full project offers everything,
// which the picker shows disabled.
export function offerFor(end?: End): NodeType[] {
  const full = Object.keys(now().nodes).length >= MAX_NODES;
  return end && !full ? OFFER.filter((type) => addJoined(now(), type, 0, 0, end).project !== now()) : OFFER;
}
// the picture a new effect would be wired from: the loose wire's picture, else the selected picture, else the video
export function pictureFrom(end?: End): NodeId {
  const { project: p, selected } = store.get();
  const picture = (id: NodeId | null | undefined): id is NodeId => !!id && id !== 'out' && !!p.nodes[id] && REGISTRY[p.nodes[id].type].family === 'picture';
  const loose = end && 'from' in end ? end.from : null;
  return picture(loose) ? loose : picture(selected) ? selected : 'source';
}
// The params a node shows, on its card and in the panel: all of them, except that a code node shows only the inputs its
// formula reads and those wired (so a wire never goes out of sight). While its formula does not compile, a code node
// keeps the inputs of the last one that did, so rows do not come and go while typing.
const lastUses = new Map<NodeId, ReadonlySet<string>>();
export function shownParams(node: GraphNode): ParamDef[] {
  const defs = REGISTRY[node.type].params;
  if (node.type !== 'code') return defs;
  const c = compile(node.code ?? '');
  if (c.ok) lastUses.set(node.id, c.uses);
  const uses = lastUses.get(node.id);
  return defs.filter((d) => node.params[d.name].from !== null || !!uses?.has(d.name));
}
export function unwire(at: Edge | Port): void { commit(disconnect(now(), at)); }
export function remove(node: NodeId): void {
  const project = removeNode(now(), node);
  const { selected } = store.get();
  commit(project, { selected: selected && project.nodes[selected] ? selected : null });
}
// a card let go over another card makes room, in the same update
export function dropOnWire(node: NodeId, edge: Edge): void {
  const moved = moveNode(now(), node, edge);
  commit(moved === now() ? moved : makeRoom(moved, node, edge.to));
}
export function place(node: NodeId, x: number, y: number): void { commit(setPosition(now(), node, x, y)); }
export function setCodeText(node: NodeId, code: string): void { commit(setCode(now(), node, code)); }
export function setKeyList(node: NodeId, keys: Key[]): void { commit(setKeys(now(), node, keys)); }
export function tidyUp(): void { commit(tidy(now())); }
export function select(node: NodeId | null): void { store.set({ selected: node, message: null }); }
export function setSlider(node: NodeId, name: string, patch: { start?: number; end?: number }): void {
  commit(setParam(now(), node, name, patch));
}
export function toggleRamp(node: NodeId, name: string): void {
  const { start, end } = now().nodes[node].params[name];
  commit(setParam(now(), node, name, { end: end === null ? start : null }));
}

// tempo, first beat and song offset, each kept inside its range and never NaN
function retime(bpm: number, firstBeat: number, songOffset: number, patch: Partial<AppState> = {}): void {
  const p = store.get().project;
  const b = clamp(finite(bpm, p.bpm), 40, 240);
  store.set({ ...patch, message: null, project: { ...p, bpm: b,
    firstBeat: clamp(finite(firstBeat, p.firstBeat), 0, 60 / b),
    songOffset: clamp(finite(songOffset, p.songOffset), 0, Math.max(0, media.songDuration - 0.1)) } });
}
export function applyAnalysis(a: Analysis, songDuration: number): void {
  media.hits = a.hits; media.songDuration = songDuration;
  retime(a.bpm, a.firstBeat, store.get().project.songOffset, { mediaVersion: store.get().mediaVersion + 1 });
}
export function setBpm(bpm: number): void { const p = store.get().project; retime(bpm, p.firstBeat, p.songOffset); }
export function setFirstBeat(seconds: number): void { const p = store.get().project; retime(p.bpm, seconds, p.songOffset); }
export function setSongOffset(seconds: number): void { const p = store.get().project; retime(p.bpm, p.firstBeat, seconds); }

export function seek(t: number): void {
  clock.t = clamp(Number.isFinite(t) ? t : 0, 0, store.get().project.duration);
  say(null);
}
export function setDuration(seconds: number): void {
  if (!Number.isFinite(seconds)) return;
  const duration = clamp(seconds, 0.1, 600);
  clock.t = Math.min(clock.t, duration);
  store.set({ project: { ...store.get().project, duration }, message: null });
}

function load<T extends HTMLVideoElement | HTMLImageElement>(el: T, url: string, ready: string): Promise<T> {
  return new Promise((resolve, reject) => {
    el.addEventListener(ready, () => resolve(el), { once: true });
    el.addEventListener('error', () => reject(new Error('load')), { once: true });
    el.src = url;
  });
}

// a picture track (or image) with size, and for video a finite length
export const usable = (w: number, h: number, duration = 1) => w > 0 && h > 0 && duration > 0 && Number.isFinite(duration);

export async function loadSource(file: File): Promise<void> {
  const isVideo = file.type.startsWith('video/');
  if (!isVideo && !file.type.startsWith('image/')) return say("that's not a video or picture");
  const url = URL.createObjectURL(file);
  try {
    let video: HTMLVideoElement | null = null, image: HTMLImageElement | null = null;
    if (isVideo) {
      const v = document.createElement('video');
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
      video = await load(v, url, 'loadeddata');
      if (!usable(v.videoWidth, v.videoHeight, v.duration)) throw new Error('empty');
    } else {
      image = await load(document.createElement('img'), url, 'load');
      if (!usable(image.naturalWidth, image.naturalHeight)) throw new Error('empty');
    }
    const old = media.video?.src || media.image?.src;
    if (old) URL.revokeObjectURL(old);
    const o = media.video;
    if (o) { o.pause(); o.removeAttribute('src'); o.load(); }
    Object.assign(media, {
      sourceFile: file, video, image,
      sourceWidth: video?.videoWidth ?? image!.naturalWidth,
      sourceHeight: video?.videoHeight ?? image!.naturalHeight,
      sourceDuration: video?.duration ?? 0,
    });
    const { project } = store.get();
    const bare = Object.keys(project.nodes).every((id) => id === 'source' || id === 'out');
    store.set({
      project: { ...project, media: { ...project.media, source: file.name }, ...(bare ? { duration: clamp(video?.duration ?? 10, 0.1, 600) } : {}) },
      mediaVersion: store.get().mediaVersion + 1, message: null,
      ...(video ? { playing: true } : {}),
    });
    clock.t = video ? 0 : Math.min(clock.t, store.get().project.duration);
    // Unless the user chose a song, the new video's own sound becomes the song; a picture without sound takes the last
    // video's away.
    // ponytail: reads the whole video file into memory to decode its sound; very large files may fail and stay silent.
    if (replacesSong('video', media.songFrom)) {
      (video ? decode(file) : Promise.resolve(null)).then((b) => {
        if (b) return takeSong(file, b, 'video');
        if (media.songFrom === 'video' && media.sourceFile === file) dropSong();
      });
    }
  } catch {
    URL.revokeObjectURL(url);
    say("this browser can't play that video");
  }
}

// an offline context decodes without opening the speakers, so it needs no user gesture
async function decode(file: File): Promise<AudioBuffer | null> {
  try { return await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await file.arrayBuffer()); } catch { return null; }
}

// A song the user chose always wins; a video's own sound replaces no song or another video's sound. Asked when a song
// is ready, so whichever finishes analysing first, the user's song ends up playing.
export const replacesSong = (next: SongFrom, current: SongFrom | null): boolean => next === 'user' || current !== 'user';

async function takeSong(file: File, buffer: AudioBuffer, from: SongFrom): Promise<void> {
  say('listening');
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));   // let it show before analyse holds the page
  // meanwhile the user may have chosen a song, or another video replaced this one
  if (!replacesSong(from, media.songFrom) || (from === 'video' && media.sourceFile !== file)) return say(null);
  const mono = new Float32Array(buffer.length), n = buffer.numberOfChannels;
  for (let c = 0; c < n; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) mono[i] += d[i] / n;
  }
  let analysis: Analysis;
  try { analysis = analyse(mono, buffer.sampleRate); } catch { return say("this browser can't play that song"); }
  if (media.audio) { media.audio.pause(); URL.revokeObjectURL(media.audio.src); }
  Object.assign(media, { songFile: file, songBuffer: buffer, audio: new Audio(URL.createObjectURL(file)), songFrom: from });
  applyAnalysis(analysis, buffer.duration);
  const { project } = store.get();
  store.set({ project: { ...project, media: { ...project.media, song: file.name } } });
}

function dropSong(): void {
  if (media.audio) { media.audio.pause(); URL.revokeObjectURL(media.audio.src); }
  Object.assign(media, noSong());
  const { project, mediaVersion } = store.get();
  store.set({ project: { ...project, media: { ...project.media, song: null } }, mediaVersion: mediaVersion + 1 });
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);   // once the browser has picked the download up
}

let exportController: AbortController | null = null;

type ExportDeps = Pick<typeof Exporter, 'canExport' | 'exportMp4'> & { download: typeof download };

// One export at a time, from the press on: a second press while the exporter is still loading or running does nothing.
export async function exportVideo(given?: ExportDeps): Promise<void> {
  if (exportController) return;
  const controller = exportController = new AbortController();
  try {
    // the exporter, and Mediabunny with it, is fetched on the first export
    const deps = given ?? { ...(await import('../export/exportMp4')), download };
    if (!deps.canExport()) return say('export needs a newer browser');
    const { project } = store.get();
    // 30 fps until the exporter knows the source's own rate
    store.set({ exporting: { done: 0, total: Math.round(project.duration * 30) }, message: null });
    const { blob } = await deps.exportMp4({
      project, timing: timing(), sourceFile: media.sourceFile, image: media.image, songBuffer: media.songBuffer,
      onProgress: (done, total) => store.set({ exporting: { done, total } }), signal: controller.signal,
    });
    deps.download(blob, 'desin.mp4');
  } catch {
    if (!controller.signal.aborted) say("export didn't work");
  } finally {
    exportController = null;
    if (store.get().exporting) store.set({ exporting: null });
  }
}
export function cancelExport(): void { exportController?.abort(); }

export function savePng(): void {
  resultPng().then((blob) => { if (blob) download(blob, 'desin.png'); });
}

export async function loadSong(file: File): Promise<void> {
  const buffer = await decode(file);
  if (buffer) await takeSong(file, buffer, 'user');
  else say("this browser can't play that song");
}

export function saveProject(): void {
  download(new Blob([serialise(store.get().project)], { type: 'application/json' }), 'desin.json');
}

// a parsed project replaces the current one; anything unreadable throws before anything changes
function adopt(text: string): void {
  const project = parseProject(text);
  clock.t = 0;
  lastUses.clear();   // its node ids may name other nodes now
  store.set({ project, selected: null, playing: false, message: null });
}

export async function openProject(file: File): Promise<void> {
  try { adopt(await file.text()); } catch { say("that file isn't a desin project"); }
}

// the autosaved text at startup; a missing or unreadable one is dropped silently
export function restore(text: string | null): void {
  if (text === null) return;
  try { adopt(text); } catch { /* discarded */ }
}
