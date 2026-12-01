import { MAX_CODE } from './expr';
import { cleanKeys } from './graph';
import { REGISTRY } from './registry';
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

export function parseProject(text: string): Project {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return fail(); }
  if (!isObj(raw) || raw.version !== 2 || !isObj(raw.nodes)) return fail();
  const rawNodes = raw.nodes;
  // a wire must name a node of the right family, or be null
  const link = (v: unknown, want: 'picture' | 'number'): NodeId | null => {
    if (v === null) return null;
    const n = typeof v === 'string' && Object.hasOwn(rawNodes, v) ? rawNodes[v] : undefined;
    const type = isObj(n) ? typeOf(n.type) : undefined;
    return type && REGISTRY[type].family === want ? (v as NodeId) : fail();
  };

  const nodes: Record<NodeId, GraphNode> = {};
  for (const [id, n] of Object.entries(rawNodes)) {
    const type = isObj(n) ? typeOf(n.type) : undefined;
    if (id === '__proto__' || !isObj(n) || n.id !== id || !type) return fail();
    const def = REGISTRY[type];
    if (!Array.isArray(n.inputs) || n.inputs.length !== def.inputs) return fail();
    const inputs = n.inputs.map((i) => link(i, 'picture'));
    const rawParams = isObj(n.params) ? n.params : {};
    const params: Record<string, Param> = {};
    for (const d of def.params) {
      const r = Object.hasOwn(rawParams, d.name) ? rawParams[d.name] : undefined;
      if (r === undefined) { params[d.name] = { start: d.default, end: null, from: null }; continue; }
      if (!isObj(r)) return fail();
      params[d.name] = {
        start: clamp(r.start === undefined ? d.default : num(r.start), d.min, d.max),
        end: r.end === undefined || r.end === null ? null : clamp(num(r.end), d.min, d.max),
        from: r.from === undefined ? null : link(r.from, 'number'),
      };
    }
    // code on code nodes only, keys on keys nodes only
    if ((type === 'code') !== (n.code !== undefined) || (type === 'keys') !== (n.keys !== undefined)) return fail();
    const node: GraphNode = { id, type, inputs, params, x: num(n.x), y: num(n.y) };
    if (type === 'code') node.code = typeof n.code === 'string' && n.code.length <= MAX_CODE ? n.code : fail();
    if (type === 'keys') {
      if (!Array.isArray(n.keys)) return fail();
      node.keys = cleanKeys(n.keys.map((k) => (isObj(k) ? { t: num(k.t), v: num(k.v) } : fail())));
    }
    nodes[id] = node;
  }
  if (nodes.source?.type !== 'source' || nodes.out?.type !== 'out') return fail();

  // no loops among pictures or among numbers: depth-first, a node met again while still on the stack is a loop
  const acyclic = (links: (n: GraphNode) => (NodeId | null)[]) => {
    const state = new Map<NodeId, 1 | 2>();
    const visit = (id: NodeId | null) => {
      if (id === null || state.get(id) === 2) return;
      if (state.get(id) === 1) fail();
      state.set(id, 1);
      links(nodes[id]).forEach(visit);
      state.set(id, 2);
    };
    Object.keys(nodes).forEach(visit);
  };
  acyclic((n) => n.inputs);
  acyclic((n) => Object.values(n.params).map((v) => v.from));

  // the bounds the app's own controls keep; songOffset's upper bound depends on the song, which only the interface sees
  const duration = num(raw.duration), bpm = num(raw.bpm);
  if (duration < 0.1 || duration > 600 || bpm < 40 || bpm > 240) return fail();
  const media = isObj(raw.media) ? raw.media : {};
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    version: 2, nodes, duration, bpm,
    firstBeat: clamp(num(raw.firstBeat), 0, 60 / bpm), songOffset: Math.max(0, num(raw.songOffset)),
    media: { source: str(media.source), song: str(media.song) },
  };
}
