import { analyse, type Analysis } from '../audio/analyse';
import { listen, type Input } from '../audio/capture';
import type * as Exporter from '../export/exportMp4';
import { compile, MAX_CODE } from '../model/expr';
import { parseProject, serialise } from '../model/file';
import {
  addNode, addVar, connectParam, connectPicture, disconnect, MAX_NODES, moveNode, needsVideo, plugVar, removeNode, removeVar, renameVar,
  setCode, setKeys, setParam, setParamCode, setPosition, setText,
} from '../model/graph';
import { addFrame as frameAdded, moveFrame as frameMoved, removeFrame as frameRemoved, setFrame } from '../model/graph';
import { COLUMN, frameAround, freeSpot, makeRoom, onGrid, tidy } from '../model/layout';
import { EFFECTS, MAKERS, NUMBERS, paramDefs, REGISTRY, type NodeDef, type ParamDef } from '../model/registry';
import { TEMPLATES } from '../model/templates';
import type { Edge, Frame, Key, NodeId, NodeType, Port, Project } from '../model/types';
import {
  baseName, diskLibrary, isDesktop, pathOf, pick, pickSave, readPath, readRecent, remember, setTitle, withExt, writePath, writeRecent,
  type Choice,
  filesIn, isFolderProject, linkMedia, listProjects, makeProject, pickFolder, readProjectsFolder, writeProjectsFolder,
} from './desktop';
import { exportPath, linksTo, projectFile, resolveMedia, type NameProblem } from './folders';
import { backend, idOf, kindOf, measure, order, setBackend, SET_LENGTH, typeOf, type Item } from './library';
import { followLive, media, noSong, release, timing, usable, type SongFrom } from './media';
import { resultPng } from './preview';
import { unshuffle } from './shuffle';
import { clock, forget, history, store, type AppState, type Shuffle } from './store';
import { GROUP, LIVE, PROJECTS } from './words';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const finite = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);

export function say(message: string | null): void { store.set({ message }); }
// the hint line's sentence; not part of the project, so neither undone nor saved
export function hint(text: string | null): void { store.set({ hint: text }); }
// a button's props that put its sentence in the hint line while it is pointed at or focused
export const hinted = (text: string) => ({
  onPointerEnter: () => hint(text), onFocus: () => hint(text), onPointerLeave: () => hint(null), onBlur: () => hint(null),
});
export function play(): void { store.set({ playing: true, message: null }); }
export function pause(): void { store.set({ playing: false, message: null }); }

// Live: the graph follows sound as it arrives, on the sound's own clock, the project looping (see followLive). Playing
// from 0 once the browser has granted the input; a refusal says why. One input at a time, from the press on (a second
// start while the browser asks does nothing); none while exporting. A stop while the browser asks (New, Open, a drop,
// an export, the sound ending) wins: what the browser then grants is let go at once. `ticket` counts the stops.
let asking = false, ticket = 0;
export async function startLive(input: Input, open = listen): Promise<void> {
  if (asking || media.live || store.get().exporting || exportController) return;
  asking = true;
  const mine = ++ticket;
  const got = await open(input, () => { stopLive(); say(LIVE.stopped); }).finally(() => { asking = false; });
  if (typeof got === 'string') return say(got === 'refused' ? LIVE.refused[input] : LIVE[got]);
  if (mine !== ticket || store.get().exporting || exportController) return got.stop();
  media.live = got;
  followLive();
  store.set({ live: { input, shuffle, shuffleSet }, playing: true, message: null });
}
// Shuffle (see shuffle.ts) is this page session's, not the project's: off until turned on, then every 8 bars, from every
// video until a set is chosen; kept while live stops and starts again, so a set that drops its sound picks up as it was.
let shuffle: Shuffle = 0, shuffleSet: string | null = null;
export function setShuffle(bars: Shuffle): void {
  shuffle = bars;
  const { live } = store.get();
  if (live) store.set({ live: { ...live, shuffle } });
}
export const toggleShuffle = (): void => setShuffle(shuffle ? 0 : 8);
// the library set shuffle draws from (see Item.set), or every video (null); chosen while live, the next change comes from
// it at the next bar line
export function setShuffleSet(name: string | null): void {
  shuffleSet = name;
  const { live } = store.get();
  if (live) store.set({ live: { ...live, shuffleSet } });
}
// the input let go, paused at 0, the project's own video back in place of a shuffled clip; when not live, only a start
// still waiting on the browser is called off
export function stopLive(): void {
  ticket++;
  if (!media.live) return;
  media.live.stop();
  media.live = null;
  clock.t = 0;
  unshuffle();
  store.set({ live: null, playing: false, message: null });
}
// the result alone on the whole screen, or back; a browser that refuses leaves things as they are
export function fullScreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  else void document.querySelector('.result')?.requestFullscreen().catch(() => {});
}

// The desktop app's project file: the one the document on screen was opened from or last saved to, which Save writes
// to; null when there is none, and then Save asks. A document is what Open or New begins, and every step of it in the
// history shares its one holder, so Save and Save as move them all; undo and redo across an Open or New go back to the
// other document's file. The window is titled with its name. `folder`: the file is a folder project's (see
// isFolderProject), titled with the project's name, its media linked into its folder and its exports offered there.
let doc = { path: null as string | null, folder: false };
const docs = new WeakMap<Project, typeof doc>();
function showDoc(next: typeof doc): void {
  doc = next;
  if (isDesktop) void setTitle(doc.path, doc.folder);
}

// A graph function that refuses, or changes nothing, returns the same project: then the store is left untouched.
// Every change is recorded for undo, at most 100 steps back. `key` names what an edit changes: the same key again within
// a second of the last (one slider drag, one burst of typing) is folded into that step; '' is never folded.
function commit(project: Project, patch: Partial<AppState> = {}, key = ''): boolean {
  const before = now();
  if (project === before) return false;
  const t = Date.now();
  docs.set(before, doc);
  if (!key || key !== history.key || t - history.at > 1000) history.undo = [...history.undo, before].slice(-100);
  Object.assign(history, { redo: [], key, at: t });
  store.set({ ...patch, project, message: null });
  return true;
}
const now = () => store.get().project;

// One step back or forward: the graph, length and timing of then. A stand-in then does not want is let go first (see
// letGo). A slot with a file loaded keeps that file's name; an empty one takes the name it had then, so a file not
// dropped again yet is still asked for, unless the library has it (an undone New brings back a project whose media is
// there). Across an Open or New, where the names change, what is loaded follows the project (see follow).
function step(back: boolean): void {
  const from = back ? history.undo : history.redo;
  if (!from.length || store.get().exporting) return;
  const cur = now(), then = from[from.length - 1];
  letGo(then.media);
  const project = { ...then, media: {
    ...then.media,
    source: media.sourceFile ? cur.media.source : then.media.source,
    song: media.songFile ? cur.media.song : then.media.song,
  } };
  history.undo = back ? history.undo.slice(0, -1) : [...history.undo, cur];
  history.redo = back ? [...history.redo, cur] : history.redo.slice(0, -1);
  history.key = '';
  docs.set(cur, doc);
  clock.t = Math.min(clock.t, project.duration);
  const { selected } = store.get();
  store.set({ project, selected: selected && (project.nodes[selected] || project.frames?.[selected]) ? selected : null, message: null });
  showDoc(docs.get(then) ?? { path: null, folder: false });
  // within one project the names, and so the demo it wants, stay the same: a demo still on its way is not fetched again
  void (project.media.source === cur.media.source && project.media.song === cur.media.song ? relink() : follow());
}
export const undo = () => step(true);
export const redo = () => step(false);
// A field that keeps the browser's own undo: a textarea, or an input typed into (a slider has no undo of its own). Not
// the formula box: the word list puts text in it that the browser never saw typed, so there undo is the app's; nor a
// text node's box or a slider's formula box ('<slider> formula'), which undo as the formula box does.
export const hasOwnUndo = (tag: string, type: string, label: string | null = null): boolean =>
  (tag === 'textarea' && label !== 'Text' && !/(^| )formula$/.test(label ?? '')) || (tag === 'input' && !['range', 'checkbox', 'button'].includes(type));
