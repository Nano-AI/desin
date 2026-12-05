import { compile, MAX_CODE, MAX_VARS, validVar } from './expr';
import {
  cleanKeys, FRAME_MAX, FRAME_MIN, MAX_FRAME_NAME, MAX_FRAMES, MAX_KEYS, MAX_NODES, MAX_XY, secondMark, takesFormula, validFrameId, validId,
  wiredInto,
} from './graph';
import { paramDefs, REGISTRY } from './registry';
import type { GraphNode, NodeId, NodeType, Param, Project } from './types';

const BAD = "that file isn't a desin project";
const fail = (): never => { throw new Error(BAD); };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : fail());
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
// own properties only: a file may name 'constructor' or '__proto__'
const typeOf = (v: unknown): NodeType | undefined => (typeof v === 'string' && Object.hasOwn(REGISTRY, v) ? (v as NodeType) : undefined);

export function serialise(p: Project): string {
  return JSON.stringify(p);
}

// whatever goes wrong while reading a file, the reader sees the one message
export function parseProject(text: string): Project {
  try { return parse(text); } catch { return fail(); }
}

// a code node's variables: at most MAX_VARS valid names, none twice
const varList = (v: unknown): string[] =>
  Array.isArray(v) && v.length <= MAX_VARS && v.every((x) => typeof x === 'string' && validVar(x)) && new Set(v).size === v.length
    ? [...v] : fail();
// A code node saved before it had variables had the inputs a to d. It keeps, in the order a to d, those its formula
// reads, those wired and those set to anything but 0; the others held nothing it used.
const LETTERS = ['a', 'b', 'c', 'd'];
function oldVars(code: string, rawParams: Record<string, unknown>): string[] {
  const c = compile(code, LETTERS);
  const raw = (l: string) => { const r = Object.hasOwn(rawParams, l) ? rawParams[l] : undefined; return isObj(r) ? r : {}; };
  return LETTERS.filter((l) => (c.ok && c.uses.has(l)) || (raw(l).from ?? null) !== null || (raw(l).start ?? 0) !== 0);
}

