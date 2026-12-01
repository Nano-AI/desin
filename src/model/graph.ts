import { MAX_CODE } from './expr';
import { REGISTRY } from './registry';
import type { Edge, GraphNode, Key, NodeId, NodeType, Param, PictureType, Port, Project } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isPicture = (n: GraphNode | undefined): n is GraphNode => !!n && REGISTRY[n.type].family === 'picture';
const isNumber = (n: GraphNode | undefined): n is GraphNode => !!n && REGISTRY[n.type].family === 'number';
const put = <T>(xs: T[], i: number, v: T): T[] => xs.map((x, k) => (k === i ? v : x));

function makeNode(id: NodeId, type: NodeType, inputs: (NodeId | null)[], x: number, y: number): GraphNode {
  const params: GraphNode['params'] = {};
  for (const d of REGISTRY[type].params) params[d.name] = { start: d.default, end: null, from: null };
  return {
    id, type, inputs, params, x, y,
    ...(type === 'code' ? { code: 'a' } : {}),
    ...(type === 'keys' ? { keys: [{ t: 0, v: 0 }, { t: 1, v: 1 }] } : {}),
  };
}

function nextId(p: Project): NodeId {
  const ks = Object.keys(p.nodes).map((id) => Number(id.slice(1))).filter(Number.isFinite);
  return `n${Math.max(0, ...ks) + 1}`;
}

const withNode = (p: Project, n: GraphNode): Project => ({ ...p, nodes: { ...p.nodes, [n.id]: n } });

// does following links from `start` reach `goal`?
function reaches(p: Project, start: NodeId, goal: NodeId, links: (n: GraphNode) => (NodeId | null)[]): boolean {
  const seen = new Set<NodeId>();
  const stack = [start];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === goal) return true;
    if (seen.has(id) || !p.nodes[id]) continue;
    seen.add(id);
    for (const x of links(p.nodes[id])) if (x !== null) stack.push(x);
  }
  return false;
}
const numberLinks = (n: GraphNode) => Object.values(n.params).map((v) => v.from);

export function createProject(): Project {
  return {
    version: 2,
    nodes: { source: makeNode('source', 'source', [], 0, 0), out: makeNode('out', 'out', ['source'], 260, 0) },
    duration: 10, bpm: 120, firstBeat: 0, songOffset: 0,
    media: { source: null, song: null },
  };
}

export function addNode(p: Project, type: NodeType, x: number, y: number): { project: Project; id: NodeId } {
  const id = nextId(p);
  return { id, project: withNode(p, makeNode(id, type, Array(REGISTRY[type].inputs).fill(null), x, y)) };
}

// The new node takes over the edge; for mix and switch both inputs start as the node that fed it.
export function insertOnEdge(p: Project, edge: Edge, type: PictureType): { project: Project; id: NodeId } {
  const target = p.nodes[edge.to];
  const prev = target?.inputs[edge.index];
  if (prev === undefined) return { project: p, id: '' };
  const id = nextId(p);
  // an empty input has no far end; stand one in a column to the left
  const from = (prev !== null && p.nodes[prev]) || { x: target.x - 260, y: target.y };
  const node = makeNode(id, type, Array(REGISTRY[type].inputs).fill(prev), (from.x + target.x) / 2, (from.y + target.y) / 2);
  return { id, project: withNode(withNode(p, node), { ...target, inputs: put(target.inputs, edge.index, id) }) };
}

export function connectPicture(p: Project, from: NodeId, edge: Edge): Project {
  const source = p.nodes[from];
  const target = p.nodes[edge.to];
  const cur = target?.inputs[edge.index];
  if (!isPicture(source) || source.type === 'out' || cur === undefined || cur === from) return p;
  if (reaches(p, from, edge.to, (n) => n.inputs)) return p;   // edge.to already feeds from: a loop
  return withNode(p, { ...target, inputs: put(target.inputs, edge.index, from) });
}

export function connectNumber(p: Project, from: NodeId, port: Port): Project {
  const target = p.nodes[port.node];
  if (!isNumber(p.nodes[from]) || !target || !Object.hasOwn(target.params, port.param)) return p;
  if (reaches(p, from, port.node, numberLinks)) return p;
  const cur = target.params[port.param];
  // an effect slider gets its second mark, so the wire has somewhere to push it
  const max = REGISTRY[target.type].params.find((d) => d.name === port.param)!.max;
  const end = isPicture(target) && cur.end === null ? max : cur.end;
  if (cur.from === from && cur.end === end) return p;
  return withNode(p, { ...target, params: { ...target.params, [port.param]: { ...cur, end, from } } });
}

export function disconnect(p: Project, at: Edge | Port): Project {
  if ('to' in at) {
    const target = p.nodes[at.to];
    if (!target?.inputs[at.index]) return p;
    return withNode(p, { ...target, inputs: put(target.inputs, at.index, null) });
  }
  const target = p.nodes[at.node];
  if (!target || !Object.hasOwn(target.params, at.param) || target.params[at.param].from === null) return p;
  return withNode(p, { ...target, params: { ...target.params, [at.param]: { ...target.params[at.param], from: null } } });
}

