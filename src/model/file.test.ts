import { expect, test } from 'vitest';
import { addSignal, createProject, insertOnEdge } from './graph';
import { parseProject, serialise } from './file';
import type { GraphNode, Project } from './types';

const BAD = "that file isn't a desin project";
const withNodes = (nodes: Record<string, unknown>, extra: object = {}) =>
  JSON.stringify({ ...createProject(), ...extra, nodes: { ...createProject().nodes, ...nodes } });
const glitch = (over: Partial<GraphNode> | Record<string, unknown> = {}) => ({
  id: 'g', type: 'glitch', inputs: ['source'], params: { amount: { start: 0.5, end: null, signals: [] } }, range: null, ...over,
});

test('a project survives a round trip', () => {
  const p = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'glitch');
  const s = addSignal(p.project, 'kick', p.id, 'amount');
  expect(parseProject(serialise(s.project))).toEqual(s.project);
});

test.each([
  ['not json', '{nope'],
  ['wrong version', JSON.stringify({ ...createProject(), version: 2 })],
  ['no out', JSON.stringify({ ...createProject(), nodes: { source: createProject().nodes.source } })],
  ['unknown type', JSON.stringify({ ...createProject(), nodes: { ...createProject().nodes, x: { id: 'x', type: 'laser', inputs: [], params: {}, range: null } } })],
  ['dangling input', JSON.stringify({ ...createProject(), nodes: { ...createProject().nodes, out: { ...createProject().nodes.out, inputs: ['ghost'] } } })],
  ['bad number', JSON.stringify({ ...createProject(), bpm: null })],
  ['not an object', '5'],
  ['too many inputs', withNodes({ g: glitch({ inputs: ['source', 'source'] }) })],
  ['too few inputs', withNodes({ out: { ...createProject().nodes.out, inputs: [] } })],
  ['source with an input', withNodes({ source: { ...createProject().nodes.source, inputs: ['out'] } })],
  ['bad param number', withNodes({ g: glitch({ params: { amount: { start: null, end: null, signals: [] } } }) })],
  ['bad end number', withNodes({ g: glitch({ params: { amount: { start: 0.5, end: 'x', signals: [] } } }) })],
  ['signal naming a picture node', withNodes({ g: glitch({ params: { amount: { start: 0.5, end: null, signals: ['source'] } } }) })],
  ['picture input naming a signal', withNodes({ k: { id: 'k', type: 'kick', inputs: [], params: {}, range: null }, out: { ...createProject().nodes.out, inputs: ['k'] } })],
  ['cycle', withNodes({ a: glitch({ id: 'a', inputs: ['b'] }), b: glitch({ id: 'b', inputs: ['a'] }) })],
  ['bad range', withNodes({ g: glitch({ range: [1] }) })],
  ['range with a string', withNodes({ g: glitch({ range: [1, 'x'] }) })],
])('rejects %s', (_, text) => {
  expect(() => parseProject(text)).toThrow(BAD);
});

test('missing params are filled, unknown params dropped, extra fields ignored', () => {
  const text = withNodes({ g: glitch({ params: { bogus: { start: 1, end: null, signals: [] } } }), }, { extra: 1 });
  const p = parseProject(text) as Project;
  expect(p.nodes.g.params).toEqual({ amount: { start: 0.5, end: null, signals: [] } });
  expect(p).not.toHaveProperty('extra');
});

test('start and end are clamped to the registry range', () => {
  const k = { id: 'k', type: 'kick', inputs: [], params: { amount: { start: 0.5, end: null, signals: [] }, decay: { start: 0, end: 99, signals: [] } }, range: null };
  const p = parseProject(withNodes({ k, g: glitch({ params: { amount: { start: 0.5, end: null, signals: ['k'] } } }) }));
  expect(p.nodes.k.params.decay).toEqual({ start: 0.05, end: 2, signals: [] });
});