// F fills the screen with the result and back from anywhere but a field typed into (not a slider, checkbox or button)
// or a list or menu with focus: a Radix list or right-click menu types ahead with letters without saying so, and the
// Live menu is a menu. closest: as spacePlays's. The menus and dialogs open elsewhere are the caller's to look for.
export const fFills = (tag: string, type: string, closest: (selector: string) => unknown): boolean =>
  !['textarea', 'select'].includes(tag) && (tag !== 'input' || ['range', 'checkbox', 'button'].includes(type))
  && !closest('[contenteditable], [data-radix-popper-content-wrapper], .live-menu');
// Space plays and pauses from the page, the canvas pane and the timeline, whose scrub bar is a range input. A field, a
// button (Space presses it), a card or a wire (the canvas selects them with Space), the panel, a menu and a dialog keep
// the key. closest: the focused element's own, to look round it.
export const spacePlays = (tag: string, type: string, closest: (selector: string) => unknown): boolean =>
  !closest('.knobs, .react-flow__node, .react-flow__edge, .radial, [data-radix-popper-content-wrapper], dialog')
  && !['button', 'select', 'textarea'].includes(tag) && (tag !== 'input' || type === 'range');

// a node's name on screen: its label, numbered from the second node of the same type on ("kick", "kick 2")
const names = new WeakMap<Project['nodes'], Record<NodeId, string>>();
export function nameOf(p: Project, id: NodeId): string {
  let all = names.get(p.nodes);
  if (!all) {
    const seen: Record<string, number> = {};
    all = {};
    for (const n of Object.values(p.nodes)) {
      const k = (seen[n.type] = (seen[n.type] ?? 0) + 1);
      all[n.id] = k === 1 ? REGISTRY[n.type].label : `${REGISTRY[n.type].label} ${k}`;
    }
    names.set(p.nodes, all);
  }
  return all[id] ?? '';
}

// Loaded media cannot be un-loaded, and the project's timing must match it: loading clears the history.
function loaded(project: Project, patch: Partial<AppState> = {}): void {
  forget();
  store.set({ ...patch, project, mediaVersion: store.get().mediaVersion + 1, message: null });
}

// '' when the model refuses (the project is full)
export function add(type: NodeType, x: number, y: number): NodeId {
  const { project, id } = addNode(now(), type, x, y);
  return commit(project, { selected: id }) ? id : '';
}

// One copy of the wiring rules: the graph functions decide, for a wire into a picture input or into a param. The param
// '+' is a code node's + variable pin: a number wired there becomes a new variable, named after it.
const connect = (p: Project, from: NodeId, at: Edge | Port) =>
  'to' in at ? connectPicture(p, from, at) : at.param === '+' ? plugVar(p, from, at.node).project : connectParam(p, from, at);
export function canWire(from: NodeId, at: Edge | Port): boolean { return connect(now(), from, at) !== now(); }
export function wire(from: NodeId, at: Edge | Port): void { commit(connect(now(), from, at)); }
// What a wire list offers at a picture input or a param: every node the graph accepts there, and the one wired now.
// ponytail: asks the graph about every node for every list, O(nodes^2) per panel render; cache per project if 500-node graphs lag
export function wireOptions(at: Edge | Port): { id: NodeId; name: string; family: NodeDef['family'] }[] {
  const p = now();
  const cur = 'to' in at ? p.nodes[at.to]?.inputs[at.index] : p.nodes[at.node]?.params[at.param]?.from;
  return Object.keys(p.nodes).filter((id) => id === cur || canWire(id, at))
    .map((id) => ({ id, name: nameOf(p, id), family: REGISTRY[p.nodes[id].type].family }));
}

// everything a person may add; video and out are never offered
export const OFFER: NodeType[] = [...EFFECTS, ...MAKERS, ...NUMBERS];
// the loose end of a wire let go over empty canvas: dragged out of a node's output, or out of an input or param port
export type End = { from: NodeId } | { at: Edge | Port };
// the node a loose end hangs from
export const hangsFrom = (end: End): NodeId => ('from' in end ? end.from : 'to' in end.at ? end.at.to : end.at.node);
// A pin's handle id on the canvas: in0, in1 for picture inputs, p:<name> for params (p:+ a code node's + variable pin),
// out for the output. What an input or param handle wires into:
export const atOf = (node: NodeId, handle: string): Edge | Port =>
  handle.startsWith('p:') ? { node, param: handle.slice(2) } : { to: node, index: Number(handle.slice(2)) };

// The pins a dragged wire's loose end may be dropped on, as "<node id> <handle id>": from an output, every input and
// param that takes it; from an input or param, every output it takes. An output meets only inputs and an input only
// outputs, so never the pin it started from.
// ponytail: asks the graph about every pin, O(nodes^2) once per drag start (about 25 ms at 500 nodes); cache per project if it shows
export function wireTargets(end: End): Set<string> {
  const fits = new Set<string>();
  for (const n of Object.values(now().nodes)) {
    if ('at' in end) {
      if (canWire(n.id, end.at)) fits.add(`${n.id} out`);
      continue;
    }
    // every node is asked about a + pin; canWire refuses it on any but a code node
    for (const pin of [...n.inputs.map((_, i) => `in${i}`), ...paramDefs(n).map((d) => `p:${d.name}`), 'p:+']) {
      if (canWire(end.from, atOf(n.id, pin))) fits.add(`${n.id} ${pin}`);
    }
  }
  return fits;
}

