import { expect, test } from 'vitest';
import { createProject, insertOnEdge } from './graph';
import { layout } from './layout';

const at = (l: ReturnType<typeof layout>, id: string) => l.nodes.find((n) => n.id === id)!;

test('a chain is one row', () => {
  let p = createProject();
  const a = insertOnEdge(p, { to: 'out', index: 0 }, 'glitch');
  const b = insertOnEdge(a.project, { to: 'out', index: 0 }, 'crt');
  const l = layout(b.project);
  expect(l.nodes.map((n) => [n.col, n.row]).sort()).toEqual([[0, 0], [1, 0], [2, 0], [3, 0]]);
  expect(l.rows).toBe(1);
  expect(l.cols).toBe(4);
  expect(l.wires.every((w) => w.lane === 0)).toBe(true);
});
test('a fresh mix shows its empty branch on the lane below', () => {
  const m = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'mix');
  const l = layout(m.project);
  expect(l.wires.filter((w) => w.to === m.id).map((w) => w.lane).sort()).toEqual([0, 1]);
  expect(l.rows).toBe(2);
});
test('a filled branch sits on row 1', () => {
  const m = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'mix');
  const g = insertOnEdge(m.project, { to: m.id, index: 1 }, 'glitch');
  const l = layout(g.project);
  expect(at(l, g.id)).toMatchObject({ col: 1, row: 1 });
  expect(at(l, m.id)).toMatchObject({ col: 2, row: 0 });
  expect(l.wires.find((w) => w.from === 'source' && w.to === g.id)!.lane).toBe(1);
  expect(l.wires.find((w) => w.from === g.id && w.to === m.id)!.lane).toBe(1);
});
test('nested branches stack downward', () => {
  // mix1 [a, mix2], mix2 [b, c]; a, b, c each sit directly on source
  let p = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'mix');
  const mix1 = p.id;
  p = insertOnEdge(p.project, { to: mix1, index: 1 }, 'mix');
  const mix2 = p.id;
  const a = insertOnEdge(p.project, { to: mix1, index: 0 }, 'glitch');
  const b = insertOnEdge(a.project, { to: mix2, index: 0 }, 'crt');
  const c = insertOnEdge(b.project, { to: mix2, index: 1 }, 'glow');
  const l = layout(c.project);
  expect([a.id, mix1, mix2, b.id, c.id].map((id) => at(l, id).row)).toEqual([0, 0, 1, 1, 2]);
  // mix1 [mix2, d]: swap the roles
  const q = structuredClone(c.project);
  q.nodes[mix1].inputs = [mix2, a.id];
  const l2 = layout(q);
  expect([mix2, b.id, c.id, a.id].map((id) => at(l2, id).row)).toEqual([0, 0, 1, 2]);
});
