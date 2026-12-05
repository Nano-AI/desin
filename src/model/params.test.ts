import { expect, test, vi } from 'vitest';
import { compile, MAX_CODE, MAX_STEPS } from './expr';
import { addNode, addVar, connectParam, createProject, plugVar, setCode, setParam, setParamCode } from './graph';
import { beatPosition, drivesOf, keysAt, numberValue, samples, valuesAt } from './params';
import { parseProject, serialise } from './file';
import { onWire } from './fixtures';
import { NUMBERS } from './registry';
import type { NodeId, NumberType, Project, Timing } from './types';

// compile is called once each time a code node is worked out: counting its calls counts code node evaluations
vi.mock('./expr', async (original) => {
  const m = await original<typeof import('./expr')>();
  return { ...m, compile: vi.fn(m.compile) };
});

const T: Timing = { bpm: 120, firstBeat: 0, songOffset: 0, hits: { kick: [1], snare: [], hat: [] } };
const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch');   // duration 10

// adds a number node of `type` and wires it into node.param
function wire(p: Project, type: NumberType, node: NodeId, param: string): { project: Project; id: NodeId } {
  const n = addNode(p, type, 0, 0);
  return { project: connectParam(n.project, n.id, { node, param }), id: n.id };
}
// a slider's value as the engine gets it
const valueOf = (p: Project, node: NodeId, name: string, t: number, timing: Timing) => drivesOf(p, node, t, timing)[name].value;