// A new node of `type` joined to a loose end: it feeds a dragged input, or takes a dragged output, a picture into
// its first input and a number into its first slider (a code node's + pin). Returns p and '' when the model refuses
// either step, or when the end hangs from a node p no longer has (an undo took it away).
function addJoined(p: Project, type: NodeType, x: number, y: number, end: End): { project: Project; id: NodeId } {
  if (!p.nodes[hangsFrom(end)]) return { project: p, id: '' };
  const { project: q, id } = addNode(p, type, x, y);
  if (q === p) return { project: p, id: '' };
  let r = q;
  if ('at' in end) r = connect(q, id, end.at);
  else if (REGISTRY[p.nodes[end.from].type].family === 'picture') r = q.nodes[id].inputs.length ? connectPicture(q, end.from, { to: id, index: 0 }) : q;
  else {
    const param = type === 'code' ? '+' : paramDefs(q.nodes[id]).find((x) => !x.map)?.name;
    r = param ? connect(q, end.from, { node: id, param }) : q;
  }
  return r === q ? { project: p, id: '' } : { project: r, id };
}
// one store update; '' when refused
export function addFrom(type: NodeType, x: number, y: number, end: End): NodeId {
  const { project, id } = addJoined(now(), type, x, y, end);
  return commit(project, { selected: id }) ? id : '';
}
// what the picker offers: everything, or only the types that can take the loose end; nothing for an end whose node is
// gone. A full project offers everything, which the picker shows disabled.
export function offerFor(end?: End): NodeType[] {
  if (end && !now().nodes[hangsFrom(end)]) return [];
  const full = Object.keys(now().nodes).length >= MAX_NODES;
  return end && !full ? OFFER.filter((type) => addJoined(now(), type, 0, 0, end).project !== now()) : OFFER;
}
// What typing in the add menu finds among `types`: those whose name, kind or group holds the words, in any case; names
// that start with them first, otherwise in the order given (the menu's). At most ten, one ring's worth.
export function searchNodes(types: NodeType[], query: string): NodeType[] {
  const q = query.toLowerCase();
  if (!q) return [];
  const starts = (t: NodeType) => REGISTRY[t].label.toLowerCase().startsWith(q);
  const found = types.filter((t) => [REGISTRY[t].label, t, GROUP[REGISTRY[t].group].label].some((w) => w.toLowerCase().includes(q)));
  return [...found.filter(starts), ...found.filter((t) => !starts(t))].slice(0, 10);
}
// the picture a new effect would be wired from: the loose wire's picture, else the selected picture, else the video
export function pictureFrom(end?: End): NodeId {
  const { project: p, selected } = store.get();
  const picture = (id: NodeId | null | undefined): id is NodeId => !!id && id !== 'out' && !!p.nodes[id] && REGISTRY[p.nodes[id].type].family === 'picture';
  const loose = end && 'from' in end ? end.from : null;
  return picture(loose) ? loose : picture(selected) ? selected : 'source';
}
// the params a node shows, on its card and in the panel: all of them (a code node's: every variable, used or not); the
// layout sizes cards by the same list
export { paramDefs as shownParams };
export function unwire(at: Edge | Port): void { commit(disconnect(now(), at)); }
// every wire into and out of a node, in one step; the node stays where it is
export function disconnectNode(id: NodeId): void {
  let p = now();
  for (const n of Object.values(p.nodes)) {
    n.inputs.forEach((from, index) => { if (n.id === id || from === id) p = disconnect(p, { to: n.id, index }); });
    for (const [param, v] of Object.entries(n.params)) if (n.id === id || v.from === id) p = disconnect(p, { node: n.id, param });
  }
  commit(p);
}
// the card goes with no pointer leaving it, so the sentence it put in the hint line goes too
export function remove(node: NodeId): void {
  const project = removeNode(now(), node);
  const { selected } = store.get();
  commit(project, { selected: selected && (project.nodes[selected] || project.frames?.[selected]) ? selected : null, hint: null });
}
// a card let go over another card makes room, in the same update
export function dropOnWire(node: NodeId, edge: Edge): void {
  const moved = moveNode(now(), node, edge);
  commit(moved === now() ? moved : makeRoom(moved, node, edge.to));
}
export function place(node: NodeId, x: number, y: number): void { commit(setPosition(now(), node, x, y), {}, `place:${node}`); }
export function setCodeText(node: NodeId, code: string): void { commit(setCode(now(), node, code), {}, `code:${node}`); }
export function setTemplate(node: NodeId, text: string): void { commit(setText(now(), node, text), {}, `text:${node}`); }
// a code or text node's variables, each change one undo step
export function addVariable(node: NodeId): void { commit(addVar(now(), node)); }
export function removeVariable(node: NodeId, name: string): void { commit(removeVar(now(), node, name)); }
// false, with a message, when the model refuses the name
export function renameVariable(node: NodeId, from: string, to: string): boolean {
  if (commit(renameVar(now(), node, from, to))) return true;
  say("That name can't be used");
  return false;
}
// A word from the word list put into a formula at the caret, in place of the selection, with the caret after it (and
// its space) or inside its first brackets; the formula as it was when the word would make it too long. A space keeps
// it from running into a word next to it, and a comparison sign gets one each side unless one is there already (and
// none before it at the start of the text or right after a bracket). Given `caret`, the text goes in exactly as it is
// (a script word, Tab's spaces) with the caret that many characters into it.
const wordy = (ch: string | undefined) => ch !== undefined && /[\w.]/.test(ch);
export function insertWord(code: string, selectionStart: number, selectionEnd: number, insert: string, caret?: number): { code: string; caret: number } {
  const sign = !/[\w.]/.test(insert), exact = caret !== undefined;
  const before = code[selectionStart - 1], after = code[selectionEnd];
  const lead = !exact && (sign ? before !== undefined && !/[\s(]/.test(before) : wordy(before) && wordy(insert[0])) ? ' ' : '';
  const trail = !exact && (sign ? !/\s/.test(after ?? '') : wordy(after) && wordy(insert[insert.length - 1])) ? ' ' : '';
  const next = code.slice(0, selectionStart) + lead + insert + trail + code.slice(selectionEnd);
  if (next.length > MAX_CODE) return { code, caret: selectionStart };
  const bracket = insert.indexOf('(');
  return { code: next, caret: selectionStart + lead.length + (caret ?? (bracket < 0 ? insert.length + trail.length : bracket + 1)) };
}
// false when the model refuses (too many keys)
export function setKeyList(node: NodeId, keys: Key[]): boolean { return commit(setKeys(now(), node, keys), {}, `keys:${node}`); }
export function tidyUp(): void { commit(tidy(now())); }
export function select(node: NodeId | null): void { store.set({ selected: node, message: null }); }
export function setSlider(node: NodeId, name: string, patch: { start?: number; end?: number }): void {
  commit(setParam(now(), node, name, patch), {}, `slider:${node}:${name}`);
}
// a typed or dragged value, kept in the param's range and put on its nearest step
export function snap(v: number, d: Pick<ParamDef, 'min' | 'max' | 'step'>): number {
  const k = Math.round((Math.min(d.max, Math.max(d.min, v)) - d.min) / d.step);
  const decimals = (String(d.step).split('.')[1] ?? '').length;
  return Math.min(d.max, Number((d.min + k * d.step).toFixed(decimals)));
}
// A card's value dragged dx pixels from where it was (`from`): a step a pixel, a tenth of one when fine. Through
// setSlider, so one drag is one undo step.
export function scrub(node: NodeId, name: string, from: number, dx: number, fine: boolean): void {
  const n = now().nodes[node];
  const d = n && paramDefs(n).find((x) => x.name === name);
  if (d) setSlider(node, name, { start: snap(from + dx * d.step * (fine ? 0.1 : 1), d) });
}
// A slider's own formula, typed: one undo step a burst, as the formula box's; null takes it away, a step of its own
export function setSliderFormula(node: NodeId, param: string, code: string | null): void {
  commit(setParamCode(now(), node, param, code), {}, code === null ? '' : `formula:${node}:${param}`);
}
// A code node with no variables and a formula that works without a loop, driving sliders only (one at least): each of
// them takes the formula, keeping its marks, and the node goes. p when refused.
function folded(p: Project, id: NodeId): Project {
  const n = p.nodes[id];
  const c = n?.type === 'code' && !n.vars?.length ? compile(n.code ?? '') : null;
  if (!c?.ok || c.loops) return p;
  let q = p;
  for (const m of Object.values(p.nodes)) {
    for (const [param, v] of Object.entries(m.params)) {
      if (v.from !== id) continue;
      const r = setParamCode(q, m.id, param, n.code!);
      if (r === q) return p;   // a variable: it takes none
      q = r;
    }
  }
  return q === p ? p : removeNode(q, id);
}
export const canFold = (node: NodeId): boolean => folded(now(), node) !== now();
// one undo step; false, with nothing changed, when refused. The first node that took the formula is selected.
export function foldCode(node: NodeId): boolean {
  const p = now(), q = folded(p, node);
  const took = Object.keys(q.nodes).find((id) => q.nodes[id] !== p.nodes[id]) ?? null;
  return commit(q, { selected: took });
}
// The reverse: a new code node holding the slider's formula, beside its node (to its left, where it feeds from), wired
// into the slider in the formula's place, the marks kept; selected. '' when there is no formula or no room.
export function pullFormula(node: NodeId, param: string): NodeId {
  const p = now(), n = p.nodes[node], code = n?.params[param]?.code;
  if (code === undefined) return '';
  const at = freeSpot(p, 'code', n.x - COLUMN, n.y);
  const { project, id } = addNode(p, 'code', at.x, at.y);
  return id && commit(connectParam(setCode(project, id, code), id, { node, param }), { selected: id }) ? id : '';
}
export function toggleRamp(node: NodeId, name: string): void {
  const { start, end } = now().nodes[node].params[name];
  commit(setParam(now(), node, name, { end: end === null ? start : null }));
}

// Frames (src/model/graph.ts), each change one undo step: a name typed, or arrow keys pressed, in a burst is one. A new
// frame goes round the selected node, with room for its name, else 400 x 300 at the middle of the view (`middle`, on the
// canvas, which only the canvas knows); it is selected.
export function addFrame(middle = { x: 0, y: 0 }): void {
  const p = now(), { selected } = store.get();
  const at = selected && p.nodes[selected] ? frameAround(p, [selected]) : { x: onGrid(middle.x - 200), y: onGrid(middle.y - 150), w: 400, h: 300 };
  const { project, id } = frameAdded(p, at.x, at.y, at.w, at.h);
  commit(project, { selected: id });
}
export function renameFrame(id: string, name: string): void { commit(setFrame(now(), id, { name }), {}, `name:${id}`); }
export function moveFrame(id: string, x: number, y: number): void { commit(frameMoved(now(), id, x, y), {}, `place:${id}`); }
export function resizeFrame(id: string, patch: Partial<Pick<Frame, 'x' | 'y' | 'w' | 'h'>>): void { commit(setFrame(now(), id, patch)); }
// the name bar goes with no pointer leaving it, so its sentence goes too
export function removeFrame(id: string): void {
  const { selected } = store.get();
  commit(frameRemoved(now(), id), { selected: selected === id ? null : selected, hint: null });
}

// p with tempo, first beat and song offset, each kept inside its range and never NaN; p itself when nothing changes
function retime(p: Project, bpm: number, firstBeat: number, songOffset: number): Project {
  const b = clamp(finite(bpm, p.bpm), 40, 240);
  const f = clamp(finite(firstBeat, p.firstBeat), 0, 60 / b);
  const s = clamp(finite(songOffset, p.songOffset), 0, Math.max(0, media.songDuration - 0.1));
  return b === p.bpm && f === p.firstBeat && s === p.songOffset ? p : { ...p, bpm: b, firstBeat: f, songOffset: s };
}
// The same song dropped again (media is not saved in the project) keeps the tempo and first beat, which the user may
// have corrected; another song brings its own.
export function applyAnalysis(a: Analysis, songDuration: number, name: string): void {
  media.hits = a.hits; media.songDuration = songDuration;
  const p = now(), same = p.media.song === name;
  loaded({ ...retime(p, same ? p.bpm : a.bpm, same ? p.firstBeat : a.firstBeat, p.songOffset), media: { ...p.media, song: name } });
}
export function setBpm(bpm: number): void { const p = now(); commit(retime(p, bpm, p.firstBeat, p.songOffset), {}, 'bpm'); }
export function setFirstBeat(seconds: number): void { const p = now(); commit(retime(p, p.bpm, seconds, p.songOffset), {}, 'firstBeat'); }
export function setSongOffset(seconds: number): void { const p = now(); commit(retime(p, p.bpm, p.firstBeat, seconds), {}, 'songOffset'); }
// The song the project names but has not loaded: the song strip asks for it, unless it is the sound of the video loaded
// now (on its way, or unreadable: asking for the same file cannot help), or the result is already asking for that same
// file as its video (its sound comes back with it).
export function missingSong(): string | null {
  const p = now(), { song, source } = p.media;
  if (song === null || media.songFile || song === media.sourceFile?.name) return null;
  return song === source && !media.sourceFile && needsVideo(p) ? null : song;
}

export function seek(t: number): void {
  clock.t = clamp(Number.isFinite(t) ? t : 0, 0, store.get().project.duration);
  say(null);
}
export function setDuration(seconds: number): void {
  if (!Number.isFinite(seconds)) return;
  const duration = clamp(seconds, 0.1, 600);
  if (duration === now().duration) return;
  clock.t = Math.min(clock.t, duration);
  commit({ ...now(), duration }, {}, 'duration');
}

function load<T extends HTMLVideoElement | HTMLImageElement>(el: T, url: string, ready: string): Promise<T> {
  return new Promise((resolve, reject) => {
    el.addEventListener(ready, () => resolve(el), { once: true });
    el.addEventListener('error', () => reject(new Error('load')), { once: true });
    el.src = url;
  });
}

// a picture's size once drawn: its long side no longer than 1920, as the export's, keeping its shape
export function stillSize(w: number, h: number): [number, number] {
  const k = Math.min(1, 1920 / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

// The length a project takes when a video of `clip` seconds (null: a picture, with none) is loaded: the clip's when
// the graph is bare (video into out) or `fit` asks for it, else its own.
export function lengthOnLoad(p: Project, clip: number | null, fit: boolean): number {
  const bare = Object.keys(p.nodes).every((id) => id === 'source' || id === 'out');
  return bare || fit ? clamp(clip ?? 10, 0.1, 600) : p.duration;
}

// fit: the project takes the clip's length whatever its graph (see lengthOnLoad). still: asked once the file has loaded,
// just before it is used; false drops it quietly (relink uses it to give way to a file dropped meanwhile).
export async function loadSource(file: File, fit = false, still = () => true): Promise<void> {
  const kind = kindOf(file), isVideo = kind === 'video';
  if (!isVideo && kind !== 'picture') return say("that's not a video or picture");
  const url = URL.createObjectURL(file);
  try {
    let video: HTMLVideoElement | null = null, image: HTMLCanvasElement | null = null;
    if (isVideo) {
      const v = document.createElement('video');
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
      video = await load(v, url, 'loadeddata');
      if (!usable(v.videoWidth, v.videoHeight, v.duration)) throw new Error('empty');
    } else {
      const img = await load(document.createElement('img'), url, 'load');
      if (!usable(img.naturalWidth, img.naturalHeight)) throw new Error('empty');
      // drawn once at load: the engine uploads this canvas once, and the exporter draws every frame from it
      image = document.createElement('canvas');
      [image.width, image.height] = stillSize(img.naturalWidth, img.naturalHeight);
      image.getContext('2d')!.drawImage(img, 0, 0, image.width, image.height);
      URL.revokeObjectURL(url);
    }
    if (!still()) { URL.revokeObjectURL(url); video?.removeAttribute('src'); video?.load(); return; }
    unshuffle();   // the project's own back first, so both it and a shuffled clip are let go
    release(media.video);
    Object.assign(media, {
      sourceFile: file, video, image,
      sourceWidth: video?.videoWidth ?? image!.width,
      sourceHeight: video?.videoHeight ?? image!.height,
      sourceDuration: video?.duration ?? 0,
    });
    // the user's own file in place of the demo clip fits the project to it, as the first file dropped would
    const project = now(), was = project.media.source, fits = fit || (was === DEMO.source && file.name !== DEMO.source);
    loaded({ ...project, media: { ...project.media, source: file.name }, duration: lengthOnLoad(project, video?.duration ?? null, fits) },
      video ? { playing: true } : {});
    clock.t = video ? 0 : Math.min(clock.t, store.get().project.duration);
    // Unless the user chose a song, or the project names another, the new video's own sound becomes the song; a picture
    // without sound takes the last video's away.
    // ponytail: reads the whole video file into memory to decode its sound; very large files may fail and stay silent.
    if (replacesSong('video', media.songFrom, now().media.song, file.name, was)) {
      (video ? decode(file) : Promise.resolve(null)).then((b) => {
        if (b) return takeSong(file, b, 'video', was);
        if (media.songFrom === 'video' && media.sourceFile === file) dropSong();
      });
    }
  } catch {
    URL.revokeObjectURL(url);
    say(isVideo ? "this browser can't play that video" : "can't open that picture");
  }
}

// an offline context decodes without opening the speakers, so it needs no user gesture; it resamples to its rate
async function decode(file: File, rate = 44100): Promise<AudioBuffer | null> {
  try { return await new OfflineAudioContext(1, 1, rate).decodeAudioData(await file.arrayBuffer()); } catch { return null; }
}

// The video's own sound for an export, decoded at the song's rate (48000 with no song), when the source's sound slider
// can be above 0 (wired, moved by its own formula, or set or ramped above 0) and the song is not that sound already;
// else null, as for a video with no sound or one that fails to decode. Null at once, not a promise, when there is
// nothing to decode, so such an export starts as it always did.
export function videoSound(): Promise<AudioBuffer | null> | null {
  const s = now().nodes.source.params.sound;
  const on = s.from !== null || s.code !== undefined || s.start > 0 || (s.end ?? 0) > 0;
  return on && media.video && media.sourceFile && media.songFrom !== 'video' ? decode(media.sourceFile, media.songBuffer?.sampleRate ?? 48000) : null;
}

// A song the user chose always wins. A video's own sound replaces another video's sound or the demo beat standing in;
// with no song loaded it becomes the song only when the project (naming `named`) names no song, names this file, the
// video `was` that this one replaces (that video's sound) or the demo beat, so a different song the project names is
// still asked for. The demo beat standing in fills only an empty slot, where the project names no song or the beat.
// Asked again when a song is ready, so whichever finishes analysing first, the user's song ends up playing.
export const replacesSong = (next: SongFrom, current: SongFrom | null, named: string | null, name: string, was: string | null): boolean =>
  next === 'user' || (next === 'video' && (current === 'video' || current === 'demo'))
  || (current === null && (named === null || named === name || named === was || (next === 'video' && named === DEMO.song)));

// was: for a video's sound, the video the project named before this one; still: as loadSource's
async function takeSong(file: File, buffer: AudioBuffer, from: SongFrom, was: string | null, still = () => true): Promise<void> {
  say('listening');
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));   // let it show before analyse holds the page
  // meanwhile the user may have chosen a song, or another video replaced this one
  if (!still() || !replacesSong(from, media.songFrom, now().media.song, file.name, was) || (from === 'video' && media.sourceFile !== file)) return say(null);
  const mono = new Float32Array(buffer.length), n = buffer.numberOfChannels;
  for (let c = 0; c < n; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) mono[i] += d[i] / n;
  }
  let analysis: Analysis;
  try { analysis = analyse(mono, buffer.sampleRate); } catch { return say("this browser can't play that song"); }
  if (media.audio) { media.audio.pause(); URL.revokeObjectURL(media.audio.src); }
  Object.assign(media, { songFile: file, songBuffer: buffer, audio: new Audio(URL.createObjectURL(file)), songFrom: from });
  applyAnalysis(analysis, buffer.duration, file.name);
}

