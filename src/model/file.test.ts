import { expect, test } from 'vitest';
import { addNode, connectNumber, createProject, disconnect, insertOnEdge, setCode, setKeys } from './graph';
import { parseProject, serialise } from './file';
import type { GraphNode, Project } from './types';

const BAD = "that file isn't a desin project";
const withNodes = (nodes: Record<string, unknown>, extra: object = {}) =>
  JSON.stringify({ ...createProject(), ...extra, nodes: { ...createProject().nodes, ...nodes } });
const glitch = (over: Partial<GraphNode> | Record<string, unknown> = {}) => ({
  id: 'g', type: 'glitch', inputs: ['source'], params: { amount: { start: 0.5, end: null, from: null } }, x: 0, y: 0, ...over,
});
const kick = (over: Record<string, unknown> = {}) => ({ id: 'k', type: 'kick', inputs: [], params: {}, x: 0, y: 0, ...over });
const add = (id: string, from: string | null) => ({ id, type: 'add', inputs: [], params: { a: { start: 0, end: null, from } }, x: 0, y: 0 });

test('a project survives a round trip', () => {
  expect(parseProject(serialise(createProject()))).toEqual(createProject());
  const g = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'glitch');
  const k = addNode(g.project, 'kick', 10, 20);
  const c = addNode(connectNumber(k.project, k.id, { node: g.id, param: 'amount' }), 'code', 30, 40);
  const ks = addNode(setCode(c.project, c.id, 'sin(t) * a'), 'keys', 50, 60);
  const p = connectNumber(setKeys(ks.project, ks.id, [{ t: 0.25, v: 0.5 }]), ks.id, { node: c.id, param: 'a' });
  expect(parseProject(serialise(p))).toEqual(p);
});
test('a null input is accepted', () => {
  const p = disconnect(createProject(), { to: 'out', index: 0 });
  expect(parseProject(serialise(p)).nodes.out.inputs).toEqual([null]);
});

test.each([
  ['not json', '{nope'],
  ['version 1', JSON.stringify({ ...createProject(), version: 1 })],
  ['no out', JSON.stringify({ ...createProject(), nodes: { source: createProject().nodes.source } })],
  ['unknown type', withNodes({ x: { id: 'x', type: 'laser', inputs: [], params: {}, x: 0, y: 0 } })],
  ['an inherited name as a type', withNodes({ x: { id: 'x', type: 'constructor', inputs: [], params: {}, x: 0, y: 0 } })],
  ['dangling input', withNodes({ out: { ...createProject().nodes.out, inputs: ['ghost'] } })],
  ['an input naming an inherited name', withNodes({ out: { ...createProject().nodes.out, inputs: ['constructor'] } })],
  ['a node called __proto__', withNodes({ PROTO: glitch({ id: '__proto__' }) }).replace('"PROTO"', '"__proto__"')],
  ['bad number', JSON.stringify({ ...createProject(), bpm: null })],
  ['not an object', '5'],
  ['too many inputs', withNodes({ g: glitch({ inputs: ['source', 'source'] }) })],
  ['too few inputs', withNodes({ out: { ...createProject().nodes.out, inputs: [] } })],
  ['source with an input', withNodes({ source: { ...createProject().nodes.source, inputs: ['out'] } })],
  ['bad param number', withNodes({ g: glitch({ params: { amount: { start: null, end: null, from: null } } }) })],
  ['bad end number', withNodes({ g: glitch({ params: { amount: { start: 0.5, end: 'x', from: null } } }) })],
  ['from naming a picture node', withNodes({ g: glitch({ params: { amount: { start: 0.5, end: null, from: 'source' } } }) })],
  ['from naming nothing', withNodes({ g: glitch({ params: { amount: { start: 0.5, end: null, from: 'ghost' } } }) })],
  ['picture input naming a number node', withNodes({ k: kick(), out: { ...createProject().nodes.out, inputs: ['k'] } })],
  ['picture loop', withNodes({ a: glitch({ id: 'a', inputs: ['b'] }), b: glitch({ id: 'b', inputs: ['a'] }) })],
  ['number loop', withNodes({ a: add('a', 'b'), b: add('b', 'a') })],
  ['a number wired into itself', withNodes({ a: add('a', 'a') })],
  ['code on a non-code node', withNodes({ g: glitch({ code: 'a' }) })],
  ['code too long', withNodes({ c: { id: 'c', type: 'code', inputs: [], params: {}, x: 0, y: 0, code: 'a'.repeat(2001) } })],
  ['code that is not a string', withNodes({ c: { id: 'c', type: 'code', inputs: [], params: {}, x: 0, y: 0, code: 5 } })],
  ['keys on a non-keys node', withNodes({ k: kick({ keys: [] }) })],
  ['keys that are not finite', withNodes({ q: { id: 'q', type: 'keys', inputs: [], params: {}, x: 0, y: 0, keys: [{ t: 0, v: null }] } })],
  ['keys that are not a list', withNodes({ q: { id: 'q', type: 'keys', inputs: [], params: {}, x: 0, y: 0, keys: {} } })],
  ['a position that is not a number', withNodes({ g: glitch({ x: 'left' }) })],
  ['a missing position', withNodes({ g: glitch({ y: undefined }) })],
  ['duration below 0.1', JSON.stringify({ ...createProject(), duration: 0.05 })],
  ['duration above 600', JSON.stringify({ ...createProject(), duration: 601 })],
  ['bpm below 40', JSON.stringify({ ...createProject(), bpm: 39 })],
  ['bpm above 240', JSON.stringify({ ...createProject(), bpm: 241 })],
])('rejects %s', (_, text) => {
  expect(() => parseProject(text)).toThrow(BAD);
});

test('missing params are filled, unknown params dropped, extra fields ignored', () => {
  const text = withNodes({ g: glitch({ params: { bogus: { start: 1, end: null, from: null } } }), }, { extra: 1 });
  const p = parseProject(text) as Project;
  expect(p.nodes.g.params).toEqual({ amount: { start: 0.5, end: null, from: null } });
  expect(p).not.toHaveProperty('extra');
});
test('start and end are clamped to the registry range', () => {
  const k = kick({ params: { decay: { start: 0, end: 99, from: null } } });
  const p = parseProject(withNodes({ k, g: glitch({ params: { amount: { start: 0.5, end: null, from: 'k' } } }) }));
  expect(p.nodes.k.params.decay).toEqual({ start: 0.05, end: 2, from: null });
  expect(p.nodes.g.params.amount.from).toBe('k');
});
test('keys are clamped and sorted on the way in', () => {
  const q = { id: 'q', type: 'keys', inputs: [], params: {}, x: 0, y: 0, keys: [{ t: 2, v: 0.5 }, { t: -1, v: 7, extra: 1 }] };
  expect(parseProject(withNodes({ q })).nodes.q.keys).toEqual([{ t: 0, v: 1 }, { t: 1, v: 0.5 }]);
});
test.each([
  ['firstBeat past one beat', { bpm: 60, firstBeat: 5 }, 'firstBeat', 1],
  ['firstBeat below 0', { firstBeat: -1 }, 'firstBeat', 0],
  ['songOffset below 0', { songOffset: -3 }, 'songOffset', 0],
] as const)('clamps %s', (_, over, key, want) => {
  expect(parseProject(JSON.stringify({ ...createProject(), ...over }))[key]).toBe(want);
});