test('a start/end slider moves in a straight line and holds at the end', () => {
  const p = setParam(g.project, g.id, 'amount', { start: 0, end: 1 });
  expect(valueOf(p, g.id, 'amount', 5, T)).toBeCloseTo(0.5);
  expect(valueOf(p, g.id, 'amount', 20, T)).toBe(1);
});
test('a wired number moves an effect slider between its two marks', () => {
  const k = wire(g.project, 'kick', g.id, 'amount');
  const p = setParam(k.project, g.id, 'amount', { start: 0.2, end: 0.8 });
  expect(valueOf(p, g.id, 'amount', 0.9, T)).toBeCloseTo(0.2);
  expect(valueOf(p, g.id, 'amount', 1, T)).toBeCloseTo(0.8);
  expect(valueOf(p, g.id, 'amount', 1.25, T)).toBeCloseTo(0.2 + 0.6 * Math.exp(-1));
});
test('a number wired into exposure moves brightness from 0 up to 1 and contrast from 1 up to 2', () => {
  const e = onWire(createProject(), { to: 'out', index: 0 }, 'exposure');
  const b = wire(e.project, 'kick', e.id, 'brightness');
  const c = wire(b.project, 'kick', e.id, 'contrast');
  expect(c.project.nodes[e.id].params).toEqual({ brightness: { start: 0, end: 1, from: b.id }, contrast: { start: 1, end: 2, from: c.id } });
  expect([valueOf(c.project, e.id, 'brightness', 0.9, T), valueOf(c.project, e.id, 'brightness', 1, T)]).toEqual([0, 1]);
  expect([valueOf(c.project, e.id, 'contrast', 0.9, T), valueOf(c.project, e.id, 'contrast', 1, T)]).toEqual([1, 2]);
});
test('with nothing wired, two marks still mean start and end of the clip', () => {
  const p = setParam(g.project, g.id, 'amount', { start: 0, end: 1 });
  expect(p.nodes[g.id].params.amount.from).toBeNull();
  expect(valueOf(p, g.id, 'amount', 5, T)).toBeCloseTo(0.5);
});
test('the result stays in the slider range', () => {
  const w = wire(g.project, 'time', g.id, 'amount');                     // amount 0.5 -> 1, pushed by t = 5
  expect(valueOf(w.project, g.id, 'amount', 5, T)).toBe(1);
  const add = addNode(createProject(), 'add', 0, 0);
  const tm = wire(add.project, 'time', add.id, 'a');
  expect(numberValue(tm.project, add.id, 5000, T)).toBe(1000);
});
test('on a number node a wire is used as it is', () => {
  const add = addNode(createProject(), 'add', 0, 0);
  const tm = wire(add.project, 'time', add.id, 'a');
  const p = setParam(tm.project, add.id, 'b', { start: 2 });
  expect(numberValue(p, add.id, 3, T)).toBeCloseTo(5);
  expect(valueOf(p, add.id, 'a', 3, T)).toBeCloseTo(3);
});
test('"every second beat, between 4 and 8 seconds" is buildable', () => {
  const m = addNode(createProject(), 'multiply', 0, 0);
  const e = wire(m.project, 'every', m.id, 'a');
  const w = wire(e.project, 'between', m.id, 'b');
  const p = setParam(w.project, w.id, 'to', { start: 8 });
  const mul = m.id;
  expect(p.nodes[w.id].params.from.start).toBe(0);
  const q = setParam(p, w.id, 'from', { start: 4 });
  expect(numberValue(q, mul, 4.0, T)).toBe(1);     // beat 8
  expect(numberValue(q, mul, 4.5, T)).toBe(0);     // beat 9
  expect(numberValue(q, mul, 2.0, T)).toBe(0);     // beat 4, outside the window
  expect(numberValue(q, mul, 8.0, T)).toBe(0);
  expect(numberValue(q, e.id, -0.5, T)).toBe(0);   // before the first beat
});
test('random holds for a whole interval and is repeatable', () => {
  const r = addNode(createProject(), 'random', 0, 0);
  const v = numberValue(r.project, r.id, 1.1, T);
  expect(numberValue(r.project, r.id, 1.4, T)).toBe(v); expect(numberValue(r.project, r.id, 1.6, T)).not.toBe(v);
  expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1);
  const p2 = setParam(r.project, r.id, 'seed', { start: 1 });
  expect(numberValue(p2, r.id, 1.1, T)).not.toBe(v);
});
test('keys follow their curve', () => {
  expect(keysAt([{ t: 0, v: 0 }, { t: 1, v: 1 }], 0.5)).toBeCloseTo(0.5);
  expect(keysAt([{ t: 0.2, v: 1 }, { t: 0.6, v: 0 }], 0.4)).toBeCloseTo(0.5);
  expect(keysAt([{ t: 0.2, v: 1 }, { t: 0.6, v: 0 }], 0)).toBe(1); expect(keysAt([{ t: 0.2, v: 1 }, { t: 0.6, v: 0 }], 1)).toBe(0);
  expect(keysAt([], 0.5)).toBe(0);
  const k = addNode(createProject(), 'keys', 0, 0);
  expect(numberValue(k.project, k.id, 2.5, T)).toBeCloseTo(0.25);   // progress 0.25 on the default rising line
});
test('a code node runs its formula over its variables, time and beat', () => {
  const n = addNode(createProject(), 'code', 0, 0); const c = n.id;
  const ab = addVar(addVar(n.project, c, 'a'), c, 'b');
  const p = setParam(setCode(ab, c, 'a * 2 + 1'), c, 'a', { start: 3 });
  expect(numberValue(p, c, 0, T)).toBeCloseTo(7);
  const p2 = setParam(setParam(setCode(ab, c, 'beat % 2 < 1 ? a : b'), c, 'a', { start: 1 }), c, 'b', { start: 0 });
  expect(numberValue(p2, c, 0.6, T)).toBe(0); expect(numberValue(p2, c, 1.1, T)).toBe(1);
  const p3 = setCode(n.project, c, 'window');
  expect(numberValue(p3, c, 0, T)).toBe(0);
  const p4 = setCode(n.project, c, 'kick + progress * 10 + bpm');
  expect(numberValue(p4, c, 1, T)).toBeCloseTo(1 + 1 + 120);
  expect(numberValue(setCode(n.project, c, 'a'), c, 0, T)).toBe(0);   // a name the node does not have: refused, 0
});
test('a variable wins over the built-in of the same name, and a plugged-in number is read by its name', () => {
  const n = addNode(createProject(), 'code', 0, 0);
  const p = setCode(n.project, n.id, 'kick * 2');
  expect(numberValue(p, n.id, 1, T)).toBeCloseTo(2);                         // the song's kick, which hits at 1 s
  const own = setParam(addVar(p, n.id, 'kick'), n.id, 'kick', { start: 0.25 });
  expect(numberValue(own, n.id, 1, T)).toBe(0.5);
  const tm = addNode(p, 'time', 0, 0);
  const plugged = plugVar(tm.project, tm.id, n.id);                          // named time
  expect(numberValue(setCode(plugged.project, n.id, `${plugged.name} * 2`), n.id, 3, T)).toBe(6);
  const odd = addVar(addVar(p, n.id, 'constructor'), n.id, 'valueof');
  expect(numberValue(setCode(odd, n.id, 'constructor + valueof + 1'), n.id, 0, T)).toBe(1);
});
test('samples are a number\'s values over the whole clip, with the lowest and highest', () => {
  const tm = addNode(createProject(), 'time', 0, 0);   // duration 10
  expect(samples(tm.project, tm.id, T, 10)).toEqual({ values: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], lo: 0, hi: 10 });
  const n = addNode(createProject(), 'code', 0, 0);
  const bar = samples(setCode(n.project, n.id, 'bar'), n.id, T, 10);   // 120 bpm: 2 beats a second, half a bar
  bar.values.forEach((v, i) => expect(v, `${i} s`).toBeCloseTo(i * 0.5));
  expect([bar.lo, bar.hi]).toEqual([0, 5]);
  expect(samples(setCode(n.project, n.id, 'length'), n.id, T, 4)).toEqual({ values: [10, 10, 10, 10, 10], lo: 10, hi: 10 });
  expect(samples({ ...setCode(n.project, n.id, 'length'), duration: 30 }, n.id, T, 1).values).toEqual([30, 30]);
});
// a chain of n code nodes, each `a + 1` (or `code`) with its a wired from the one before
function chain(n: number, code = 'a + 1'): { project: Project; ids: NodeId[] } {
  let project = createProject();
  const ids: NodeId[] = [];
  for (let i = 0; i < n; i++) {
    const c = addNode(project, 'code', 0, 0);
    project = setCode(addVar(c.project, c.id, 'a'), c.id, code);
    if (ids.length) project = connectParam(project, ids[ids.length - 1], { node: c.id, param: 'a' });
    ids.push(c.id);
  }
  return { project, ids };
}
test('valuesAt gives each node the value numberValue gives it', () => {
  const { project, ids } = chain(5);
  const k = wire(addVar(project, ids[0], 'b'), 'kick', ids[0], 'b');
  const p = setCode(k.project, ids[0], 'a + 1 + b');
  const m = addNode(p, 'multiply', 0, 0); const tm = wire(m.project, 'time', m.id, 'a');
  const q = connectParam(tm.project, ids[4], { node: m.id, param: 'b' });
  const all = [...ids, k.id, m.id, tm.id, ids[2]];
  for (const t of [0, 1, 1.3, 4.75]) expect(valuesAt(q, all, t, T), `${t} s`).toEqual(all.map((id) => numberValue(q, id, t, T)));
  expect(valuesAt(q, [], 1, T)).toEqual([]);
});
test('valuesAt works out each node of a 200-node chain once', () => {
  const { project, ids } = chain(200);
  vi.mocked(compile).mockClear();
  const vs = valuesAt(project, ids, 2, T);
  expect(vi.mocked(compile)).toHaveBeenCalledTimes(200);
  expect(vs[199]).toBe(200);
  vi.mocked(compile).mockClear();
  ids.forEach((id) => numberValue(project, id, 2, T));
  expect(vi.mocked(compile)).toHaveBeenCalledTimes((200 * 201) / 2);   // one at a time, each walks its whole chain
});
test('RF2: loops and bad numbers give 0, never NaN or a crash', () => {
  const add = addNode(createProject(), 'add', 0, 0);
  const looped = structuredClone(add.project);
  looped.nodes[add.id].params.a.from = add.id;
  expect(numberValue(looped, add.id, 1, T)).toBe(0);
  const n = addNode(createProject(), 'code', 0, 0);
  const p = setCode(n.project, n.id, '1 / 0');
  expect(numberValue(p, n.id, 0, T)).toBe(0);
  // a count and a total wired into each other, which the graph never allows
  const c = addNode(createProject(), 'count', 0, 0), tot = addNode(c.project, 'total', 0, 0);
  const both = structuredClone(tot.project);
  both.nodes[c.id].params.a.from = tot.id; both.nodes[tot.id].params.a.from = c.id;
  expect(numberValue(both, c.id, 1, T)).toBe(0);
  expect(numberValue(both, tot.id, 1, T)).toBe(0);
});
test('a number read twice in one evaluation gives the same value both times', () => {
  const m = addNode(createProject(), 'multiply', 0, 0);
  const tm = wire(m.project, 'time', m.id, 'a');
  const p = connectParam(tm.project, tm.id, { node: m.id, param: 'b' });
  expect(numberValue(p, m.id, 3, T)).toBeCloseTo(9);
});
test('a hit envelope follows the latest hit', () => {
  const k = addNode(createProject(), 'kick', 0, 0);
  const hits = { ...T, hits: { kick: [1, 2, 3], snare: [], hat: [] } };
  expect(numberValue(k.project, k.id, 0.5, hits)).toBe(0);
  expect(numberValue(k.project, k.id, 2.5, hits)).toBeCloseTo(Math.exp(-2));
  expect(numberValue(k.project, k.id, 3, hits)).toBeCloseTo(1);
  expect(numberValue(k.project, k.id, 1.25, { ...hits, songOffset: 1 })).toBeCloseTo(Math.exp(-1));   // s = 2.25
});
test('wobble is 0 on the beat and 1 half a cycle later', () => {
  const w = addNode(createProject(), 'wobble', 0, 0);   // beats 4
  expect(numberValue(w.project, w.id, 0, T)).toBeCloseTo(0);
  expect(numberValue(w.project, w.id, 1, T)).toBeCloseTo(1);
});
test('beat envelope is 0 before the first beat and decays after', () => {
  const b = addNode(createProject(), 'beat', 0, 0);
  const late = { ...T, firstBeat: 1 };
  expect(numberValue(b.project, b.id, 0, late)).toBe(0);
  expect(numberValue(b.project, b.id, 1, late)).toBeCloseTo(1);
  expect(numberValue(b.project, b.id, 1.25, late)).toBeCloseTo(Math.exp(-1));
});
test('time, progress, beat number and the small logic nodes', () => {
  const at = (type: NumberType, t: number, set: Record<string, number> = {}) => {
    const n = addNode(createProject(), type, 0, 0);
    const p = Object.entries(set).reduce((q, [k, v]) => setParam(q, n.id, k, { start: v }), n.project);
    return numberValue(p, n.id, t, T);
  };
  expect(at('time', 3)).toBe(3); expect(at('progress', 2.5)).toBe(0.25); expect(at('progress', 30)).toBe(1);
  expect(at('beatcount', 1.6)).toBe(3); expect(at('beatcount', -1)).toBe(0);
  expect(at('invert', 0, { a: 0.25 })).toBe(0.75);
  expect(at('greater', 0, { a: 1 })).toBe(1); expect(at('greater', 0, { a: 0.5 })).toBe(0);
  expect(at('pick', 0, { when: 0.5 })).toBe(1); expect(at('pick', 0, { when: 0.4 })).toBe(0);
});
test('drivesOf gives exactly the node\'s params: a code node\'s variables', () => {
  const s = onWire(createProject(), { to: 'out', index: 0 }, 'switch');
  expect(drivesOf(s.project, s.id, 0, T)).toEqual({ pick: { value: 0, span: 0, map: null } });
  const c = addNode(createProject(), 'code', 0, 0);
  expect(Object.keys(drivesOf(c.project, c.id, 0, T))).toEqual([]);
  expect(Object.keys(drivesOf(addVar(addVar(c.project, c.id, 'x'), c.id, 'kick'), c.id, 0, T))).toEqual(['x', 'kick']);
});
// source -> ascii -> out; p3 leaves ascii as it comes, p has size 8..40 driven by noise and colour by gradient,
// p2 has size 8..40 driven by a kick
function maps() {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'ascii'); const p3 = a.project;
  const n = addNode(p3, 'noise', 0, 0); const gr = addNode(n.project, 'gradient', 0, 0);
  const wired = connectParam(connectParam(gr.project, n.id, { node: a.id, param: 'size' }), gr.id, { node: a.id, param: 'colour' });
  const p = setParam(wired, a.id, 'size', { start: 8, end: 40 });
  const k = wire(p3, 'kick', a.id, 'size');
  const p2 = setParam(k.project, a.id, 'size', { start: 8, end: 40 });
  return { p, p2, p3, a: a.id, n: n.id, g: gr.id };
}
test('drivesOf tells the engine how a slider is driven', () => {
  const { p, p2, p3, a, n, g } = maps();
  expect(drivesOf(p, a, 3, T).size).toEqual({ value: 8, span: 32, map: n });
  expect(drivesOf(p2, a, 1, T).size).toEqual({ value: 40, span: 0, map: null });
  expect(drivesOf(p3, a, 3, T).size).toEqual({ value: 12, span: 0, map: null });
  expect(drivesOf(p, a, 0, T).colour.map).toBe(g); expect(drivesOf(p3, a, 0, T).colour).toEqual({ value: 0, span: 0, map: null });
  expect(Object.keys(drivesOf(p3, a, 0, T)).sort()).toEqual(['colour', 'green', 'set', 'size']);
});
test('a map input drives with nothing but its picture', () => {
  const { p, a, g } = maps();
  expect(drivesOf(p, a, 2, T).colour).toEqual({ value: 0, span: 0, map: g });
});
test('a picture-wired slider spans from its first mark to its second, the second defaulting to the max', () => {
  const { p, a, n } = maps();
  const back = setParam(p, a, 'size', { start: 40, end: 8 });
  expect(drivesOf(back, a, 0, T).size).toEqual({ value: 40, span: -32, map: n });
  const open = structuredClone(p);
  open.nodes[a].params.size.end = null;
  expect(drivesOf(open, a, 0, T).size).toEqual({ value: 8, span: 40, map: n });
});
// a kick with hits at 1, 2 and 3 s
const H: Timing = { ...T, hits: { kick: [1, 2, 3], snare: [], hat: [] } };
// a node of `type` with a new node of type `from` wired into its `param`
function fed(type: NumberType, param: string, from: NumberType) {
  const n = addNode(createProject(), type, 0, 0);
  const w = wire(n.project, from, n.id, param);
  return { project: w.project, id: n.id, from: w.id };
}
test('value gives the number set on it, or the number wired into it', () => {
  const v = addNode(createProject(), 'value', 0, 0);
  expect(numberValue(setParam(v.project, v.id, 'value', { start: 0.3 }), v.id, 7, T)).toBe(0.3);
  const tm = fed('value', 'value', 'time');
  expect(numberValue(tm.project, tm.id, 4.5, T)).toBe(4.5);
});
test('count counts how many times its number has risen to 0.5 or more since the start', () => {
  const k = fed('count', 'a', 'kick');
  expect([0.5, 1.5, 2.5, 3.5, 10, 20].map((t) => numberValue(k.project, k.id, t, H))).toEqual([0, 1, 2, 3, 3, 3]);
});
test('total adds its number up over time, times its rate', () => {
  const v = fed('total', 'a', 'value');
  const two = setParam(v.project, v.from, 'value', { start: 2 });
  expect(numberValue(two, v.id, 3, T)).toBeCloseTo(6, 6);
  expect(numberValue(setParam(two, v.id, 'rate', { start: 0.5 }), v.id, 3, T)).toBeCloseTo(3, 6);
  const tm = fed('total', 'a', 'time');
  expect(numberValue(tm.project, tm.id, 2, T)).toBeCloseTo(2, 3);   // t² / 2
});
test('count and total are worked out from the start of the clip, whatever was read before', () => {
  const k = fed('count', 'a', 'kick'), tm = fed('total', 'a', 'time');
  for (const { project, id } of [k, tm]) {
    numberValue(project, id, 5, H);
    expect(numberValue(project, id, 1, H)).toBe(numberValue(structuredClone(project), id, 1, H));
  }
  expect(numberValue(k.project, k.id, 3.5, { ...H, hits: { kick: [1], snare: [], hat: [] } })).toBe(1);   // new hits
  const v = fed('total', 'a', 'value');
  const two = setParam(v.project, v.from, 'value', { start: 2 });
  expect(numberValue(setParam(two, v.from, 'value', { start: 4 }), v.id, 3, T)).toBeCloseTo(2 * numberValue(two, v.id, 3, T), 9);
});
test('a total of a total of a constant is a parabola', () => {
  const tt = fed('total', 'a', 'total');
  const p = setParam(tt.project, tt.from, 'a', { start: 1 });
  for (const t of [1, 2.5, 6]) expect(numberValue(p, tt.id, t, T), `${t} s`).toBeCloseTo((t * t) / 2, 3);
});
test('normalize rescales its number to 0..1 by its lowest and highest over the whole clip', () => {
  const tm = fed('normalize', 'a', 'time');   // duration 10
  [0, 0.5, 1].forEach((want, i) => expect(numberValue(tm.project, tm.id, i * 5, T)).toBeCloseTo(want, 9));
  const v = fed('normalize', 'a', 'value');
  expect(numberValue(setParam(v.project, v.from, 'value', { start: 3 }), v.id, 4, T)).toBe(0);   // never changes
  // hits between samples, so the highest sample is under the true peak, and the peaks clamp to 1
  const off = { ...T, hits: { kick: [1.01, 2.02, 3.03], snare: [], hat: [] } };
  const k = fed('normalize', 'a', 'kick');
  for (const t of off.hits.kick) expect(numberValue(k.project, k.id, t, off)).toBe(1);
  for (let t = -1; t <= 11; t += 0.01) {
    const x = numberValue(k.project, k.id, t, off);
    expect(x >= 0 && x <= 1, `${t} s`).toBe(true);
  }
});
test('a second read of a count at another time, with the timing made again, works nothing out again', () => {
  const k = fed('count', 'a', 'code');   // sin(t)
  vi.mocked(compile).mockClear();
  numberValue(k.project, k.id, 5, H);
  expect(vi.mocked(compile)).toHaveBeenCalledTimes(301);   // the code node once a sample
  vi.mocked(compile).mockClear();
  numberValue(k.project, k.id, 1, { ...H });
  expect(vi.mocked(compile)).not.toHaveBeenCalled();
});
test('count, total, normalize and value take numbers up to a million; other nodes still stop at 1000', () => {
  const nz = addNode({ ...createProject(), duration: 600 }, 'normalize', 0, 0);
  const tot = wire(nz.project, 'total', nz.id, 'a');
  const v = wire(tot.project, 'value', tot.id, 'a');
  const p = setParam(v.project, v.id, 'value', { start: 2 });
  expect(numberValue(p, tot.id, 550, T)).toBeCloseTo(1100, 6);
  expect(numberValue(p, nz.id, 500, T)).toBeCloseTo(0.83, 2);
  expect(numberValue(p, nz.id, 550, T)).toBeCloseTo(0.92, 2);
  const add = addNode(p, 'add', 0, 0);
  expect(numberValue(connectParam(add.project, tot.id, { node: add.id, param: 'a' }), add.id, 550, T)).toBe(1000);
  expect(setParam(p, v.id, 'value', { start: 5e6 }).nodes[v.id].params.value.start).toBe(1e6);
});
test('a count steps on the very time its number rises, however that time divides into samples', () => {
  const k = fed('count', 'a', 'kick');
  expect(numberValue(k.project, k.id, 4.1, { ...T, hits: { kick: [4.1], snare: [], hat: [] } })).toBe(1);
  const tm = fed('total', 'a', 'time');
  expect(numberValue(tm.project, tm.id, 4.1, T)).toBeCloseTo((4.1 * 4.1) / 2, 3);
});
test('a clip whose length is no whole number of samples ends on its last moment', () => {
  const p = { ...createProject(), duration: 12.345 };
  const nz = addNode(p, 'normalize', 0, 0);
  const tm = wire(nz.project, 'time', nz.id, 'a');
  expect(numberValue(tm.project, nz.id, 12.345, T)).toBe(1);
  const tot = addNode(p, 'total', 0, 0);
  const one = setParam(tot.project, tot.id, 'a', { start: 1 });
  expect(numberValue(one, tot.id, 12.345, T)).toBeCloseTo(12.345, 9);
  expect(numberValue(one, tot.id, 20, T)).toBeCloseTo(12.345, 9);
});
test('a count plugged into a code node is read by its name', () => {
  const k = fed('count', 'a', 'kick');
  const c = addNode(k.project, 'code', 0, 0);
  const plugged = plugVar(c.project, k.id, c.id);
  expect(plugged.name).toBe('count');
  expect(numberValue(setCode(plugged.project, c.id, 'count * 30'), c.id, 2.5, H)).toBe(60);
});
test('RF2/RF3: bad tempo or zero length never produce NaN', () => {
  const bad = { ...T, bpm: NaN };
  expect(beatPosition(3, bad)).toBe(0);
  expect(beatPosition(3, { ...T, bpm: 0 })).toBe(0);
  const p = { ...setParam(g.project, g.id, 'amount', { start: 0.3, end: 1 }), duration: 0 };
  expect(valueOf(p, g.id, 'amount', 5, bad)).toBeCloseTo(0.3);
  for (const type of NUMBERS) {
    const n = addNode({ ...createProject(), duration: 0 }, type, 0, 0);
    for (const timing of [bad, { ...T, bpm: 0 }, T]) expect(Number.isFinite(numberValue(n.project, n.id, 3, timing)), type).toBe(true);
  }
});

