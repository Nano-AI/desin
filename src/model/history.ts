import type { NodeId, Project, Timing } from './types';

// the spacing, in seconds, of the samples count, total and normalize are worked out from
export const STEP = 1 / 30;

export interface Running { count: Float64Array; total: Float64Array; lo: number; hi: number }

// per project, then per node: the timing last worked out for, and its result. An edit makes a new project, so the old
// one's results are dropped with it.
const memo = new WeakMap<Project, Map<NodeId, { timing: Timing; run: Running }>>();
// the interface makes a new timing object on every call, so it is compared by what it holds
const same = (a: Timing, b: Timing) =>
  a.bpm === b.bpm && a.firstBeat === b.firstBeat && a.songOffset === b.songOffset && a.hits === b.hits;

// A node's input sampled every STEP from time 0 to the clip's end, worked out from the start, never from a frame before:
// count[k] is how many times it rose from below 0.5 to 0.5 or more in samples 0..k (sample 0 counts when already 0.5 or
// more), total[k] its trapezoid sum up to k * STEP, and lo and hi its lowest and highest samples.
// ponytail: the whole clip is sampled on the first read after each edit (18,001 samples of the upstream graph for a
// ten-minute clip); sample lazily up to the time asked for if dragging a slider upstream ever stutters.
export function running(p: Project, id: NodeId, timing: Timing, input: (t: number) => number): Running {
  let nodes = memo.get(p);
  if (!nodes) memo.set(p, (nodes = new Map()));
  const known = nodes.get(id);
  if (known && same(known.timing, timing)) return known.run;
  const n = Math.ceil(p.duration / STEP) + 1;
  const run: Running = { count: new Float64Array(n), total: new Float64Array(n), lo: 0, hi: 0 };
  // remembered before it is filled, so a loop back to this node (which the graph never holds) reads it, not itself
  nodes.set(id, { timing, run });
  let lo = Infinity, hi = -Infinity, before = 0;
  for (let k = 0; k < n; k++) {
    const v = input(k * STEP);
    run.count[k] = (k ? run.count[k - 1] : 0) + (v >= 0.5 && (k === 0 || before < 0.5) ? 1 : 0);
    if (k) run.total[k] = run.total[k - 1] + ((before + v) / 2) * STEP;
    lo = Math.min(lo, v); hi = Math.max(hi, v);
    before = v;
  }
  run.lo = lo; run.hi = hi;
  return run;
}
