import { expect, test } from 'vitest';
import { addNode, connectParam, connectPicture, createProject, disconnect, insertOnEdge } from './graph';
import { tidy } from './layout';
import type { Project } from './types';

const xy = (p: Project, id: string) => [p.nodes[id].x, p.nodes[id].y];

test('a chain is one row, 240 apart', () => {
  const a = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'glitch');
  const b = insertOnEdge(a.project, { to: 'out', index: 0 }, 'crt');
  const p = tidy(b.project);
  expect(['source', a.id, b.id, 'out'].map((id) => xy(p, id))).toEqual([[0, 0], [240, 0], [480, 0], [720, 0]]);
});
test('a filled branch sits on row 1', () => {
  const m = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'mix');
  const g = insertOnEdge(m.project, { to: m.id, index: 1 }, 'glitch');
  const p = tidy(g.project);
  expect(xy(p, g.id)).toEqual([240, 170]);
  expect(xy(p, m.id)).toEqual([480, 0]);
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
  const l = tidy(c.project);
  expect([a.id, mix1, mix2, b.id, c.id].map((id) => l.nodes[id].y / 170)).toEqual([0, 0, 1, 1, 2]);
  // mix1 [mix2, a]: swap the roles
  const q = structuredClone(c.project);
  q.nodes[mix1].inputs = [mix2, a.id];
  const l2 = tidy(q);
  expect([mix2, b.id, c.id, a.id].map((id) => l2.nodes[id].y / 170)).toEqual([0, 0, 1, 2]);
});

// out <- mix [glitch(source), null]; an unconnected crt fed by source; an unconnected ascii with no input;
// time -> add -> glitch.amount, kick -> ascii.size, add -> crt.amount, a lone random
function busy() {
  const m = insertOnEdge(createProject(), { to: 'out', index: 0 }, 'mix');
  const g = insertOnEdge(m.project, { to: m.id, index: 0 }, 'glitch');
  let p = disconnect(g.project, { to: m.id, index: 1 });
  const crt = addNode(p, 'crt', 900, 900); p = connectPicture(crt.project, 'source', { to: crt.id, index: 0 });
  const ascii = addNode(p, 'ascii', -50, 7); p = ascii.project;
  const time = addNode(p, 'time', 3, 3); const add = addNode(time.project, 'add', 3, 3);
  const kick = addNode(add.project, 'kick', 3, 3); const rnd = addNode(kick.project, 'random', 3, 3);
  p = connectParam(rnd.project, time.id, { node: add.id, param: 'a' });
  p = connectParam(p, add.id, { node: g.id, param: 'amount' });
  p = connectParam(p, kick.id, { node: ascii.id, param: 'size' });
  p = connectParam(p, add.id, { node: crt.id, param: 'amount' });
  return { p, ids: { m: m.id, g: g.id, crt: crt.id, ascii: ascii.id, time: time.id, add: add.id, kick: kick.id, rnd: rnd.id } };
}

test('after tidy every wire runs left to right, no two nodes share a cell, and source is leftmost', () => {
  const { p } = busy();
  const t = tidy(p);
  const nodes = Object.values(t.nodes);
  for (const n of nodes) {
    for (const i of n.inputs) if (i !== null) expect(t.nodes[i].x, `${i} -> ${n.id}`).toBeLessThan(n.x);
    for (const [k, v] of Object.entries(n.params)) if (v.from !== null) expect(t.nodes[v.from].x, `${v.from} -> ${n.id}.${k}`).toBeLessThan(n.x);
  }
  expect(new Set(nodes.map((n) => `${n.x},${n.y}`)).size).toBe(nodes.length);
  for (const n of nodes) expect(t.nodes.source.x).toBeLessThanOrEqual(n.x);
  for (const n of nodes) expect(n.x % 240 + n.y % 170).toBe(0);
});
test('unreachable pictures sit below the reachable ones, numbers below all pictures', () => {
  const { p, ids } = busy();
  const t = tidy(p);
  const reachable = ['source', 'out', ids.m, ids.g].map((id) => t.nodes[id].y);
  const loose = [ids.crt, ids.ascii].map((id) => t.nodes[id].y);
  const numbers = [ids.time, ids.add, ids.kick, ids.rnd].map((id) => t.nodes[id].y);
  expect(Math.min(...loose)).toBeGreaterThan(Math.max(...reachable));
  expect(Math.min(...numbers)).toBeGreaterThan(Math.max(...loose));
  expect(t.nodes[ids.add].x).toBeGreaterThan(t.nodes[ids.time].x);
});
test('tidy of a tidy project changes nothing', () => {
  const t = tidy(busy().p);
  expect(tidy(t)).toBe(t);
});
test('after tidy, a map sits to the left of the node it drives', () => {
  const { p, ids } = busy();
  const n = addNode(p, 'noise', 0, 0); const s = addNode(n.project, 'shape', 0, 0); const f = addNode(s.project, 'fill', 0, 0);
  let q = connectParam(f.project, n.id, { node: ids.g, param: 'amount' });   // into a reachable effect
  q = connectParam(q, s.id, { node: ids.ascii, param: 'size' });             // into a loose one
  q = connectParam(q, f.id, { node: s.id, param: 'x' });                     // a map of a map
  const t = tidy(q);
  for (const [map, node] of [[n.id, ids.g], [s.id, ids.ascii], [f.id, s.id]]) expect(t.nodes[map].x, map).toBeLessThan(t.nodes[node].x);
  const nodes = Object.values(t.nodes);
  for (const v of nodes) expect(Number.isFinite(v.y), v.id).toBe(true);
  expect(new Set(nodes.map((v) => `${v.x},${v.y}`)).size).toBe(nodes.length);
  expect(t.nodes[n.id].y).toBeGreaterThan(t.nodes[ids.g].y);                 // below, like a second input
  expect(tidy(t)).toBe(t);
});
