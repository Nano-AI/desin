import { MAX_CODE, MAX_VARS, renameIn, tokens, validVar } from './expr';
import { CARD_W, cardHeight } from './layout';   // which imports this module too: each uses the other's only inside functions
import { paramDefs, REGISTRY, type ParamDef } from './registry';
import { holesIn, renameInHoles, TEMPLATE } from './text';
import type { Edge, Frame, GraphNode, Key, NodeId, NodeType, Param, Port, Project } from './types';

// the most nodes a project holds; evaluation and the file's loop check recurse once per node, so this bounds their depth
export const MAX_NODES = 500;
export const MAX_KEYS = 256;
// how far from the middle a card may stand
export const MAX_XY = 1e6;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const full = (p: Project) => Object.keys(p.nodes).length >= MAX_NODES;
const isPicture = (n: GraphNode | undefined): n is GraphNode => !!n && REGISTRY[n.type].family === 'picture';
const put = <T>(xs: T[], i: number, v: T): T[] => xs.map((x, k) => (k === i ? v : x));

function makeNode(id: NodeId, type: NodeType, inputs: (NodeId | null)[], x: number, y: number): GraphNode {
  const params: GraphNode['params'] = {};
  for (const d of REGISTRY[type].params) params[d.name] = { start: d.default, end: null, from: null };
  return {
    id, type, inputs, params, x, y,
    ...(type === 'code' ? { code: 'sin(t)', vars: [] } : {}),
    ...(type === 'text' ? { text: TEMPLATE, vars: [] } : {}),
    ...(type === 'keys' ? { keys: [{ t: 0, v: 0 }, { t: 1, v: 1 }] } : {}),
  };
}

// the ids the app gives, and the only ones a file may hold: the two fixed nodes, and n with up to nine digits
export const validId = (id: string): boolean => /^(source|out|n[1-9][0-9]{0,8})$/.test(id);

function nextId(p: Project): NodeId {
  const ks = Object.keys(p.nodes).map((id) => Number(id.slice(1))).filter(Number.isFinite);
  return `n${Math.max(0, ...ks) + 1}`;
}

const withNode = (p: Project, n: GraphNode): Project => ({ ...p, nodes: { ...p.nodes, [n.id]: n } });

// every node n reads: its picture inputs, then whatever is wired into its params (numbers, and pictures used as maps)
export const wiredInto = (n: GraphNode): (NodeId | null)[] => [...n.inputs, ...Object.values(n.params).map((v) => v.from)];

// does following wires upstream from `start` reach `goal`?
function reaches(p: Project, start: NodeId, goal: NodeId): boolean {
  const seen = new Set<NodeId>();
  const stack = [start];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === goal) return true;
    if (seen.has(id) || !p.nodes[id]) continue;
    seen.add(id);
    for (const x of wiredInto(p.nodes[id])) if (x !== null) stack.push(x);
  }
  return false;
}

export function createProject(): Project {
  return {
    version: 2,
    nodes: { source: makeNode('source', 'source', [], 0, 0), out: makeNode('out', 'out', ['source'], 240, 0) },
    duration: 10, bpm: 120, firstBeat: 0, songOffset: 0,
    media: { source: null, song: null },
  };
}

// a full project, or one whose next id a file could not hold, is refused as { project: p, id: '' }
export function addNode(p: Project, type: NodeType, x: number, y: number): { project: Project; id: NodeId } {
  const id = nextId(p);
  if (full(p) || !validId(id)) return { project: p, id: '' };
  return { id, project: withNode(p, makeNode(id, type, Array(REGISTRY[type].inputs).fill(null), x, y)) };
}

export function connectPicture(p: Project, from: NodeId, edge: Edge): Project {
  const source = p.nodes[from];
  const target = p.nodes[edge.to];
  const cur = target?.inputs[edge.index];
  if (!isPicture(source) || source.type === 'out' || cur === undefined || cur === from) return p;
  if (reaches(p, from, edge.to)) return p;   // edge.to already feeds from: a loop
  return withNode(p, { ...target, inputs: put(target.inputs, edge.index, from) });
}

