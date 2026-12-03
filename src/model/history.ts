import type { NodeId, Project, Timing } from './types';

// the spacing, in seconds, of the samples count, total and normalize are worked out from
export const STEP = 1 / 30;
// the work whole-clip sampling may do in a project, shared evenly by its count, total and normalize nodes
export const WORK = 1e8;
const KEEP = 8;   // the most recently read projects whose results are kept

export interface Running { count: Float64Array; total: Float64Array; lo: number; hi: number }

// The work done working numbers out: params.ts adds to it for each node it works out. Only its rises are read.
let meter = 0;
export const spend = (work: number): void => { meter += work; };

// per project, then per node: the timing last worked out for, and its result; the KEEP most recently read projects, oldest
// first (undo and redo hold projects, which would otherwise keep every result ever worked out)
type Kept = Map<NodeId, { timing: Timing; run: Running }>;
const memo = new Map<Project, Kept>();
// the interface makes a new timing object on every call, so it is compared by what it holds
const same = (a: Timing, b: Timing) =>
  a.bpm === b.bpm && a.firstBeat === b.firstBeat && a.songOffset === b.songOffset && a.hits === b.hits;
const ACCUMULATORS = new Set(['count', 'total', 'normalize']);
// sample k's time: every STEP from 0, the last one at the clip's end
const timeOf = (p: Project, k: number) => Math.min(k * STEP, p.duration);

// A node's input sampled at each sample time from 0 to the clip's end, worked out from the start, never from a frame
// before: count[k] is how many times it rose from below 0.5 to 0.5 or more in samples 0..k (sample 0 counts when already
// 0.5 or more), total[k] its trapezoid sum up to sample k, and lo and hi its lowest and highest samples.
// The sampling stops once the work its inputs did passes its share of WORK; the later samples hold the last one worked
// out. That work is what the meter rose by across each input call; a sampling nested inside leaves the meter as it found
// it, so it never counts against this one, whether it was already done or not.
// ponytail: the whole clip is sampled on the first read after each edit (18,001 samples of the upstream graph for a
// ten-minute clip); sample lazily up to the time asked for if dragging a slider upstream ever stutters.
// ponytail: a very heavy honest project counts short near the end of a long clip, with no message.
export function running(p: Project, id: NodeId, timing: Timing, input: (t: number) => number): Running {
  const nodes: Kept = memo.get(p) ?? new Map();
  memo.delete(p);
  memo.set(p, nodes);
  if (memo.size > KEEP) memo.delete(memo.keys().next().value!);
  const known = nodes.get(id);
  if (known && same(known.timing, timing)) return known.run;
  const n = Math.ceil(p.duration / STEP) + 1;
  const run: Running = { count: new Float64Array(n), total: new Float64Array(n), lo: 0, hi: 0 };
  // remembered before it is filled, so a loop back to this node (which the graph never holds) reads it, not itself
  nodes.set(id, { timing, run });
  const share = WORK / Object.values(p.nodes).filter((x) => ACCUMULATORS.has(x.type)).length;
  const start = meter;
  let used = 0, lo = Infinity, hi = -Infinity, before = 0;
  for (let k = 0; k < n; k++) {
    if (used > share) {
      run.count.fill(run.count[k - 1], k);
      run.total.fill(run.total[k - 1], k);
      break;
    }
    const at = meter;
    const v = input(timeOf(p, k));
    used += meter - at;
    run.count[k] = (k ? run.count[k - 1] : 0) + (v >= 0.5 && (k === 0 || before < 0.5) ? 1 : 0);
    if (k) run.total[k] = run.total[k - 1] + ((before + v) / 2) * (timeOf(p, k) - timeOf(p, k - 1));
    lo = Math.min(lo, v); hi = Math.max(hi, v);
    before = v;
  }
  meter = start;
  run.lo = lo; run.hi = hi;
  return run;
}

// Count and total at time t: the count of the sample at or before t, and the total on a straight line between the
// samples round t. Before 0, sample 0; past the end, the last. A time a sample lands on reads that sample, however the
// division rounds.
export function readAt(p: Project, r: Running, t: number): { count: number; total: number } {
  const last = r.count.length - 1;
  const i = Math.min(last, Math.max(0, Math.floor(t / STEP + 1e-9))), j = Math.min(i + 1, last);
  const width = timeOf(p, j) - timeOf(p, i);
  const f = width > 0 ? Math.min(1, Math.max(0, (t - timeOf(p, i)) / width)) : 0;
  return { count: r.count[i], total: r.total[i] + (r.total[j] - r.total[i]) * f };
}
