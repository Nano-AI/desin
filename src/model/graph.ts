import { REGISTRY } from './registry';
import type { Edge, GraphNode, NodeId, NodeType, Param, PictureType, Project, SignalType } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function makeNode(id: NodeId, type: NodeType, inputs: NodeId[]): GraphNode {
  const params: GraphNode['params'] = {};
  for (const d of REGISTRY[type].params) params[d.name] = { start: d.default, end: null, signals: [] };
  return { id, type, inputs, params, range: null };
}

function nextId(p: Project): NodeId {
  const ks = Object.keys(p.nodes).map((id) => Number(id.slice(1))).filter(Number.isFinite);
  return `n${Math.max(0, ...ks) + 1}`;
}

export function createProject(): Project {
  return {
    version: 1,
    nodes: { source: makeNode('source', 'source', []), out: makeNode('out', 'out', ['source']) },
    duration: 10, bpm: 120, firstBeat: 0, songOffset: 0,
    media: { source: null, song: null },
  };
}

export function insertOnEdge(p: Project, edge: Edge, type: PictureType): { project: Project; id: NodeId } {
  const id = nextId(p);
  const target = p.nodes[edge.to];
  const prev = target.inputs[edge.index];
  const inputs = REGISTRY[type].inputs === 2 ? [prev, prev] : [prev];
  const inputsOfTarget = target.inputs.map((x, i) => (i === edge.index ? id : x));
  return {
    id,
    project: { ...p, nodes: { ...p.nodes, [edge.to]: { ...target, inputs: inputsOfTarget }, [id]: makeNode(id, type, inputs) } },
  };
}

export function removeNode(p: Project, id: NodeId): Project {
  const node = p.nodes[id];
  if (!node || id === 'source' || id === 'out') return p;
  let nodes: Record<NodeId, GraphNode> = {};
  const bypass = node.inputs[0];
  for (const n of Object.values(p.nodes)) {
    if (n.id === id) continue;
    const params: GraphNode['params'] = {};
    for (const [k, v] of Object.entries(n.params)) params[k] = { ...v, signals: v.signals.filter((s) => s !== id) };
    nodes[n.id] = { ...n, params, inputs: REGISTRY[node.type].family === 'picture' ? n.inputs.map((x) => (x === id ? bypass : x)) : n.inputs };
  }
  const reach = new Set(pictureOrder({ ...p, nodes }));
  for (const n of Object.values(nodes)) if (REGISTRY[n.type].family === 'picture' && !reach.has(n.id)) delete nodes[n.id];
  // a signal lives only while some surviving node still lists it
  const plugged = new Set(Object.values(nodes).flatMap((n) => Object.values(n.params).flatMap((v) => v.signals)));
  nodes = Object.fromEntries(Object.entries(nodes).filter(([k, n]) => REGISTRY[n.type].family === 'picture' || plugged.has(k)));
  return { ...p, nodes };
}

export function canMove(p: Project, id: NodeId): boolean {
  const n = p.nodes[id];
  return !!n && id !== 'out' && REGISTRY[n.type].family === 'picture' && n.inputs.length === 1;
}

// Lifts a node out of its wire and puts it on another one. Unlike removeNode, nothing is garbage-collected.
export function moveNode(p: Project, id: NodeId, edge: Edge): Project {
  const target = p.nodes[edge.to];
  if (!canMove(p, id) || !target || edge.to === id || edge.index < 0 || edge.index >= target.inputs.length || target.inputs[edge.index] === id) return p;
  const node = p.nodes[id];
  const bypass = node.inputs[0];
  const nodes = { ...p.nodes };
  for (const n of Object.values(p.nodes)) if (n.inputs.includes(id)) nodes[n.id] = { ...n, inputs: n.inputs.map((x) => (x === id ? bypass : x)) };
  const t = nodes[edge.to];
  nodes[edge.to] = { ...t, inputs: t.inputs.map((x, i) => (i === edge.index ? id : x)) };
  nodes[id] = { ...node, inputs: [t.inputs[edge.index]] };
  return { ...p, nodes };
}

export function addSignal(p: Project, type: SignalType, node: NodeId, param: string): { project: Project; id: NodeId } {
  const target = p.nodes[node];
  if (REGISTRY[target.type].family === 'signal') throw new Error('signals cannot be plugged into signals');
  if (!target.params[param]) throw new Error(`no param ${param} on ${node}`);
  const id = nextId(p);
  const t = { ...target, params: { ...target.params, [param]: { ...target.params[param], signals: [...target.params[param].signals, id] } } };
  return { id, project: { ...p, nodes: { ...p.nodes, [node]: t, [id]: makeNode(id, type, []) } } };
}

export function setParam(p: Project, node: NodeId, name: string, patch: Partial<Pick<Param, 'start' | 'end'>>): Project {
  const n = p.nodes[node];
  const d = REGISTRY[n.type].params.find((x) => x.name === name)!;
  const cur = n.params[name];
  const c = (v: number) => clamp(v, d.min, d.max);
  const next = {
    ...cur,
    start: patch.start === undefined ? cur.start : c(patch.start),
    end: patch.end === undefined ? cur.end : patch.end === null ? null : c(patch.end),
  };
  return { ...p, nodes: { ...p.nodes, [node]: { ...n, params: { ...n.params, [name]: next } } } };
}

export function setRange(p: Project, node: NodeId, range: [number, number] | null): Project {
  return { ...p, nodes: { ...p.nodes, [node]: { ...p.nodes[node], range } } };
}

export function pictureOrder(p: Project): NodeId[] {
  const seen = new Set<NodeId>();
  const order: NodeId[] = [];
  const visit = (id: NodeId) => {
    if (seen.has(id) || !p.nodes[id]) return;
    seen.add(id);
    p.nodes[id].inputs.forEach(visit);
    order.push(id);
  };
  visit('out');
  return order;
}