// a wired slider's second mark: the max, or the min for a slider already at its max, so the wire always moves it
export const secondMark = (d: ParamDef, start: number) => (start === d.max ? d.min : d.max);

// A number may drive any slider; a picture (not out) may drive any slider or map of a picture node.
export function connectParam(p: Project, from: NodeId, port: Port): Project {
  const source = p.nodes[from];
  const target = p.nodes[port.node];
  if (!source || !target || !Object.hasOwn(target.params, port.param)) return p;
  const d = paramDefs(target).find((x) => x.name === port.param)!;
  // a variable takes a number only, as it is, on a text node as on a code node
  const own = !!target.vars?.includes(port.param);
  const ok = isPicture(source) ? source.type !== 'out' && isPicture(target) && !own : !d.map;
  if (!ok || reaches(p, from, port.node)) return p;
  const cur = target.params[port.param];
  // an effect slider gets its second mark, so the wire has somewhere to push it
  const end = isPicture(target) && !d.map && !own && cur.end === null ? secondMark(d, cur.start) : cur.end;
  if (cur.from === from && cur.end === end) return p;
  // the wire takes the place of a formula the slider held
  return withNode(p, { ...target, params: { ...target.params, [port.param]: { start: cur.start, end, from } } });
}

// A slider may hold a formula of its own: any but a map or a variable (a code or text node's formula reads its
// variables by name already).
export const takesFormula = (n: GraphNode, d: ParamDef): boolean => !d.map && !n.vars?.includes(d.name);

// A slider's own formula, which moves it as a code node with no variables wired into it would (params.ts): a string
// sets it in place of the wire, giving a picture node's slider its second mark as a wire does; null or '' takes it
// away, keeping the marks.
export function setParamCode(p: Project, node: NodeId, name: string, code: string | null): Project {
  const n = p.nodes[node];
  const d = n && paramDefs(n).find((x) => x.name === name);
  if (!d || !takesFormula(n, d)) return p;
  const cur = n.params[name], next = code?.slice(0, MAX_CODE) || null;
  if (next === null) {
    return cur.code === undefined ? p : withNode(p, { ...n, params: { ...n.params, [name]: { start: cur.start, end: cur.end, from: cur.from } } });
  }
  if (cur.code === next) return p;
  const end = isPicture(n) && cur.end === null ? secondMark(d, cur.start) : cur.end;
  return withNode(p, { ...n, params: { ...n.params, [name]: { start: cur.start, end, from: null, code: next } } });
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

// A picture with one input is bypassed; otherwise its consumers get null. Param wires from it become null.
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
  const fed = t.inputs[edge.index];
  nodes[edge.to] = { ...t, inputs: put(t.inputs, edge.index, id) };
  nodes[id] = { ...node, inputs: [fed] };
  const next = { ...p, nodes };
  // only param wires can still lead back to id: a picture it drives as a map must not become its input
  return fed !== null && reaches(next, fed, id) ? p : next;
}

export function setParam(p: Project, node: NodeId, name: string, patch: Partial<Pick<Param, 'start' | 'end'>>): Project {
  const n = p.nodes[node];
  if (!n || !Object.hasOwn(n.params, name)) return p;
  const d = paramDefs(n).find((x) => x.name === name)!;
  if (d.map) return p;   // a map has no slider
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
  if (!n || !Number.isFinite(x) || !Number.isFinite(y)) return p;
  const at = { x: clamp(x, -MAX_XY, MAX_XY), y: clamp(y, -MAX_XY, MAX_XY) };
  return n.x === at.x && n.y === at.y ? p : withNode(p, { ...n, ...at });
}

export function setCode(p: Project, node: NodeId, code: string): Project {
  const n = p.nodes[node];
  const next = code.slice(0, MAX_CODE);
  if (n?.type !== 'code' || n.code === next) return p;
  return withNode(p, { ...n, code: next });
}

export function setText(p: Project, node: NodeId, text: string): Project {
  const n = p.nodes[node];
  const next = text.slice(0, MAX_CODE);
  if (n?.type !== 'text' || n.text === next) return p;
  return withNode(p, { ...n, text: next });
}

