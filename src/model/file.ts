import { MAX_CODE } from './expr';
import { cleanKeys, MAX_KEYS, MAX_NODES, MAX_XY, secondMark, wiredInto } from './graph';
import { REGISTRY } from './registry';
import type { GraphNode, NodeId, NodeType, Param, Project } from './types';

const BAD = "that file isn't a desin project";
const fail = (): never => { throw new Error(BAD); };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : fail());
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
// own properties only: a file may name 'constructor' or '__proto__'
const typeOf = (v: unknown): NodeType | undefined => (typeof v === 'string' && Object.hasOwn(REGISTRY, v) ? (v as NodeType) : undefined);
// the ids the app gives: the two fixed nodes, and n with a number nextId can still count past
const ID = /^(source|out|n[1-9][0-9]{0,8})$/;

export function serialise(p: Project): string {
  return JSON.stringify(p);
}

// whatever goes wrong while reading a file, the reader sees the one message
export function parseProject(text: string): Project {
  try { return parse(text); } catch { return fail(); }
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
    if (!ID.test(id) || !isObj(n) || n.id !== id || !type) return fail();
    const def = REGISTRY[type];
    if (!Array.isArray(n.inputs) || n.inputs.length !== def.inputs) return fail();
    const inputs = n.inputs.map((i) => link(i, true, false));
    const rawParams = isObj(n.params) ? n.params : {};
    const params: Record<string, Param> = {};
    for (const d of def.params) {
      const r = Object.hasOwn(rawParams, d.name) ? rawParams[d.name] : undefined;
      if (r === undefined) { params[d.name] = { start: d.default, end: null, from: null }; continue; }
      if (!isObj(r)) return fail();
      const start = clamp(r.start === undefined ? d.default : num(r.start), d.min, d.max);
      // a number drives a slider; a picture drives a slider or a map, and only on a picture node
      const from = r.from === undefined ? null : link(r.from, def.family === 'picture', !d.map);
      // a map keeps no marks; a wired effect slider always has its second one, as connectParam gives it
      const end = d.map ? null : r.end !== undefined && r.end !== null ? clamp(num(r.end), d.min, d.max)
        : from !== null && def.family === 'picture' ? secondMark(d, start) : null;
      params[d.name] = { start, end, from };
    }
    // code on code nodes only, keys on keys nodes only
    if ((type === 'code') !== (n.code !== undefined) || (type === 'keys') !== (n.keys !== undefined)) return fail();
    const node: GraphNode = { id, type, inputs, params, x: clamp(num(n.x), -MAX_XY, MAX_XY), y: clamp(num(n.y), -MAX_XY, MAX_XY) };
    if (type === 'code') node.code = typeof n.code === 'string' && n.code.length <= MAX_CODE ? n.code : fail();
    if (type === 'keys') {
      if (!Array.isArray(n.keys) || n.keys.length > MAX_KEYS) return fail();
      node.keys = cleanKeys(n.keys.map((k) => (isObj(k) ? { t: num(k.t), v: num(k.v) } : fail())));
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
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    version: 2, nodes, duration, bpm,
    firstBeat: clamp(num(raw.firstBeat), 0, 60 / bpm), songOffset: clamp(num(raw.songOffset), 0, 86400),
    media: { source: str(media.source), song: str(media.song) },
  };
}
