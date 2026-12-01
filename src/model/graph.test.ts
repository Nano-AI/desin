import { expect, test } from 'vitest';
import { addSignal, createProject, insertOnEdge, pictureOrder, removeNode, setParam } from './graph';

test('new project is video -> out', () => {
  expect(pictureOrder(createProject())).toEqual(['source', 'out']);
});
test('insert puts a node on the edge with default sliders', () => {
  const { project, id } = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'ascii');
  expect(pictureOrder(project)).toEqual(['source', id, 'out']);
  expect(project.nodes[id].params.size).toEqual({ start: 12, end: null, signals: [] });
});
test('mix starts as a branch of the same picture, and a branch can be filled', () => {
  const a = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'mix');
  expect(a.project.nodes[a.id].inputs).toEqual(['source', 'source']);
  const b = insertOnEdge(a.project, { to: a.id, index: 1 }, 'glitch');
  expect(b.project.nodes[a.id].inputs).toEqual(['source', b.id]);
  const order = pictureOrder(b.project);
  expect(new Set(order).size).toBe(order.length);
  expect(order.indexOf(b.id)).toBeLessThan(order.indexOf(a.id));
});
test('edits do not mutate', () => {
  const p = createProject(); const snap = JSON.stringify(p);
  insertOnEdge(p, { to: 'out', index: 0 }, 'crt');
  expect(JSON.stringify(p)).toBe(snap);
});
test('source and out cannot be removed', () => {
  const p = createProject();
  expect(removeNode(p, 'source')).toBe(p); expect(removeNode(p, 'out')).toBe(p);
});
test('removing an effect reconnects around it', () => {
  const { project, id } = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'crt');
  expect(removeNode(project, id).nodes.out.inputs).toEqual(['source']);
});
test('RF4: removing a mix drops its second branch and anything plugged into it', () => {
  const m = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'mix');
  const g = insertOnEdge(m.project, { to: m.id, index: 1 }, 'glitch');
  const s = addSignal(g.project, 'kick', g.id, 'amount');
  const after = removeNode(s.project, m.id);
  expect(Object.keys(after.nodes).sort()).toEqual(['out', 'source']);
});
test('RF4: removing a node deletes signals plugged into it; removing a signal unplugs it', () => {
  const g = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'glitch');
  const s = addSignal(g.project, 'kick', g.id, 'amount');
  expect(s.project.nodes[g.id].params.amount.signals).toEqual([s.id]);
  expect(removeNode(s.project, s.id).nodes[g.id].params.amount.signals).toEqual([]);
  expect(removeNode(s.project, g.id).nodes[s.id]).toBeUndefined();
});
test('setParam clamps to the slider range', () => {
  const g = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'glitch');
  expect(setParam(g.project, g.id, 'amount', { start: 7, end: -3 }).nodes[g.id].params.amount)
    .toEqual({ start: 1, end: 0, signals: [] });
});