// a loop that would run 100000 times: it runs as many times as its budget allows
const LOOP = 'm = 100000\nfor i in 1..m { n += 1 }\nn';
test('a project\'s code nodes with a loop share one budget a moment, an even share each', () => {
  const one = addNode(createProject(), 'code', 0, 0);
  const p1 = setCode(one.project, one.id, LOOP);
  expect(numberValue(p1, one.id, 0, T)).toBe(MAX_STEPS);
  const two = addNode(p1, 'code', 0, 0);
  const p2 = setCode(two.project, two.id, LOOP);
  expect([numberValue(p2, one.id, 0, T), numberValue(p2, two.id, 0, T)]).toEqual([MAX_STEPS / 2, MAX_STEPS / 2]);
  // a code node with no loop, or one that does not compile, takes no share
  const plain = addNode(p1, 'code', 0, 0);   // sin(t)
  expect(numberValue(plain.project, one.id, 0, T)).toBe(MAX_STEPS);
  expect(numberValue(setCode(plain.project, plain.id, 'for i in 1..2 {'), one.id, 0, T)).toBe(MAX_STEPS);
});
test('a loop node gives the same value however it is read: alone, among others, or driving an effect', () => {
  const a = addNode(g.project, 'code', 0, 0), b = addNode(a.project, 'code', 0, 0);
  const coded = setCode(setCode(b.project, a.id, `${LOOP} / ${MAX_STEPS}`), b.id, LOOP);
  const p = setParam(connectParam(coded, a.id, { node: g.id, param: 'amount' }), g.id, 'amount', { start: 0, end: 1 });
  expect(numberValue(p, a.id, 1, T)).toBe(0.5);
  expect(valuesAt(p, [b.id, a.id, b.id], 1, T)).toEqual([MAX_STEPS / 2, 0.5, MAX_STEPS / 2]);
  expect(valueOf(p, g.id, 'amount', 1, T)).toBe(0.5);
});
test('20 chained code nodes with the longest loops run their bodies only on their shares at one moment', () => {
  const N = 270;
  // its result is the loop's last i: how many times the body ran
  const worst = `m = 100000\nfor i in 1..m { x = ${'noise('.repeat(N)}x + a${')'.repeat(N)} }\ni`;
  expect(worst.length).toBeLessThanOrEqual(MAX_CODE);
  expect(compile(worst, ['a']).ok).toBe(true);
  const { project, ids } = chain(20, worst);
  numberValue(project, ids[19], 2, T);   // compiled, as on every frame after the first
  const at = performance.now();
  // a body of 815 tokens costs 1 + 25 steps a run, and each node's share is floor(4096 / 20) = 204 steps: 8 runs each
  expect(numberValue(project, ids[19], 2, T)).toBe(8);
  expect(performance.now() - at).toBeLessThan(500);   // a backstop against unbounded work only; the run counts are the check
  expect(valuesAt(project, ids, 2, T)).toEqual(Array(20).fill(8));
});
test('a number wired into a text node\'s variable is used as it is, while its sliders move between their marks', () => {
  const r = addNode(createProject(), 'text', 0, 0);
  const k = wire(addVar(r.project, r.id, 'hit'), 'kick', r.id, 'hit');
  const p = connectParam(k.project, k.id, { node: r.id, param: 'x' });
  expect(valueOf(p, r.id, 'hit', 1, T)).toBe(1);
  expect(valueOf(p, r.id, 'hit', 1.25, T)).toBeCloseTo(Math.exp(-1));
  expect(valueOf(p, r.id, 'x', 1, T)).toBe(1);                                   // 0.06 to 1
  expect(valueOf(p, r.id, 'x', 1.25, T)).toBeCloseTo(0.06 + 0.94 * Math.exp(-1));
});
test('an ascii node from before it had a character set reads set 0, the characters it always had', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'ascii');
  const { set, ...old } = a.project.nodes[a.id].params;
  expect(set).toEqual({ start: 0, end: null, from: null });
  const p = parseProject(serialise({ ...a.project, nodes: { ...a.project.nodes, [a.id]: { ...a.project.nodes[a.id], params: old } } }));
  expect(p.nodes[a.id].params.set).toEqual({ start: 0, end: null, from: null });
  expect(drivesOf(p, a.id, 0, T).set).toEqual({ value: 0, span: 0, map: null });
});