// A code or text node's variables. Each is a param of the node, so it holds a value and may be wired like any other.
// A name is free on node n when it is valid and neither one of its variables nor one of its type's sliders.
const freeOn = (n: GraphNode, name: string) =>
  validVar(name) && !n.vars?.includes(name) && !REGISTRY[n.type].params.some((d) => d.name === name);

// with no name, the first letter from a to z not taken
export function addVar(p: Project, node: NodeId, name?: string): Project {
  const n = p.nodes[node];
  const vars = n?.vars ?? [];
  const v = name ?? [...'abcdefghijklmnopqrstuvwxyz'].find((l) => !vars.includes(l)) ?? '';
  if (!n?.vars || vars.length >= MAX_VARS || !freeOn(n, v)) return p;
  return withNode(p, { ...n, vars: [...vars, v], params: { ...n.params, [v]: { start: 0, end: null, from: null } } });
}

// Keeps its place, value and wire, and the formula reads it by its new name (a text node's, in its holes). Refused: a
// name the formula already reads (a built-in, or a name the script sets; any name in it, while it is being typed),
// which would become this variable too; and a formula made longer than MAX_CODE, which no file could hold.
export function renameVar(p: Project, node: NodeId, from: string, to: string): Project {
  const n = p.nodes[node];
  const vars = n?.vars ?? [];
  if (!n?.vars || !vars.includes(from) || !freeOn(n, to)) return p;
  const text = n.type === 'text', old = (text ? n.text : n.code) ?? '';
  if (tokens(text ? holesIn(old) : old).some((t) => t.kind === 'name' && t.text === to)) return p;
  const next = text ? renameInHoles(old, from, to) : renameIn(old, from, to);
  if (next.length > MAX_CODE) return p;
  const params = Object.fromEntries(Object.entries(n.params).map(([k, v]) => [k === from ? to : k, v]));
  return withNode(p, { ...n, vars: vars.map((v) => (v === from ? to : v)), params, ...(text ? { text: next } : { code: next }) });
}

// the formula is left as written: where it still reads the name, it says so
export function removeVar(p: Project, node: NodeId, name: string): Project {
  const n = p.nodes[node];
  if (!n?.vars?.includes(name)) return p;
  const params = { ...n.params };
  delete params[name];
  return withNode(p, { ...n, vars: n.vars.filter((v) => v !== name), params });
}

// A new variable on `node`, wired from the number `from` and named after it: its label in lowercase letters, digits
// and _, cut to 12, numbered from 2 while that is taken (or is no valid name: random is a function). The project, and
// '', when refused.
export function plugVar(p: Project, from: NodeId, node: NodeId): { project: Project; name: string } {
  const source = p.nodes[from], n = p.nodes[node];
  const base = source ? REGISTRY[source.type].label.toLowerCase().replace(/[^a-z0-9_]/g, '') : '';
  for (let k = 1; k <= MAX_VARS + 1; k++) {
    const suffix = k > 1 ? String(k) : '', name = base.slice(0, 12 - suffix.length) + suffix;
    if (n && !freeOn(n, name)) continue;
    // addVar refuses a node that holds no variables, connectParam a picture or a loop
    const q = addVar(p, node, name);
    const r = q === p ? p : connectParam(q, from, { node, param: name });
    return r === q ? { project: p, name: '' } : { project: r, name };
  }
  return { project: p, name: '' };
}

