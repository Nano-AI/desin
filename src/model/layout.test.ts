import { expect, test } from 'vitest';
import { addNode, connectParam, connectPicture, createProject, disconnect, moveNode, setPosition } from './graph';
import { cardHeight, freeSpot, makeRoom, tidy } from './layout';
import { onWire } from './fixtures';
import type { Project } from './types';

const xy = (p: Project, id: string) => [p.nodes[id].x, p.nodes[id].y];
// which row a node is on, counting the distinct heights in use
const rowOf = (p: Project, id: string) => [...new Set(Object.values(p.nodes).map((n) => n.y))].sort((a, b) => a - b).indexOf(p.nodes[id].y);

test('a chain is one row, 240 apart', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'glitch');
  const b = onWire(a.project, { to: 'out', index: 0 }, 'crt');
  const p = tidy(b.project);
  expect(['source', a.id, b.id, 'out'].map((id) => xy(p, id))).toEqual([[0, 0], [240, 0], [480, 0], [720, 0]]);
});
test('a filled branch sits on row 1', () => {
  const m = onWire(createProject(), { to: 'out', index: 0 }, 'mix');
  const g = onWire(m.project, { to: m.id, index: 1 }, 'glitch');
  const p = tidy(g.project);
  expect(xy(p, g.id)).toEqual([240, 156 + 54]);   // under row 0, whose tallest card is the mix (two param rows)
  expect(xy(p, m.id)).toEqual([480, 0]);
});
test('nested branches stack downward', () => {
  // mix1 [a, mix2], mix2 [b, c]; a, b, c each sit directly on source
  let p = onWire(createProject(), { to: 'out', index: 0 }, 'mix');
  const mix1 = p.id;
  p = onWire(p.project, { to: mix1, index: 1 }, 'mix');
  const mix2 = p.id;
  const a = onWire(p.project, { to: mix1, index: 0 }, 'glitch');
  const b = onWire(a.project, { to: mix2, index: 0 }, 'crt');
  const c = onWire(b.project, { to: mix2, index: 1 }, 'glow');
  const l = tidy(c.project);
  expect([a.id, mix1, mix2, b.id, c.id].map((id) => rowOf(l, id))).toEqual([0, 0, 1, 1, 2]);
  // mix1 [mix2, a]: swap the roles
  const q = structuredClone(c.project);
  q.nodes[mix1].inputs = [mix2, a.id];
  const l2 = tidy(q);
  expect([mix2, b.id, c.id, a.id].map((id) => rowOf(l2, id))).toEqual([0, 0, 1, 2]);
});

// out <- mix [glitch(source), null]; an unconnected crt fed by source; an unconnected ascii with no input;
// time -> add -> glitch.amount, kick -> ascii.size, add -> crt.amount, a lone random
function busy() {
  const m = onWire(createProject(), { to: 'out', index: 0 }, 'mix');
  const g = onWire(m.project, { to: m.id, index: 0 }, 'glitch');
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
  for (const n of nodes) expect(n.x % 240).toBe(0);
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

const W = 148;   // a card's width on the canvas
const overlaps = (p: Project) => {
  const boxes = Object.values(p.nodes).map((n) => ({ id: n.id, x: n.x, y: n.y, h: cardHeight(n.type) }));
  return boxes.flatMap((a) => boxes.filter((b) => a.id < b.id
    && a.x < b.x + W && b.x < a.x + W && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} ${b.id}`));
};
test('after tidy no two cards overlap, however tall they are', () => {
  const g = addNode(createProject(), 'gradient', 0, 0); const k = addNode(g.project, 'kick', 0, 0);
  const t = tidy(k.project);
  expect([t.nodes[g.id].x, t.nodes[k.id].x]).toEqual([0, 0]);   // one column: the gradient stacked above the kick
  expect(t.nodes[g.id].y).toBeLessThan(t.nodes[k.id].y);
  expect(overlaps(t)).toEqual([]);
  expect(overlaps(tidy(busy().p))).toEqual([]);
  // a column of code nodes, each with its trace and four inputs, taller than a video
  let p = createProject();
  for (let i = 0; i < 4; i++) p = addNode(p, 'code', 0, 0).project;
  expect(overlaps(tidy(p))).toEqual([]);
});
test('a number card is its name and value, its trace and a row per param', () => {
  expect([cardHeight('kick'), cardHeight('keys'), cardHeight('code'), cardHeight('add')]).toEqual([35 + 28 + 20, 35 + 28, 35 + 28 + 80, 35 + 28 + 40]);
});
test('cards no taller than video keep rows 170 apart', () => {
  expect([cardHeight('source'), cardHeight('glitch'), cardHeight('gradient'), cardHeight('kick'), cardHeight('keys')]).toEqual([116, 136, 236, 83, 63]);
  const k = addNode(createProject(), 'kick', 0, 0); const r = addNode(k.project, 'keys', 0, 0);
  const t = tidy(r.project);
  expect([xy(t, 'source'), xy(t, k.id), xy(t, r.id)]).toEqual([[0, 0], [0, 170], [0, 340]]);
});

// source 0 -> glitch 240 -> out 480 on one row, a kick further right below, and a crt dropped on the glitch -> out wire at x
function dropped(x: number, y: number) {
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch');
  const k = addNode(setPosition(setPosition(g.project, g.id, 240, 0), 'out', 480, 0), 'kick', 600, 300);
  const c = addNode(k.project, 'crt', x, y);
  return { p: moveNode(c.project, c.id, { to: 'out', index: 0 }), g: g.id, k: k.id, c: c.id };
}
test('a card dropped on a wire over another card moves the wire\'s target and everything right of it one column', () => {
  const { p, g, k, c } = dropped(360, 0);
  const r = makeRoom(p, c, 'out');
  expect(['source', g, c, 'out', k].map((id) => xy(r, id))).toEqual([[0, 0], [240, 0], [360, 0], [720, 0], [840, 300]]);
});
test('a card dropped where it overlaps nothing moves nothing', () => {
  const { p, c } = dropped(360, 400);
  expect(makeRoom(p, c, 'out')).toBe(p);
});
test('a new card goes where it is asked when nothing is in the way', () => {
  expect(freeSpot(createProject(), 'kick', 1000, 1000)).toEqual({ x: 1000, y: 1000 });
});
test('a new card asked to go on top of others goes to the nearest place where it overlaps none', () => {
  const p = createProject();   // video at 0, 0 and out at 260, 0
  for (const type of ['kick', 'gradient', 'code'] as const) {
    const at = freeSpot(p, type, 100, 20);
    expect(at, type).not.toEqual({ x: 100, y: 20 });
    expect(overlaps(addNode(p, type, at.x, at.y).project), type).toEqual([]);
    expect(Math.hypot(at.x - 100, at.y - 20), type).toBeLessThanOrEqual(400);
  }
});
