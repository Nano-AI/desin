import { compile, MAX_STEPS, randomAt } from './expr';
import { readAt, running, spend } from './history';
import { paramDefs, REGISTRY } from './registry';
import type { GraphNode, Key, NodeId, Project, Timing } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const good = (x: number) => Number.isFinite(x) && x > 0;
const finite = (x: number) => (Number.isFinite(x) ? x : 0);
const progress = (p: Project, t: number) => (p.duration > 0 ? clamp(t / p.duration, 0, 1) : 0);

export function beatPosition(t: number, timing: Timing): number {
  return good(timing.bpm) ? ((t + timing.songOffset - timing.firstBeat) * timing.bpm) / 60 : 0;
}

// how many of the first n values of a sorted list (read through at) are <= x, by binary search
function rank(n: number, at: (i: number) => number, x: number): number {
  let lo = 0, hi = n;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (at(m) <= x) lo = m + 1; else hi = m;
  }
  return lo;
}

// exp(-(s - h) / decay) for the latest hit h <= s, else 0
function envelope(hits: number[], s: number, decay: number): number {
  const i = rank(hits.length, (k) => hits[k], s);
  return i ? Math.exp(-(s - hits[i - 1]) / decay) : 0;
}

export function keysAt(keys: Key[], x: number): number {
  if (!keys.length) return 0;
  const i = rank(keys.length, (k) => keys[k].t, x);
  if (i === 0) return keys[0].v;
  if (i === keys.length) return keys[i - 1].v;
  const a = keys[i - 1], b = keys[i];   // a.t <= x < b.t
  return a.v + ((b.v - a.v) * (x - a.t)) / (b.t - a.t);
}

// A code node's loops get an even share of MAX_STEPS each run: the project's loops share one budget a moment, so many
// code nodes with long loops cannot stall a frame. The share comes from how many code nodes have a loop, never from
// which nodes are read together, so a node's value is the same however it is read (preview, card traces, export).
// ponytail: in a project with several loop nodes a long loop stops early, without a message; a share by need if it bites
const loopNodeCount = new WeakMap<Project, number>();
function loopShare(p: Project): number {
  let n = loopNodeCount.get(p);
  if (n === undefined) {
    n = Object.values(p.nodes).filter((x) => {
      const c = x.type === 'code' ? compile(x.code ?? '', x.vars) : null;
      return c?.ok && c.loops;
    }).length;
    loopNodeCount.set(p, n);
  }
  return Math.floor(MAX_STEPS / Math.max(1, n));
}

// `seen` holds every number node evaluated in this call: 0 while it is still being worked out (so a loop reads 0),
// then its value (so a number read twice is worked out once).
type Seen = Map<NodeId, number>;

// A slider's own formula at time t: what a code node with no variables holding it gives (compute), or null where it does
// not compile or has a loop (loops need a code node, so the loop budget counts code nodes only).
function formulaAt(p: Project, code: string, t: number, timing: Timing): number | null {
  const c = compile(code);
  if (!c.ok || c.loops) return null;
  spend(32 + code.length);   // as value() spends for that code node
  return finite(c.run(builtins(p, t, timing)));
}

function param(p: Project, n: GraphNode, name: string, t: number, timing: Timing, seen: Seen): number {
  const prm = n.params[name];
  const d = paramDefs(n).find((x) => x.name === name)!;
  // what moves it: its own formula, or the number wired in; null for neither, and for a formula that does not work,
  // which leaves it at its first mark
  const by = prm.code !== undefined ? formulaAt(p, prm.code, t, timing) : prm.from === null ? null : value(p, prm.from, t, timing, seen);
  let out: number;
  // a number node's params, and a variable on any node, take a wired number as it is
  if (REGISTRY[n.type].family === 'number' || n.vars?.includes(name)) out = by ?? prm.start;
  // with nothing moving it, two marks mean the start and end of the clip
  else if (by === null) out = prm.end === null || prm.code !== undefined ? prm.start : prm.start + (prm.end - prm.start) * progress(p, t);
  else out = prm.start + ((prm.end ?? d.max) - prm.start) * by;
  return clamp(finite(out), d.min, d.max);
}

function value(p: Project, id: NodeId, t: number, timing: Timing, seen: Seen): number {
  const known = seen.get(id);
  if (known !== undefined) return known;
  const n = p.nodes[id];
  if (!n || REGISTRY[n.type].family !== 'number') return 0;
  seen.set(id, 0);
  spend(32 + (n.code?.length ?? 0));   // whole-clip sampling's measure of work (see running): a code node by its length too
  const v = finite(compute(p, n, t, timing, seen));
  seen.set(id, v);
  return v;
}

