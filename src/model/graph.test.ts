import { expect, test } from 'vitest';
import { addSignal, canMove, createProject, insertOnEdge, moveNode, pictureOrder, removeNode, setParam } from './graph';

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

// source -> a(ascii) -> b(glitch) -> c(crt) -> out
function chain() {
  let p = createProject();
  const c = insertOnEdge(p, { to: 'out', index: 0 }, 'crt'); p = c.project;
  const b = insertOnEdge(p, { to: c.id, index: 0 }, 'glitch'); p = b.project;
  const a = insertOnEdge(p, { to: b.id, index: 0 }, 'ascii'); p = a.project;
  return { p, a: a.id, b: b.id, c: c.id };
}
const { p, a, b, c } = chain();

test('moveNode moves an effect to another wire and keeps its sliders', () => {
  const tuned = setParam(p, a, 'size', { start: 30 });
  const moved = moveNode(tuned, a, { to: 'out', index: 0 });
  expect(pictureOrder(moved)).toEqual(['source', b, c, a, 'out']);
  expect(moved.nodes[a].params.size.start).toBe(30);
  expect(pictureOrder(moveNode(p, c, { to: a, index: 0 }))).toEqual(['source', c, a, b, 'out']);
});
test('moveNode keeps signals plugged in', () => {
  const s = addSignal(p, 'kick', b, 'amount');
  const moved = moveNode(s.project, b, { to: a, index: 0 });
  expect(moved.nodes[b].params.amount.signals).toEqual([s.id]);
  expect(moved.nodes[s.id]).toBeDefined();
});
test('moveNode into and out of a branch', () => {
  const m = insertOnEdge(p, { to: 'out', index: 0 }, 'mix');        // mix [c, c]
  const moved = moveNode(m.project, a, { to: m.id, index: 1 });      // a onto the lower branch
  expect(moved.nodes[m.id].inputs).toEqual([c, a]);
  expect(moved.nodes[a].inputs).toEqual([c]);
  expect(moved.nodes[b].inputs).toEqual(['source']);
});
test('moves that change nothing, or are not allowed, return the same project', () => {
  expect(moveNode(p, a, { to: a, index: 0 })).toBe(p);               // the wire into itself
  expect(moveNode(p, a, { to: b, index: 0 })).toBe(p);               // the wire out of itself
  expect(moveNode(p, 'source', { to: 'out', index: 0 })).toBe(p);
  expect(moveNode(p, 'out', { to: a, index: 0 })).toBe(p);
  expect(moveNode(p, a, { to: 'ghost', index: 0 })).toBe(p);
  expect(moveNode(p, a, { to: 'out', index: 3 })).toBe(p);
  const m = insertOnEdge(p, { to: 'out', index: 0 }, 'mix');
  expect(moveNode(m.project, m.id, { to: a, index: 0 })).toBe(m.project);
  expect(canMove(m.project, m.id)).toBe(false); expect(canMove(p, a)).toBe(true);
});
test('moveNode does not mutate', () => {
  const snap = JSON.stringify(p); moveNode(p, a, { to: 'out', index: 0 });
  expect(JSON.stringify(p)).toBe(snap);
});
