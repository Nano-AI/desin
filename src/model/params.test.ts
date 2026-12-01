import { expect, test } from 'vitest';
import { addSignal, createProject, insertOnEdge, setParam, setRange } from './graph';
import { beatPosition, evalParam, signalValue } from './params';
import type { Timing } from './types';

const T: Timing = { bpm: 120, firstBeat: 0, songOffset: 0, hits: { kick: [1], snare: [], hat: [] } };
const g = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'glitch');

test('a start/end slider moves in a straight line and holds at the end', () => {
  const p = setParam(g.project, g.id, 'amount', { start: 0, end: 1 });
  expect(evalParam(p, g.id, 'amount', 5, T)).toBeCloseTo(0.5);
  expect(evalParam(p, g.id, 'amount', 20, T)).toBe(1);
});
test('a kick pushes the slider and fades', () => {
  let p = setParam(g.project, g.id, 'amount', { start: 0.2 });
  p = addSignal(p, 'kick', g.id, 'amount').project;
  expect(evalParam(p, g.id, 'amount', 0.9, T)).toBeCloseTo(0.2);
  expect(evalParam(p, g.id, 'amount', 1, T)).toBeCloseTo(0.7);
  expect(evalParam(p, g.id, 'amount', 1.25, T)).toBeCloseTo(0.2 + 0.5 * Math.exp(-1));
});
test('a signal is silent outside its range, and the result stays in the slider range', () => {
  const p = setParam(g.project, g.id, 'amount', { start: 0.9 });
  const s = addSignal(p, 'kick', g.id, 'amount');
  expect(evalParam(s.project, g.id, 'amount', 1, T)).toBe(1);
  expect(evalParam(setRange(s.project, s.id, [2, 3]), g.id, 'amount', 1, T)).toBeCloseTo(0.9);
});
test('wobble is 0 on the beat and 1 half a cycle later', () => {
  const s = addSignal(g.project, 'wobble', g.id, 'amount');
  expect(signalValue(s.project.nodes[s.id], 0, T)).toBeCloseTo(0);
  expect(signalValue(s.project.nodes[s.id], 1, T)).toBeCloseTo(0.5);
});
test('beat envelope is 0 before the first beat and decays after', () => {
  const s = addSignal(g.project, 'beat', g.id, 'amount');
  const n = s.project.nodes[s.id];
  const late = { ...T, firstBeat: 1 };
  expect(signalValue(n, 0, late)).toBe(0);
  expect(signalValue(n, 1, late)).toBeCloseTo(0.5);
  expect(signalValue(n, 1.25, late)).toBeCloseTo(0.5 * Math.exp(-1));
});
test('RF2/RF3: bad tempo or zero length never produce NaN', () => {
  const bad = { ...T, bpm: NaN };
  expect(beatPosition(3, bad)).toBe(0);
  expect(beatPosition(3, { ...T, bpm: 0 })).toBe(0);
  const p = { ...setParam(g.project, g.id, 'amount', { start: 0.3, end: 1 }), duration: 0 };
  expect(evalParam(p, g.id, 'amount', 5, bad)).toBeCloseTo(0.3);
  const s = addSignal(g.project, 'beat', g.id, 'amount');
  expect(signalValue(s.project.nodes[s.id], 3, bad)).toBe(0);
});
