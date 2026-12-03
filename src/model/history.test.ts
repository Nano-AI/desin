import { expect, test } from 'vitest';
import { addNode, addVar, connectParam, createProject, setCode } from './graph';
import { running, spend, STEP, WORK } from './history';
import { numberValue } from './params';
import type { NodeId, NumberType, Project, Timing } from './types';

const T: Timing = { bpm: 120, firstBeat: 0, songOffset: 0, hits: { kick: [1], snare: [], hat: [] } };
const second = { ...createProject(), duration: 1 };   // samples 0 to 30

test('running counts rises to 0.5 or more, sums the input over time, and keeps the lowest and highest', () => {
  // high at the start, low from 0.21 s, high again from 0.51 s
  const r = running(second, 'a', T, (t) => (t < 0.21 || t >= 0.51 ? 1 : 0));
  expect(r.count).toHaveLength(31);
  expect([r.count[0], r.count[6], r.count[7], r.count[15], r.count[16], r.count[30]]).toEqual([1, 1, 1, 1, 2, 2]);
  expect([r.lo, r.hi]).toEqual([0, 1]);
  const c = running(second, 'b', T, () => 2);
  expect(c.total[0]).toBe(0);
  expect(c.total[15]).toBeCloseTo(1, 9);
  expect(c.total[30]).toBeCloseTo(2, 9);
  expect([c.count[30], c.lo, c.hi]).toEqual([1, 2, 2]);   // high from the first sample: one rise
  expect(STEP).toBe(1 / 30);
});

test('running is worked out once per project, node and timing', () => {
  let calls = 0;
  const input = (t: number) => { calls++; return t; };
  const first = running(second, 'c', T, input);
  expect(calls).toBe(31);
  expect(running(second, 'c', { ...T }, input)).toBe(first);   // a new timing object with the same fields
  expect(calls).toBe(31);
  const hits = { ...T, hits: { ...T.hits } };
  running(second, 'c', hits, input);   // new hits
  expect(calls).toBe(62);
  running({ ...second }, 'c', hits, input);   // an edited project, the same hits
  expect(calls).toBe(93);
  running(second, 'd', T, input);   // another node
  expect(calls).toBe(124);
});

test('whole-clip results are kept for the 8 most recently read projects', () => {
  let calls = 0;
  const input = () => { calls++; return 0; };
  // whether reading p sampled it
  const sampled = (p: Project) => { const before = calls; running(p, 'e', T, input); return calls > before; };
  const nine = Array.from({ length: 9 }, () => ({ ...second }));
  nine.forEach(sampled);
  expect(sampled(nine[0])).toBe(true);   // the ninth dropped the first
  const ps = Array.from({ length: 10 }, () => ({ ...second }));
  ps.slice(0, 8).forEach(sampled);
  expect(sampled(ps[0])).toBe(false);   // read between the others: kept, now the newest
  expect(sampled(ps[8])).toBe(true);    // a ninth drops the oldest, ps[1]
  expect(sampled(ps[0])).toBe(false);
  expect(sampled(ps[1])).toBe(true);
});

// n code nodes running `code`, each with a variable a wired from the one before, then a node of `type` reading the
// last; on a clip of `duration` seconds
function chain(n: number, code: string, duration: number, type: NumberType): { project: Project; id: NodeId } {
  let p: Project = { ...createProject(), duration };
  let last: NodeId | null = null;
  for (let i = 0; i < n; i++) {
    const c = addNode(p, 'code', 0, 0);
    p = setCode(addVar(c.project, c.id, 'a'), c.id, code);
    if (last) p = connectParam(p, last, { node: c.id, param: 'a' });
    last = c.id;
  }
  const r = addNode(p, type, 0, 0);
  return { project: connectParam(r.project, last!, { node: r.id, param: 'a' }), id: r.id };
}
// the worst loop body from expr.test.ts, ending on fract(t), which rises past 0.5 once a second
const HEAVY = `m = 100000\nfor i in 1..m { x = 1${' + sin(x)'.repeat(200)} }\nfract(t)`;

// the times below are backstops against unbounded work only; the values are the checks
test('a 600 s clip with ten honest code nodes upstream is worked out to the end', () => {
  const { project, id } = chain(10, 'a + 1', 600, 'total');
  const start = performance.now();
  expect(numberValue(project, id, 300, T)).toBeCloseTo(3000, 6);
  expect(performance.now() - start).toBeLessThan(25000);
  expect(numberValue(project, id, 600, T)).toBeCloseTo(6000, 6);
});

test('twenty worst-case code nodes upstream of a count on a 600 s clip use up the allowance: it holds', () => {
  const { project, id } = chain(20, HEAVY, 600, 'count');
  const start = performance.now();
  const mid = numberValue(project, id, 300, T);
  expect(performance.now() - start).toBeLessThan(150000);
  expect(mid).toBeGreaterThan(0);
  expect(numberValue(project, id, 600, T)).toBe(mid);
});

test('a total of a heavy total gives the same values whichever is read first', () => {
  const { project, id: inner } = chain(20, HEAVY, 10, 'total');
  const o = addNode(project, 'total', 0, 0);
  const p = connectParam(o.project, inner, { node: o.id, param: 'a' });
  expect(numberValue(p, inner, 8, T)).toBe(numberValue(p, inner, 10, T));   // the inner one was cut off
  const times = [2, 5, 9.5];
  const outerAfter = times.map((t) => numberValue(p, o.id, t, T));
  const fresh = structuredClone(p);
  expect(times.map((t) => numberValue(fresh, o.id, t, T))).toEqual(outerAfter);
  expect(outerAfter[2]).toBeGreaterThan(outerAfter[1]);   // the outer one ran on
});

test('each count, total or normalize in a project gets an even share of the work allowance', () => {
  const p = { ...createProject(), duration: 10 };   // 301 samples
  const one = addNode(p, 'count', 0, 0), two = addNode(one.project, 'normalize', 0, 0);
  for (const [project, calls] of [[one.project, 101], [two.project, 51]] as const) {
    let n = 0;
    // each sample spends a hundredth of the whole allowance
    const r = running(project, 'x', T, () => { n++; spend(WORK / 100); return n; });
    expect(n).toBe(calls);   // stops once past its share
    expect([r.count[300], r.total[300], r.hi]).toEqual([r.count[n - 1], r.total[n - 1], n]);   // the rest hold
  }
});