// A picture with one input is bypassed; otherwise its consumers get null. Wires from a number become null.
export function removeNode(p: Project, id: NodeId): Project {
  const node = p.nodes[id];
  if (!node || id === 'source' || id === 'out') return p;
  const bypass = node.inputs.length === 1 ? node.inputs[0] : null;
  const nodes = { ...p.nodes };
  delete nodes[id];
  for (const n of Object.values(nodes)) {
    const fed = n.inputs.includes(id);
    const wired = Object.keys(n.params).filter((k) => n.params[k].from === id);
    if (!fed && !wired.length) continue;
    const params = { ...n.params };
    for (const k of wired) params[k] = { ...params[k], from: null };
    nodes[n.id] = { ...n, params, inputs: fed ? n.inputs.map((x) => (x === id ? bypass : x)) : n.inputs };
  }
  return { ...p, nodes };
}

export function canMove(p: Project, id: NodeId): boolean {
  const n = p.nodes[id];
  return isPicture(n) && id !== 'out' && n.inputs.length === 1;
}

// Lifts a node out of its wire and puts it on another one. Unlike removeNode, nothing is garbage-collected.
export function moveNode(p: Project, id: NodeId, edge: Edge): Project {
  const at = p.nodes[edge.to]?.inputs[edge.index];
  if (!canMove(p, id) || edge.to === id || at === undefined || at === id) return p;
  const node = p.nodes[id];
  const bypass = node.inputs[0];
  const nodes = { ...p.nodes };
  for (const n of Object.values(p.nodes)) if (n.inputs.includes(id)) nodes[n.id] = { ...n, inputs: n.inputs.map((x) => (x === id ? bypass : x)) };
  const t = nodes[edge.to];
  nodes[edge.to] = { ...t, inputs: put(t.inputs, edge.index, id) };
  nodes[id] = { ...node, inputs: [t.inputs[edge.index]] };
  return { ...p, nodes };
}

export function setParam(p: Project, node: NodeId, name: string, patch: Partial<Pick<Param, 'start' | 'end'>>): Project {
  const n = p.nodes[node];
  if (!n || !Object.hasOwn(n.params, name)) return p;
  const d = REGISTRY[n.type].params.find((x) => x.name === name)!;
  const cur = n.params[name];
  // a value that is not a number is ignored, so nothing unsaveable gets in
  const fit = (v: number | null | undefined, old: number | null) =>
    v === null ? null : v !== undefined && Number.isFinite(v) ? clamp(v, d.min, d.max) : old;
  const start = fit(patch.start, cur.start) ?? cur.start;
  const end = fit(patch.end, cur.end);
  if (start === cur.start && end === cur.end) return p;
  return withNode(p, { ...n, params: { ...n.params, [name]: { ...cur, start, end } } });
}

export function setPosition(p: Project, node: NodeId, x: number, y: number): Project {
  const n = p.nodes[node];
  if (!n || !Number.isFinite(x) || !Number.isFinite(y) || (n.x === x && n.y === y)) return p;
  return withNode(p, { ...n, x, y });
}

export function setCode(p: Project, node: NodeId, code: string): Project {
  const n = p.nodes[node];
  const next = code.slice(0, MAX_CODE);
  if (n?.type !== 'code' || n.code === next) return p;
  return withNode(p, { ...n, code: next });
}

export function setKeys(p: Project, node: NodeId, keys: Key[]): Project {
  const n = p.nodes[node];
  if (n?.type !== 'keys') return p;
  const next = cleanKeys(keys);
  if (JSON.stringify(next) === JSON.stringify(n.keys)) return p;
  return withNode(p, { ...n, keys: next });
}

// finite keys only, t and v clamped to 0..1, sorted by t
export function cleanKeys(keys: Key[]): Key[] {
  return keys
    .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.v))
    .map((k) => ({ t: clamp(k.t, 0, 1), v: clamp(k.v, 0, 1) }))
    .sort((a, b) => a.t - b.t);
}

// picture nodes reachable from roots, each after its inputs
function visitPictures(p: Project, roots: NodeId[]): NodeId[] {
  const seen = new Set<NodeId>();
  const order: NodeId[] = [];
  const visit = (id: NodeId | null) => {
    if (id === null || seen.has(id) || !isPicture(p.nodes[id])) return;
    seen.add(id);
    p.nodes[id].inputs.forEach(visit);
    order.push(id);
  };
  roots.forEach(visit);
  return order;
}

export function pictureOrder(p: Project): NodeId[] {
  return visitPictures(p, ['out']);
}

export function allPictures(p: Project): NodeId[] {
  return visitPictures(p, ['out', ...Object.keys(p.nodes)]);
}