export function setKeys(p: Project, node: NodeId, keys: Key[]): Project {
  const n = p.nodes[node];
  if (n?.type !== 'keys' || keys.length > MAX_KEYS) return p;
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

// picture nodes reachable from roots, each after its inputs and the maps wired into its params
function visitPictures(p: Project, roots: NodeId[]): NodeId[] {
  const seen = new Set<NodeId>();
  const order: NodeId[] = [];
  const visit = (id: NodeId | null) => {
    if (id === null || seen.has(id) || !isPicture(p.nodes[id])) return;
    seen.add(id);
    wiredInto(p.nodes[id]).forEach(visit);
    order.push(id);
  };
  roots.forEach(visit);
  return order;
}

export function pictureOrder(p: Project): NodeId[] {
  return visitPictures(p, ['out']);
}

// the result shows the video: it reaches out by picture wire or map wire
export const needsVideo = (p: Project): boolean => pictureOrder(p).includes('source');

export function allPictures(p: Project): NodeId[] {
  return visitPictures(p, ['out', ...Object.keys(p.nodes)]);
}

// Frames: named boxes round regions of the graph, drawn behind it. A frame keeps no list of nodes: it holds those whose
// card's centre stands inside it (framed), so a node dragged in or out needs nothing else. Ids f1, f2, ... as nodes'.
export const MAX_FRAMES = 100, MAX_FRAME_NAME = 40, FRAME_MIN = 96, FRAME_MAX = 8000;
export const validFrameId = (id: string): boolean => /^f[1-9][0-9]{0,8}$/.test(id);

// a frame with its name cut to MAX_FRAME_NAME and its place and size kept in bounds; null when a number is not one
const bounded = (f: Frame): Frame | null => ([f.x, f.y, f.w, f.h].every(Number.isFinite) ? {
  id: f.id, name: f.name.slice(0, MAX_FRAME_NAME), x: clamp(f.x, -MAX_XY, MAX_XY), y: clamp(f.y, -MAX_XY, MAX_XY),
  w: clamp(f.w, FRAME_MIN, FRAME_MAX), h: clamp(f.h, FRAME_MIN, FRAME_MAX),
} : null);
const withFrame = (p: Project, f: Frame): Project => ({ ...p, frames: { ...p.frames, [f.id]: f } });

// refused, as addNode is, with { project: p, id: '' }: a full project, an id no file could hold, a number that is not one
export function addFrame(p: Project, x: number, y: number, w: number, h: number, name = ''): { project: Project; id: string } {
  const ids = Object.keys(p.frames ?? {});
  const id = `f${Math.max(0, ...ids.map((k) => Number(k.slice(1)))) + 1}`;
  const f = bounded({ id, name, x, y, w, h });
  return f && ids.length < MAX_FRAMES && validFrameId(id) ? { project: withFrame(p, f), id } : { project: p, id: '' };
}

// a number that is not one leaves that value as it was
export function setFrame(p: Project, id: string, patch: Partial<Omit<Frame, 'id'>>): Project {
  const f = p.frames?.[id];
  if (!f) return p;
  const keep = (v: number | undefined, old: number) => (v !== undefined && Number.isFinite(v) ? v : old);
  const next = bounded({
    id, name: patch.name ?? f.name, x: keep(patch.x, f.x), y: keep(patch.y, f.y), w: keep(patch.w, f.w), h: keep(patch.h, f.h),
  })!;
  return next.name === f.name && next.x === f.x && next.y === f.y && next.w === f.w && next.h === f.h ? p : withFrame(p, next);
}

// its nodes stay where they are
export function removeFrame(p: Project, id: string): Project {
  if (!p.frames?.[id]) return p;
  const frames = { ...p.frames }, q: Project = { ...p, frames };
  delete frames[id];
  if (!Object.keys(frames).length) delete q.frames;
  return q;
}

// the nodes whose card's centre is inside the frame, its edges included
export function framed(p: Project, id: string): NodeId[] {
  const f = p.frames?.[id];
  if (!f) return [];
  const inside = (n: GraphNode) => {
    const x = n.x + CARD_W / 2, y = n.y + cardHeight(n) / 2;
    return x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h;
  };
  return Object.values(p.nodes).filter(inside).map((n) => n.id);
}

// the frame to x, y and the nodes it holds by as much; refused, as setPosition is, when either is not a number
export function moveFrame(p: Project, id: string, x: number, y: number): Project {
  const f = p.frames?.[id];
  const q = f && Number.isFinite(x) && Number.isFinite(y) ? setFrame(p, id, { x, y }) : p;
  if (q === p) return p;
  const dx = q.frames![id].x - f!.x, dy = q.frames![id].y - f!.y;
  return framed(p, id).reduce((r, n) => setPosition(r, n, p.nodes[n].x + dx, p.nodes[n].y + dy), q);
}
