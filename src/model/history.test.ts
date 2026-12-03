import { expect, test } from 'vitest';
import { addNode, addVar, connectParam, createProject, setCode } from './graph';
import { running, STEP } from './history';
import { numberValue } from './params';
import type { NodeId, Project, Timing } from './types';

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
  running(second, 'c', { ...T, hits: { ...T.hits } }, input);   // new hits
  expect(calls).toBe(62);
  running({ ...second }, 'c', { ...T, hits: { ...T.hits } }, input);   // an edited project
  expect(calls).toBe(93);
  running(second, 'd', T, input);   // another node
  expect(calls).toBe(124);
});

test('a 600 s clip with a ten-node chain upstream is worked out in under 500 ms', () => {
  // ten code nodes, each `a + 1` with its a wired from the one before, into a total
  let p: Project = { ...createProject(), duration: 600 };
  let last: NodeId | null = null;
  for (let i = 0; i < 10; i++) {
    const c = addNode(p, 'code', 0, 0);
    p = setCode(addVar(c.project, c.id, 'a'), c.id, 'a + 1');
    if (last) p = connectParam(p, last, { node: c.id, param: 'a' });
    last = c.id;
  }
  const tot = addNode(p, 'total', 0, 0);
  const q = connectParam(tot.project, last!, { node: tot.id, param: 'a' });
  const start = performance.now();
  expect(numberValue(q, tot.id, 300, T)).toBeCloseTo(3000, 6);
  expect(performance.now() - start).toBeLessThan(500);
});