function dropSong(): void {
  stopSong();
  const p = now();
  loaded({ ...p, media: { ...p.media, song: null } });
}

// the song stopped and its file's address freed, and every trace of it gone from media
function stopSong(): void {
  if (media.audio) { media.audio.pause(); URL.revokeObjectURL(media.audio.src); }
  Object.assign(media, noSong());
}
// A stand-in a project naming `named` does not want is let go, as a reload of that project would not load it: the demo
// clip, and the demo beat standing in (one the user chose stays). The project and its history stay as they are.
function letGo(named: Project['media']): void {
  const want = demoWanted(named, { source: false, song: false });
  const clip = media.sourceFile?.name === DEMO.source && !want.source, beat = media.songFrom === 'demo' && !want.song;
  if (clip) {
    unshuffle();
    release(media.video);
    Object.assign(media, { sourceFile: null, video: null, image: null, sourceWidth: 0, sourceHeight: 0, sourceDuration: 0 });
  }
  if (beat) stopSong();
  if (clip || beat) store.set({ mediaVersion: store.get().mediaVersion + 1 });
}
// After the whole project is replaced (New, Open, undo or redo across one), what is loaded is what a reload of it would
// give: its own media from where relink finds them, then the demo files it wants and has not, as on start but keeping
// the undo steps; the stand-ins it does not want went as it came (see letGo). Resolves once relink is done; the demo
// is then on its way. fit: as loadDemo's (New).
async function follow(fit = false): Promise<void> {
  await relink();
  const want = demoWanted(now().media, { source: media.sourceFile !== null, song: media.songFile !== null });
  if (want.source || want.song) void loadDemo(want, fit ? 'fit' : true);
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
// None while live: export is the offline, exact path, from the song.
export async function exportVideo(given?: ExportDeps): Promise<void> {
  if (exportController || media.live) return;
  const controller = exportController = new AbortController();
  try {
    // the exporter, and Mediabunny with it, is fetched on the first export
    const deps = given ?? { ...(await import('../export/exportMp4')), download };
    if (!deps.canExport()) return say('export needs a newer browser');
    // the desktop app asks where first, so a long export is not followed by a question
    const to = isDesktop ? await pickSave(offered('mp4')) : null;
    if (isDesktop && !to) return;
    const { project } = store.get();
    // 30 fps until the exporter knows the source's own rate
    store.set({ exporting: { done: 0, total: Math.round(project.duration * 30) }, message: null });
    const sound = videoSound();
    const { blob } = await deps.exportMp4({
      project, timing: timing(), sourceFile: media.sourceFile, image: media.image, songBuffer: media.songBuffer, soundBuffer: sound && await sound,
      onProgress: (done, total) => store.set({ exporting: { done, total } }), signal: controller.signal,
    });
    if (to) await writePath(to, blob); else deps.download(blob, 'desin.mp4');
  } catch {
    if (!controller.signal.aborted) say("export didn't work");
  } finally {
    exportController = null;
    if (store.get().exporting) store.set({ exporting: null });
  }
}
export function cancelExport(): void { exportController?.abort(); }

// the frame as it is at the press; the desktop app then asks where
export async function savePng(): Promise<void> {
  const blob = await resultPng();
  if (!blob) return;
  if (!isDesktop) return download(blob, 'desin.png');
  const to = await pickSave(offered('png'));
  if (to) await writePath(to, blob).catch(() => say("That file couldn't be saved"));
}

// still: as loadSource's; from: 'demo' for the demo beat standing in
export async function loadSong(file: File, still = () => true, from: SongFrom = 'user'): Promise<void> {
  const buffer = await decode(file);
  if (buffer) await takeSong(file, buffer, from, null, still);
  else say("this browser can't play that song");
}

// what is saved or exported is offered the project file's name; a file opened or saved goes to the top of the recents
const named = (ext: string) => withExt(doc.path ?? 'Untitled', ext);
// an export or snapshot of a folder project is offered its exports folder
const offered = (ext: string) => (doc.folder && doc.path ? exportPath(doc.path, ext) : named(ext));
// Open and New begin a document, with the file it came from or none. A folder project's file is not a recent one: it
// is listed with its folder.
function opened(path: string | null, folder = false): void {
  showDoc({ path, folder });
  if (path && !folder) keepRecent(remember(store.get().recent, path));
}
// Save and Save as move the document saved, every step of it, to the file written; the title, if it is still on screen
// (an undo or redo may have moved on while the file was written)
function saved(d: typeof doc, path: string, folder: boolean): void {
  Object.assign(d, { path, folder });
  if (d === doc) showDoc(doc);
  if (!folder) keepRecent(remember(store.get().recent, path));
}
function keepRecent(recent: string[]): void { store.set({ recent }); writeRecent(recent); }

// The web build downloads the project. The desktop app writes it to its file, asking where the first time, or every
// time for Save as; with the paths of the video and song where they were read from disk, so opening it finds them. In
// a folder project each is linked into its media folder first and named there, media/<name>; one that cannot be
// linked keeps its own path, and the message line says so. One Save at a time, in the order pressed: each writes the
// project, document and files on screen when it was pressed, so one pressed while another is being written
// (a long copy into a folder project) waits for it, then writes the newer project, or asks where for Save as.
let saving = Promise.resolve();
export function saveProject(as = false): Promise<void> {
  const p = now(), d = doc, files = { source: media.sourceFile, song: media.songFile };
  if (!isDesktop) { download(new Blob([serialise(p)], { type: 'application/json' }), 'desin.json'); return saving; }
  saving = saving.catch(() => {}).then(() => writeProject(p, d, files, as));
  return saving;
}
async function writeProject(p: Project, d: typeof doc, files: { source: File | null; song: File | null }, as: boolean): Promise<void> {
  const path = (!as && d.path) || await pickSave(withExt(d.path ?? 'Untitled', 'desin'));
  if (!path) return;
  const folder = path === d.path ? d.folder : await isFolderProject(path);
  // A slot with a file loaded takes that file's path (none for the demo); an empty one keeps the path it had, made
  // whole when saved elsewhere (a folder project's is inside its folder).
  const unlinked = new Set<string>();
  const at = async (file: File | null, had?: string) => {
    const from = file ? pathOf(file) : had && d.path && path !== d.path ? resolveMedia(d.path, had) : had;
    return file && from && folder ? linkMedia(file, path).catch(() => { unlinked.add(file.name); return from; }) : from;
  };
  try {
    const paths = { sourcePath: await at(files.source, p.media.sourcePath), songPath: await at(files.song, p.media.songPath) };
    await writePath(path, new Blob([serialise({ ...p, media: { ...p.media, ...paths } })]));
  } catch { return say("That file couldn't be saved"); }
  saved(d, path, folder);
  if (unlinked.size) say(PROJECTS.unlinked([...unlinked]));
}

// the store's patch for a project replaced as a whole: the canvas fits it to the view
const replaced = (): Partial<AppState> => ({ projectVersion: store.get().projectVersion + 1 });

// The project a file holds, to replace the current one; anything unreadable throws before anything changes, then live
// stops. The stand-ins it does not want are let go first (see letGo). With a song still loaded its offset is kept inside
// the song; without one it waits, as the parser left it, for the song to come back.
function adopt(text: string): Project {
  const project = parseProject(text);
  stopLive();
  clock.t = 0;
  letGo(project.media);
  return media.songDuration > 0 ? retime(project, project.bpm, project.firstBeat, project.songOffset) : project;
}

// its media comes from where the project file says (the desktop app), or from the library where it is there, or from
// the demo where it wants it (see follow)
export async function openProject(file: File): Promise<void> {
  const path = isDesktop ? pathOf(file) ?? null : null, folder = !!path && await isFolderProject(path);
  try { commit(adopt(await file.text()), { selected: null, playing: false, ...replaced() }); } catch { return say("that file isn't a desin project"); }
  if (isDesktop) opened(path, folder);
  await follow();
}

// the autosaved text at startup, where the history begins; a missing or unreadable one is dropped silently
export function restore(text: string | null): void {
  if (text === null) return;
  try {
    const project = adopt(text);
    forget();
    store.set({ project, selected: null, playing: false, message: null, ...replaced() });
  } catch { /* discarded */ }
}

// Starts over at time 0 with a template's graph (an unknown one is empty), not live. The files loaded stay attached:
// their names, the video's length and the song's tempo. Where it wants the demo and has not got it, the demo stands in
// (see follow).
export function newProject(template = 'empty'): void {
  stopLive();
  const p = now(), source = media.sourceFile !== null, song = media.songFile !== null;
  clock.t = 0;
  commit({
    ...(TEMPLATES.find((t) => t.id === template) ?? TEMPLATES[0]).build(),
    ...(source ? { duration: p.duration } : {}),
    ...(song ? { bpm: p.bpm, firstBeat: p.firstBeat } : {}),
    media: { source: source ? p.media.source : null, song: song ? p.media.song : null },
  }, { selected: null, ...replaced() }, 'new');
  if (isDesktop) opened(null);
  void follow(true);
}

// the bundled clip and beat, in public/demo
export const DEMO = { source: 'desin-demo-rose.mp4', song: 'desin-demo-beat.wav' };
export const DEMO_CREDIT = 'Demo clip: rose time-lapse by Alex Tr, CC BY 3.0';
export const DEMO_CREDIT_URL = 'https://commons.wikimedia.org/wiki/File:Time-lapse_of_opening_red_rose_isolated_on_black_background.Blooming_red_roses_flower_buds.webm';

// Each demo file stands in where nothing is loaded and the project names that file or none; a project naming another
// file still asks for its own. The beat goes with the demo clip: where the project names no song it stands in only
// beside no video or the demo clip, since a video of the user's own brings its own sound.
export function demoWanted(named: Project['media'], loaded: { source: boolean; song: boolean }): { source: boolean; song: boolean } {
  const withDemoClip = named.source === null || named.source === DEMO.source;
  return {
    source: !loaded.source && withDemoClip,
    song: !loaded.song && (named.song === DEMO.song || (named.song === null && withDemoClip)),
  };
}

const demoUrl = (name: string) => `${import.meta.env.BASE_URL}demo/${name}`;

// Loaded as if dropped: the video first, so its (missing) sound is settled before the song. Both are fetched before
// either is loaded, so a fetch that fails changes nothing but the message. keep: the demo stands in for a project put on
// screen whole (a first visit, New, Open, undo, redo), so the undo steps from before the load are kept, unless a file
// was loaded meanwhile: the demo is the app's own stand-in, not a file the user chose. 'fit': the project was also just
// made to show the demo (New, or a first visit), so it takes the clip's length. The clip is taken only while the
// project names the video it named when asked (an undo or redo may move on meanwhile). from: the beat stands in ('demo':
// start, New, Open, undo, redo, Use the demo clip), and then a video of the user's own with sound replaces it, and it
// is taken only while the project still wants it; or the user chose it ('user': the library's demo item).
export async function loadDemo(want: { source: boolean; song: boolean }, keep: boolean | 'fit' = false, from: SongFrom = 'demo'): Promise<void> {
  const get = async (name: string, type: string) => {
    const res = await fetch(demoUrl(name));
    if (!res.ok) throw new Error(name);
    return new File([await res.blob()], name, { type });
  };
  const had = { source: media.sourceFile, song: media.songFile }, named = now().media.source;
  try {
    const [source, song] = await Promise.all([want.source && get(DEMO.source, 'video/mp4'), want.song && get(DEMO.song, 'audio/wav')]);
    const kept = { undo: history.undo, redo: history.redo }, still = () => now().media.source === named;
    // a file the user dropped while these were on their way is kept
    if (source && media.sourceFile === had.source && still()) await loadSource(source, keep === 'fit', still);
    const wanted = () => from !== 'demo' || demoWanted(now().media, { source: false, song: false }).song;
    if (song && media.songFile === had.song && wanted()) await loadSong(song, wanted, from);
    // ponytail: undo steps taken while the two load are replaced by those kept (the edits themselves stay)
    const took = (source && media.sourceFile === source) || (song && media.songFile === song);
    if (keep && took && [had.source, source].includes(media.sourceFile) && [had.song, song, source].includes(media.songFile)) {
      Object.assign(history, { ...kept, key: '' });
      store.set({});   // the undo button looks again
    }
  } catch { say("Couldn't load the demo clip"); }
}

// At startup: the autosave, or on a first visit the terminal template with nothing to undo; then its media from the
// library, and the demo where demoWanted says (an autosave naming a video of its own and no song gains no song). The
// first visit's project takes the clip's length; an autosave takes it only by the usual rule (a bare graph), as when
// its video is dropped again.
export async function start(saved: string | null): Promise<void> {
  // the desktop app's library leaves its files on disk; its recent projects and projects folder are in its storage
  if (isDesktop) { setBackend(diskLibrary()); store.set({ recent: readRecent(), projectsFolder: readProjectsFolder() }); }
  if (saved === null) {
    store.set({ project: TEMPLATES.find((t) => t.id === 'terminal')!.build(), ...replaced() });
    forget();
  } else restore(saved);
  await relink();
  await loadDemo(demoWanted(now().media, { source: media.sourceFile !== null, song: media.songFile !== null }), saved === null && 'fit');
}

// Of several files dropped: the first project file, the first video or picture, the first song. With no video or
// picture, the first other file is passed on as the source, to be told it is not one. Sorted by name and type alone.
export function sortDrop<F extends { name: string; type: string }>(files: F[]): { project?: F; source?: F; song?: F } {
  const isProject = (f: F) => f.name.endsWith('.json') || f.name.endsWith('.desin') || f.type === 'application/json';
  const isSong = (f: F) => kindOf(f) === 'song';
  return {
    project: files.find(isProject),
    source: files.find((f) => kindOf(f) === 'video' || kindOf(f) === 'picture') ?? files.find((f) => !isProject(f) && !isSong(f)),
    song: files.find(isSong),
  };
}
// the project is opened before the media, so the media is attached to it
export async function openDropped(files: File[]): Promise<void> {
  if (store.get().exporting) return;
  const { project, source, song } = sortDrop(files);
  if (project) await openProject(project);
  if (source) openMedia(source, 'source');
  if (song) openMedia(song, 'song');
}
// Files dropped on the desktop app's window, which come with their paths: sorted as a page's drop is, and only those
// it opens read from disk.
export async function openDroppedPaths(paths: string[]): Promise<void> {
  if (store.get().exporting) return;
  const { project, source, song } = sortDrop(paths.map((path) => ({ name: baseName(path), type: typeOf(path), path })));
  await openDropped(await fromDisk([project, source, song].flatMap((f) => (f ? [f.path] : []))));
}

// The desktop app's open dialogs, in place of the page's file inputs: a project, the video or picture, the song, or
// files for the library (read and kept one at a time, so only one is in memory).
export async function choose(what: Choice): Promise<void> {
  const paths = await pick(what);
  if (what === 'library') { for (const path of paths) await addToLibrary(await fromDisk([path])); return; }
  const [file] = await fromDisk(paths);
  if (file) await (what === 'project' ? openProject(file) : openMedia(file, what));
}
// The desktop app's Add folder: a folder picked in the system's folder dialog (which lets the app read it and all under
// it, from then on) and its videos, pictures and songs, its folders' too, kept in the library one at a time, in a set
// named after the folder. The page's is a folder input, whose files go to addToLibrary, which finds their set.
// ponytail: each file kept lists the library again (in the app, a check of every item's file), so a folder of n files
// costs n^2 checks; list once at the end if folders of hundreds drag
export async function addFolder(): Promise<void> {
  const folder = await pickFolder();
  if (!folder) return;
  const paths = await filesIn(folder).catch(() => null);
  if (!paths) return say("That folder couldn't be read");
  for (const path of paths) if (typeOf(path)) await addToLibrary(await fromDisk([path]), baseName(folder));   // typed: media
}
// files read from disk; one that cannot be read is left out, and said
async function fromDisk(paths: string[]): Promise<File[]> {
  const files: File[] = [];
  for (const path of paths) {
    try { files.push(await readPath(path)); } catch { say("That file couldn't be opened"); }
  }
  return files;
}
// a recent project, from where it was; one that has gone is taken off the list
export async function openRecent(path: string): Promise<void> {
  const file = await readPath(path).catch(() => null);
  if (file) return openProject(file);
  keepRecent(store.get().recent.filter((p) => p !== path));
  say('That project has moved or been deleted');
}

// The desktop start screen's projects: the projects folder's, newest first; none when there is none or it cannot be
// read. A list read for a folder changed meanwhile is dropped.
export async function refreshProjects(): Promise<void> {
  const folder = store.get().projectsFolder;
  const projects = folder ? await listProjects(folder).catch(() => []) : [];
  if (store.get().projectsFolder === folder) store.set({ projects });
}
// the projects folder, picked in the system's folder dialog and kept; cancelled, nothing changes
export async function chooseProjectsFolder(): Promise<void> {
  const folder = await pickFolder();
  if (!folder) return;
  writeProjectsFolder(folder);
  store.set({ projectsFolder: folder });
  await refreshProjects();
}
// A new project in the projects folder, called `name` (trimmed), from a template: its folders made, then begun as New
// begins one (the files loaded stay attached) and saved to its file at once, its media linked in. Returns why the name
// cannot be used, and then nothing is made or written; else null (a disk that refuses is said in the message line).
export async function newFolderProject(name: string, template: string): Promise<NameProblem | null> {
  const folder = store.get().projectsFolder;
  if (!folder) return null;
  try {
    const problem = await makeProject(folder, name);
    if (problem) return problem;
  } catch { say(PROJECTS.unmade); return null; }
  // the Save comes after both, so it takes the new project and its document, and writes them after any Save before it
  newProject(template);
  opened(projectFile(folder, name.trim()), true);
  await saveProject();
  return null;
}

// A file the user chose (dropped, or picked in a file dialog) loaded as the video or picture, or as the song; then kept
// in the library once it is in use. Storing never holds up the load, and a file that did not load is not kept.
export async function openMedia(file: File, as: 'source' | 'song'): Promise<void> {
  await (as === 'song' ? loadSong(file) : loadSource(file));
  if (media.sourceFile === file || media.songFile === file) void addToLibrary([file]);
}

// The library as the drawer lists it: the demo pair (measured from their files once), then what is kept, newest first.
// A library that cannot be read lists only the demo pair.
const DEMO_ITEMS: Item[] = [
  { id: 'demo:video', name: DEMO.source, kind: 'video', size: 0, added: 0, seconds: 0, thumb: null, demo: true },
  { id: 'demo:song', name: DEMO.song, kind: 'song', size: 0, added: 0, seconds: 0, thumb: null, demo: true },
];
let demoItems: Promise<Item[]> | undefined;
export async function refreshLibrary(): Promise<void> {
  demoItems ??= Promise.all(DEMO_ITEMS.map(async (d) => ({ ...d, ...(await measure(demoUrl(d.name), d.kind)) })));
  const [demo, kept] = await Promise.all([demoItems, backend.list().catch(() => [])]);
  store.set({ library: order([...demo, ...kept]) });
}
// the drawer, its list read again each time it opens
export function showLibrary(open: boolean): void {
  store.set({ libraryOpen: open });
  if (open) void refreshLibrary();
}
// Each video, picture and song among the files, measured and stored; anything else is passed over. A file that cannot
// be stored (no space left, or storage blocked) stays in use for this session, if it is in use. Each is kept in `set`
// where one is given (the app's Add folder), else in the folder a page's folder input found it in (the first folder of
// its path there), else in the set it was kept in before, if any: a clip of a set dropped to be used stays in its set.
// A set's name is cut to 80 characters.
export async function addToLibrary(files: File[], set?: string, measured = measure): Promise<void> {
  let lost: File | null = null, before: Map<string, string | undefined> | undefined;
  for (const file of files) {
    const kind = kindOf(file);
    if (!kind) continue;
    const id = idOf(file.name, file.size);
    try {
      const folder = set ?? (file.webkitRelativePath?.split('/').slice(0, -1)[0] || undefined);
      before ??= folder === undefined ? new Map((await backend.list().catch(() => [])).map((i) => [i.id, i.set])) : undefined;
      const kept = (folder ?? before?.get(id))?.slice(0, SET_LENGTH);
      await backend.put({ id, name: file.name, kind, size: file.size, added: Date.now(), ...(await measured(file, kind)), ...(kept ? { set: kept } : {}) }, file);
    } catch { lost = file; }
  }
  if (lost) say(media.sourceFile === lost || media.songFile === lost ? "That file is in use but couldn't be kept in the library" : "That file couldn't be kept in the library");
  await refreshLibrary();
}
// Only the library's copy goes: a project using it keeps it until it is reloaded, when the usual prompt returns.
export async function removeFromLibrary(id: string): Promise<void> {
  if (id.startsWith('demo:')) return;
  try { await backend.remove(id); } catch { /* the library cannot be written: the item stays */ }
  await refreshLibrary();
}
// every item of a set, as removeFromLibrary removes one; shuffle drawing from it falls back to every video
export async function removeSet(name: string): Promise<void> {
  for (const i of await backend.list().catch(() => [])) if (i.set === name) await backend.remove(i.id).catch(() => {});
  await refreshLibrary();
}
// As if the file had been dropped: a video or picture becomes the project's video, a song its song. A demo item comes
// from the demo, its beat a song the user chose. An item removed meanwhile (in another tab) says so, and the list is
// read again.
export async function useFromLibrary(id: string): Promise<void> {
  if (store.get().exporting) return;
  if (id.startsWith('demo:')) return loadDemo({ source: id === 'demo:video', song: id === 'demo:song' }, false, 'user');
  const file = await backend.file(id).catch(() => null);
  if (!file) { say('That item is no longer in the library'); return refreshLibrary(); }
  await (kindOf(file) === 'song' ? loadSong(file) : loadSource(file));
}
// The library item being dragged out of the drawer. In the app the window, not the page, may hear it dropped (as a drop
// with no files): whichever hears the drop first takes the item, so it is used once. It is let go when the drag leaves
// the window or is cancelled; not at dragend, which the page may hear before the window's drop reaches it.
let dragged: string | null = null;
export function dragItem(id: string): void { dragged = id; }
const taken = () => { const id = dragged; dragged = null; return id; };
// a library item dropped on the page: on the web as ever, in the app only if the window has not taken it already
export function dropItem(id: string): void { if (!isDesktop || taken()) void useFromLibrary(id); }
// What the desktop app's window hears of a drag: files from outside, with their paths, or, with none, a library item
// dragged out of the drawer. Returns whether something it takes is over the window (the drop frame shows).
export function windowDrag(type: 'enter' | 'drop' | 'leave', paths: string[]): boolean {
  if (type === 'enter') return paths.length > 0 || dragged !== null;
  if (type === 'leave') dragged = null;
  else if (paths.length) void openDroppedPaths(paths);
  else { const id = taken(); if (id) void useFromLibrary(id); }
  return false;
}
// The video or picture, and the song, a project names but has not loaded: in the desktop app first from the path the
// project file gives, while that path still ends in the name; else from the library where it holds a file of that
// name (the newest). A song that is the video's own sound comes back with the video; the demo is never in the library
// (start and follow load it). Nothing is stored again. The media is loaded and the project stays as it was: the undo
// steps, the length (a load fits a bare graph to its clip) and the timing are put back. A file that cannot be read, or
// a library that cannot be, leaves its prompt. A path that is not absolute is a folder project's media link, inside
// the project file's folder and perhaps numbered (read under the name the project gives it); a file not found there
// nor in the library is named in the message line.
// ponytail: undo steps and length or timing changes made while the files load are replaced by those kept (graph edits
// stay); a video's own sound, analysed after relink is done, clears the undo steps as it does for a dropped video
export async function relink(): Promise<void> {
  const { source, song, sourcePath, songPath } = now().media;
  const wantSource = source !== null && source !== DEMO.source && source !== media.sourceFile?.name;
  const wantSong = song !== null && song !== DEMO.song && song !== source && song !== media.songFile?.name;
  if (!wantSource && !wantSong) return;
  const had = { source: media.sourceFile, song: media.songFile };
  try {
    let items: Promise<Item[]> | undefined;   // the library, read once, and only if a file is looked for there
    // the newest item of that name: for the video, a video or picture; a song may be any file with sound
    const fromLibrary = async (name: string | null, asSong: boolean) => {
      const i = order(await (items ??= backend.list())).find((i) => i.name === name && (asSong || i.kind !== 'song'));
      return i ? backend.file(i.id) : null;
    };
    // each file stands alone: one that cannot be found or read is left to its prompt, and the other still loads
    const missing: string[] = [];
    const find = async (name: string | null, path: string | undefined, asSong: boolean): Promise<File | null> => {
      try {
        const at = isDesktop && path && doc.path ? resolveMedia(doc.path, path) : path, linked = isDesktop && at !== path;
        const named = !!at && (linked ? linksTo(path!, name!) : baseName(at) === name);
        const file = (isDesktop && named ? await readPath(at!, undefined, name!).catch(() => null) : null) ?? await fromLibrary(name, asSong);
        if (!file && linked) missing.push(name!);
        return file;
      } catch { return null; }
    };
    const [s, g] = await Promise.all([wantSource ? find(source, sourcePath, false) : null, wantSong ? find(song, songPath, true) : null]);
    const steps = { undo: history.undo, redo: history.redo }, before = now();
    // A file the user dropped meanwhile wins: each load gives way, just before it would be used, to one that came in
    // since relink began (for the song, one the user chose; the video's own sound does not count).
    if (s) await loadSource(s, false, () => media.sourceFile === had.source);
    if (g) await loadSong(g, () => media.songFile === had.song || media.songFrom !== 'user');
    // put back only when relink loaded something and nothing else was loaded since it began
    const took = (s !== null && media.sourceFile === s) || (g !== null && media.songFile === g);
    if (took && [had.source, s].includes(media.sourceFile) && [had.song, g, s].includes(media.songFile)) {
      const { duration, bpm, firstBeat, songOffset } = before;
      Object.assign(history, { ...steps, key: '' });
      store.set({ project: { ...now(), duration, bpm, firstBeat, songOffset } });
    }
    if (isDesktop && missing.length) say(PROJECTS.missing(missing));
  } catch { /* the prompts stay */ }
}
