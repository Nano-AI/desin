import { REGISTRY } from './registry';
import type { GraphNode, NodeId, NodeType, Param, Project } from './types';

const BAD = "that file isn't a desin project";
const fail = (): never => { throw new Error(BAD); };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : fail());
const ids = (v: unknown): string[] => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : fail());
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function serialise(p: Project): string {
  return JSON.stringify(p);
}

export function parseProject(text: string): Project {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return fail(); }
  if (!isObj(raw) || raw.version !== 1 || !isObj(raw.nodes)) return fail();
  const rawNodes = raw.nodes;
  const family = (id: string) => (isObj(rawNodes[id]) && (rawNodes[id] as { type: NodeType }).type in REGISTRY ? REGISTRY[(rawNodes[id] as { type: NodeType }).type].family : undefined);

  const nodes: Record<NodeId, GraphNode> = {};
  for (const [id, n] of Object.entries(rawNodes)) {
    if (!isObj(n) || n.id !== id || typeof n.type !== 'string' || !Object.hasOwn(REGISTRY, n.type)) return fail();
    const type = n.type as NodeType;
    const def = REGISTRY[type];
    const inputs = ids(n.inputs);
    if (inputs.length !== def.inputs || inputs.some((i) => family(i) !== 'picture')) return fail();
    const rawParams = isObj(n.params) ? n.params : {};
    const params: Record<string, Param> = {};
    for (const d of def.params) {
      const r = rawParams[d.name];
      if (r === undefined) { params[d.name] = { start: d.default, end: null, signals: [] }; continue; }
      if (!isObj(r)) return fail();
      const signals = r.signals === undefined ? [] : ids(r.signals);
      if (signals.some((s) => family(s) !== 'signal') || (def.family === 'signal' && signals.length)) return fail();
      params[d.name] = {
        start: clamp(r.start === undefined ? d.default : num(r.start), d.min, d.max),
        end: r.end === undefined || r.end === null ? null : clamp(num(r.end), d.min, d.max),
        signals,
      };
    }
    let range: GraphNode['range'] = null;
    if (n.range !== null && n.range !== undefined) {
      if (!Array.isArray(n.range) || n.range.length !== 2) return fail();
      range = [num(n.range[0]), num(n.range[1])];
    }
    nodes[id] = { id, type, inputs, params, range };
  }
  if (nodes.source?.type !== 'source' || nodes.out?.type !== 'out') return fail();

  // no cycles: depth-first, a node met again while still on the stack is a loop
  const state: Record<NodeId, 1 | 2> = {};
  const visit = (id: NodeId) => {
    if (state[id] === 2) return;
    if (state[id] === 1) fail();
    state[id] = 1;
    nodes[id].inputs.forEach(visit);
    state[id] = 2;
  };
  Object.keys(nodes).forEach(visit);

  const media = isObj(raw.media) ? raw.media : {};
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    version: 1, nodes,
    duration: num(raw.duration), bpm: num(raw.bpm), firstBeat: num(raw.firstBeat), songOffset: num(raw.songOffset),
    media: { source: str(media.source), song: str(media.song) },
  };
}
