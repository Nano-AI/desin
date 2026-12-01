import { REGISTRY } from './registry';
import type { GraphNode, NodeId, Project, Timing } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const good = (x: number) => Number.isFinite(x) && x > 0;

export function beatPosition(t: number, timing: Timing): number {
  return good(timing.bpm) ? ((t + timing.songOffset - timing.firstBeat) * timing.bpm) / 60 : 0;
}

// latest hit h <= s in a sorted list (linear scan from the end)
function lastHit(list: number[], s: number): number | null {
  for (let i = list.length - 1; i >= 0; i--) if (list[i] <= s) return list[i];
  return null;
}

export function signalValue(node: GraphNode, t: number, timing: Timing): number {
  if (node.range && (t < node.range[0] || t > node.range[1])) return 0;
  const s = t + timing.songOffset;
  const amount = node.params.amount.start;
  let env = 0;
  if (node.type === 'wobble') {
    env = 0.5 - 0.5 * Math.cos((2 * Math.PI * beatPosition(t, timing)) / node.params.beats.start);
  } else if (node.type === 'beat') {
    const bp = beatPosition(t, timing);
    if (bp >= 0 && good(timing.bpm)) env = Math.exp(-(((bp % 1) * 60) / timing.bpm) / node.params.decay.start);
  } else if (node.type === 'kick' || node.type === 'snare' || node.type === 'hat') {
    const h = lastHit(timing.hits[node.type], s);
    if (h !== null) env = Math.exp(-(s - h) / node.params.decay.start);
  }
  return amount * env;
}

export function evalParam(p: Project, node: NodeId, name: string, t: number, timing: Timing): number {
  const n = p.nodes[node];
  const prm = n.params[name];
  const def = REGISTRY[n.type].params.find((d) => d.name === name)!;
  const base = prm.end === null || !(p.duration > 0) ? prm.start : prm.start + (prm.end - prm.start) * clamp(t / p.duration, 0, 1);
  const push = prm.signals.reduce((sum, id) => sum + signalValue(p.nodes[id], t, timing) * (def.max - def.min), 0);
  return clamp(base + push, def.min, def.max);
}

export function evalNode(p: Project, node: NodeId, t: number, timing: Timing): Record<string, number> {
  return Object.fromEntries(Object.keys(p.nodes[node].params).map((k) => [k, evalParam(p, node, k, t, timing)]));
}