// the same formula as a slider's own, and in a code node with no variables wired into that slider
const SONG: Timing = { bpm: 128, firstBeat: 0.1, songOffset: 0.3, hits: { kick: [0.5, 1.5, 2.25], snare: [1, 3], hat: [0.75, 2] } };
const FORMULAS = ['sin(t)', 'within(bar, 1, 2) * kick', 'saw(beat) * 2 - 0.5', 'x = beat * 2; fract(x) > 0.5', 'progress * length / 4 + hat - snare',
  'easeInOut(progress) * bpm', '1 / 0'];
test('a slider\'s own formula moves it exactly as the same formula in a code node wired into it: preview, traces and export alike', () => {
  const a = addNode(g.project, 'add', 0, 0);   // a number node takes the value as it is
  const base = setParam(a.project, g.id, 'amount', { start: 0.2, end: 0.8 });
  for (const code of FORMULAS) {
    const c = addNode(base, 'code', 0, 0);
    const wired = connectParam(connectParam(setCode(c.project, c.id, code), c.id, { node: g.id, param: 'amount' }), c.id, { node: a.id, param: 'a' });
    const own = setParamCode(setParamCode(base, g.id, 'amount', code), a.id, 'a', code);
    expect(own.nodes[g.id].params.amount).toEqual({ start: 0.2, end: 0.8, from: null, code });
    for (const t of [0, 0.3, 1, 1.6, 2.5, 7.25, 10, 12]) {
      expect(drivesOf(own, g.id, t, SONG), `${code} at ${t}`).toEqual(drivesOf(wired, g.id, t, SONG));
      expect(numberValue(own, a.id, t, SONG), `${code} at ${t}`).toBe(numberValue(wired, a.id, t, SONG));
    }
    expect(samples(own, a.id, SONG, 40), code).toEqual(samples(wired, a.id, SONG, 40));
  }
});
test('a formula that does not compile, or that has a loop, leaves the slider at its first mark', () => {
  const a = addNode(g.project, 'add', 0, 0);
  const base = setParam(setParam(a.project, g.id, 'amount', { start: 0.2, end: 0.8 }), a.id, 'a', { start: 3 });
  for (const code of ['sin(', 'nope', 'n = 0\nfor i in 1..4 { n += i }\nn']) {
    const p = setParamCode(setParamCode(base, g.id, 'amount', code), a.id, 'a', code);
    for (const t of [0, 5, 10]) expect([valueOf(p, g.id, 'amount', t, T), valueOf(p, a.id, 'a', t, T)], `${code} at ${t}`).toEqual([0.2, 3]);
  }
});
test('the loop budget counts code nodes only', () => {
  const one = addNode(g.project, 'code', 0, 0);
  const p = setParamCode(setCode(one.project, one.id, LOOP), g.id, 'amount', LOOP);
  expect(numberValue(p, one.id, 0, T)).toBe(MAX_STEPS);
});