// The values a formula reads by name at time t, besides a node's variables; with no prototype, so a name reaches
// nothing inherited.
export function builtins(p: Project, t: number, timing: Timing): Record<string, number> {
  const s = t + timing.songOffset, B = beatPosition(t, timing);
  return Object.assign(Object.create(null), {
    t, beat: B, bar: B / 4, progress: progress(p, t), length: p.duration, bpm: timing.bpm,
    kick: envelope(timing.hits.kick, s, 0.25), snare: envelope(timing.hits.snare, s, 0.25), hat: envelope(timing.hits.hat, s, 0.25),
  });
}

function compute(p: Project, n: GraphNode, t: number, timing: Timing, seen: Seen): number {
  const arg = (name: string) => param(p, n, name, t, timing, seen);
  const s = t + timing.songOffset;
  const B = beatPosition(t, timing);
  switch (n.type) {
    case 'beat': return B >= 0 && good(timing.bpm) ? Math.exp(-(((B % 1) * 60) / timing.bpm) / arg('decay')) : 0;
    case 'kick': case 'snare': case 'hat': return envelope(timing.hits[n.type], s, arg('decay'));
    case 'wobble': return 0.5 - 0.5 * Math.cos((2 * Math.PI * B) / arg('beats'));
    case 'time': return t;
    case 'progress': return progress(p, t);
    case 'beatcount': return Math.max(0, Math.floor(B));
    case 'random': return randomAt(Math.floor(B / arg('every')), arg('seed'));
    case 'keys': return keysAt(n.keys ?? [], progress(p, t));
    case 'add': return arg('a') + arg('b');
    case 'multiply': return arg('a') * arg('b');
    case 'invert': return 1 - arg('a');
    case 'greater': return arg('a') > arg('b') ? 1 : 0;
    case 'pick': return arg('when') >= 0.5 ? arg('a') : arg('b');
    // a wired n may be fractional; every nth beat counts whole beats
    case 'every': return B >= 0 && Math.floor(B) % Math.round(arg('n')) === 0 ? 1 : 0;
    case 'between': return arg('from') <= t && t < arg('to') ? 1 : 0;
    case 'value': return arg('value');
    case 'count': case 'total': case 'normalize': {
      // the input at each sample time, each with a fresh memo, as numberValue
      const r = running(p, n.id, timing, (u) => param(p, n, 'a', u, timing, new Map()));
      if (n.type === 'normalize') return r.hi > r.lo ? clamp((arg('a') - r.lo) / (r.hi - r.lo), 0, 1) : 0;
      const at = readAt(p, r, t);
      return n.type === 'count' ? at.count : arg('rate') * at.total;
    }
    case 'code': {
      const vars = n.vars ?? [];
      const c = compile(n.code ?? '', vars);
      if (!c.ok) return 0;
      // the built-ins, then the node's variables, which win
      const v = builtins(p, t, timing);
      for (const name of vars) v[name] = arg(name);
      if (!c.loops) return c.run(v);
      const share = loopShare(p), budget = { left: share };
      const out = c.run(v, budget);
      spend(64 * (share - budget.left));   // the loop steps this run used
      return out;
    }
    default: return 0;
  }
}

export function numberValue(p: Project, id: NodeId, t: number, timing: Timing): number {
  return value(p, id, t, timing, new Map());
}

// Several number nodes' values at one time, sharing one memo, so each node is worked out once however many of them read
// it. The same as numberValue for each id, as a project holds no loops.
export function valuesAt(p: Project, ids: NodeId[], t: number, timing: Timing): number[] {
  const seen: Seen = new Map();
  return ids.map((id) => value(p, id, t, timing, seen));
}

// a number node's value at n + 1 evenly spaced times from the start of the clip to its end, and the lowest and highest
export function samples(p: Project, id: NodeId, timing: Timing, n: number): { values: number[]; lo: number; hi: number } {
  const values = Array.from({ length: n + 1 }, (_, i) => numberValue(p, id, (p.duration * i) / n, timing));
  return { values, lo: Math.min(...values), hi: Math.max(...values) };
}

// What the engine needs per slider: a slider is value + span * (the map's brightness at each pixel).
// A map param's range is 0..0, so a wired map comes out as { value: 0, span: 0, map }.
export interface Drive { value: number; span: number; map: NodeId | null }

function drive(p: Project, n: GraphNode, name: string, t: number, timing: Timing, seen: Seen): Drive {
  const prm = n.params[name];
  const map = prm.from !== null && p.nodes[prm.from] && REGISTRY[p.nodes[prm.from].type].family === 'picture' ? prm.from : null;
  if (map === null) return { value: param(p, n, name, t, timing, seen), span: 0, map };
  const d = paramDefs(n).find((x) => x.name === name)!;
  return { value: prm.start, span: (prm.end ?? d.max) - prm.start, map };
}

export function drivesOf(p: Project, node: NodeId, t: number, timing: Timing): Record<string, Drive> {
  const n = p.nodes[node];
  const seen: Seen = new Map();
  return Object.fromEntries(paramDefs(n).map((d) => [d.name, drive(p, n, d.name, t, timing, seen)]));
}