function parse(text: string): Project {
  const raw: unknown = JSON.parse(text);
  if (!isObj(raw) || raw.version !== 2 || !isObj(raw.nodes) || Object.keys(raw.nodes).length > MAX_NODES) return fail();
  const rawNodes = raw.nodes;
  // a wire must name a node of a family it accepts, never out, or be null
  const link = (v: unknown, picture: boolean, number: boolean): NodeId | null => {
    if (v === null) return null;
    const n = typeof v === 'string' && Object.hasOwn(rawNodes, v) ? rawNodes[v] : undefined;
    const type = isObj(n) ? typeOf(n.type) : undefined;
    const family = type && type !== 'out' ? REGISTRY[type].family : undefined;
    return (family === 'picture' && picture) || (family === 'number' && number) ? (v as NodeId) : fail();
  };

  const nodes: Record<NodeId, GraphNode> = {};
  for (const [id, n] of Object.entries(rawNodes)) {
    const type = isObj(n) ? typeOf(n.type) : undefined;
    if (!validId(id) || !isObj(n) || n.id !== id || !type) return fail();
    const def = REGISTRY[type];
    if (!Array.isArray(n.inputs) || n.inputs.length !== def.inputs) return fail();
    const inputs = n.inputs.map((i) => link(i, true, false));
    const rawParams = isObj(n.params) ? n.params : {};
    // code on code nodes only, text on text nodes only, vars on either, keys on keys nodes only
    if ((type === 'code') !== (n.code !== undefined) || (type === 'text') !== (n.text !== undefined)
      || (type === 'keys') !== (n.keys !== undefined) || (type !== 'code' && type !== 'text' && n.vars !== undefined)) return fail();
    const params: Record<string, Param> = {};
    const node: GraphNode = { id, type, inputs, params, x: clamp(num(n.x), -MAX_XY, MAX_XY), y: clamp(num(n.y), -MAX_XY, MAX_XY) };
    if (type === 'code') {
      node.code = typeof n.code === 'string' && n.code.length <= MAX_CODE ? n.code : fail();
      node.vars = n.vars === undefined ? oldVars(node.code, rawParams) : varList(n.vars);
    }
    if (type === 'text') {
      node.text = typeof n.text === 'string' && n.text.length <= MAX_CODE ? n.text : fail();
      // a variable may not take the name of one of the node's sliders
      node.vars = n.vars === undefined ? [] : varList(n.vars);
      if (node.vars.some((v) => def.params.some((d) => d.name === v))) return fail();
    }
    if (type === 'keys') {
      if (!Array.isArray(n.keys) || n.keys.length > MAX_KEYS) return fail();
      node.keys = cleanKeys(n.keys.map((k) => (isObj(k) ? { t: num(k.t), v: num(k.v) } : fail())));
    }
    for (const d of paramDefs(node)) {
      const r = Object.hasOwn(rawParams, d.name) ? rawParams[d.name] : undefined;
      if (r === undefined) { params[d.name] = { start: d.default, end: null, from: null }; continue; }
      if (!isObj(r)) return fail();
      const start = clamp(r.start === undefined ? d.default : num(r.start), d.min, d.max);
      // a number drives a slider; a picture drives a slider or a map, and only on a picture node; a variable (a text
      // node's as a code node's) takes a number as it is
      const slider = def.family === 'picture' && !node.vars?.includes(d.name);
      const from = r.from === undefined ? null : link(r.from, slider, !d.map);
      // a slider's own formula, on one that may hold it and has no wire: kept as written, whether it works or not
      const code = r.code === undefined ? undefined
        : typeof r.code === 'string' && r.code.length >= 1 && r.code.length <= MAX_CODE && takesFormula(node, d) && from === null ? r.code : fail();
      // a map keeps no marks; a wired effect slider, or one with a formula, always has its second one, as connectParam
      // and setParamCode give it
      const end = d.map ? null : r.end !== undefined && r.end !== null ? clamp(num(r.end), d.min, d.max)
        : (from !== null || code !== undefined) && slider ? secondMark(d, start) : null;
      params[d.name] = code === undefined ? { start, end, from } : { start, end, from, code };
    }
    nodes[id] = node;
  }
  if (nodes.source?.type !== 'source' || nodes.out?.type !== 'out') return fail();

  // no loops through picture inputs or param wires: depth-first, a node met again while still on the stack is a loop
  const state = new Map<NodeId, 1 | 2>();
  const visit = (id: NodeId | null) => {
    if (id === null || state.get(id) === 2) return;
    if (state.get(id) === 1) fail();
    state.set(id, 1);
    wiredInto(nodes[id]).forEach(visit);
    state.set(id, 2);
  };
  Object.keys(nodes).forEach(visit);

  // the bounds the app's own controls keep; songOffset's own bound depends on the song, which only the interface sees,
  // so here it is only kept under a day
  const duration = num(raw.duration), bpm = num(raw.bpm);
  if (duration < 0.1 || duration > 600 || bpm < 40 || bpm > 240) return fail();
  const media = isObj(raw.media) ? raw.media : {};
  // a file's name: no file system gives a longer one than 255
  const str = (v: unknown) => (typeof v === 'string' ? (v.length <= 255 ? v : fail()) : null);
  // the desktop app's paths: kept when they are text no longer than 4096, else dropped
  const path = (v: unknown) => (typeof v === 'string' && v.length <= 4096 ? v : undefined);
  const sourcePath = path(media.sourcePath), songPath = path(media.songPath);
  const frames = raw.frames === undefined ? {} : parseFrames(raw.frames);
  return {
    version: 2, nodes, duration, bpm,
    firstBeat: clamp(num(raw.firstBeat), 0, 60 / bpm), songOffset: clamp(num(raw.songOffset), 0, 86400),
    media: {
      source: str(media.source), song: str(media.song),
      ...(sourcePath === undefined ? {} : { sourcePath }), ...(songPath === undefined ? {} : { songPath }),
    },
    ...(Object.keys(frames).length ? { frames } : {}),
  };
}

// At most MAX_FRAMES frames, each under its own id, named with text of at most MAX_FRAME_NAME; its place and size are
// kept in bounds, as a node's place is.
function parseFrames(raw: unknown): NonNullable<Project['frames']> {
  if (!isObj(raw) || Object.keys(raw).length > MAX_FRAMES) return fail();
  const frames: NonNullable<Project['frames']> = {};
  for (const [id, f] of Object.entries(raw)) {
    if (!validFrameId(id) || !isObj(f) || f.id !== id || typeof f.name !== 'string' || f.name.length > MAX_FRAME_NAME) return fail();
    frames[id] = {
      id, name: f.name, x: clamp(num(f.x), -MAX_XY, MAX_XY), y: clamp(num(f.y), -MAX_XY, MAX_XY),
      w: clamp(num(f.w), FRAME_MIN, FRAME_MAX), h: clamp(num(f.h), FRAME_MIN, FRAME_MAX),
    };
  }
  return frames;
}
