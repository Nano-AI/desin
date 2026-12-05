import { expect, test } from 'vitest';
import { addFrame, addNode, addVar, connectParam, connectPicture, createProject, disconnect, moveNode, setCode, setPosition } from './graph';
import { CARD_W, cardHeight, frameAround, freeSpot, GRID, makeRoom, tidy } from './layout';
import { onWire } from './fixtures';
import { paramDefs } from './registry';
import { TEMPLATES } from './templates';
import type { PictureType, Project } from './types';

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
  // under row 0, whose tallest card is the mix (two param rows, 177), 48 below it on the next grid line
  expect(xy(p, g.id)).toEqual([240, 240]);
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

const overlaps = (p: Project) => {
  const boxes = Object.values(p.nodes).map((n) => ({ id: n.id, x: n.x, y: n.y, h: cardHeight(n) }));
  return boxes.flatMap((a) => boxes.filter((b) => a.id < b.id
    && a.x < b.x + CARD_W && b.x < a.x + CARD_W && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} ${b.id}`));
};
const offGrid = (p: Project) => Object.values(p.nodes).filter((n) => n.x % GRID !== 0 || n.y % GRID !== 0).map((n) => n.id);
test('after tidy no two cards overlap, however tall they are', () => {
  const g = addNode(createProject(), 'gradient', 0, 0); const k = addNode(g.project, 'kick', 0, 0);
  const t = tidy(k.project);
  expect([t.nodes[g.id].x, t.nodes[k.id].x]).toEqual([0, 0]);   // one column: the gradient stacked above the kick
  expect(t.nodes[g.id].y).toBeLessThan(t.nodes[k.id].y);
  expect(overlaps(t)).toEqual([]);
  expect(overlaps(tidy(busy().p))).toEqual([]);
  // a column of code nodes, each with its trace, four variables and its + variable row, taller than a video
  let p = createProject();
  for (let i = 0; i < 4; i++) {
    const c = addNode(p, 'code', 0, 0);
    p = ['a', 'b', 'c', 'd'].reduce((q, name) => addVar(q, c.id, name), c.project);
  }
  expect(overlaps(tidy(p))).toEqual([]);
});
test('tidy puts the templates and a 12-node chain on the grid, with no two cards overlapping', () => {
  for (const t of TEMPLATES) {
    const p = tidy(t.build());
    expect(offGrid(p), t.id).toEqual([]);
    expect(overlaps(p), t.id).toEqual([]);
  }
  const types: PictureType[] = ['glitch', 'colour', 'glow', 'move', 'wave', 'halftone', 'crt', 'edge', 'rgbsplit', 'vhs'];
  const chain = types.reduce((p, type) => onWire(p, { to: 'out', index: 0 }, type).project, createProject());
  expect(Object.keys(chain.nodes)).toHaveLength(12);
  const p = tidy(chain);
  expect(offGrid(p)).toEqual([]);
  expect(overlaps(p)).toEqual([]);
});
test('a card is its header, its picture or trace, and a row per param it shows', () => {
  const glow = addNode(createProject(), 'glow', 0, 0);   // three params
  const time = addNode(createProject(), 'time', 0, 0);   // none
  expect(cardHeight(glow.project.nodes[glow.id])).toBe(28 + 99 + 66 + 6);
  expect(cardHeight(time.project.nodes[time.id])).toBe(28 + 32 + 6);
  // a code node shows every variable, whatever its formula reads, and a last row to plug a new one into
  const code = addNode(createProject(), 'code', 0, 0);
  expect(cardHeight(code.project.nodes[code.id])).toBe(28 + 32 + 22 + 6);
  const two = setCode(addVar(addVar(code.project, code.id, 'x'), code.id, 'kick'), code.id, 'kick');
  expect(cardHeight(two.nodes[code.id])).toBe(28 + 32 + 66 + 6);
  expect(paramDefs(two.nodes[code.id]).map((d) => d.name)).toEqual(['x', 'kick']);
  expect(paramDefs(two.nodes[code.id])[0]).toEqual({ name: 'x', min: -1000, max: 1000, step: 0.01, default: 0 });
  // a text node: its six sliders, then its variables, then the row to plug a new one into
  const text = addNode(createProject(), 'text', 0, 0);
  const one = addVar(text.project, text.id, 'speed');
  expect(cardHeight(text.project.nodes[text.id])).toBe(28 + 99 + 7 * 22 + 6);
  expect(cardHeight(one.nodes[text.id])).toBe(28 + 99 + 8 * 22 + 6);
  expect(paramDefs(one.nodes[text.id]).map((d) => d.name)).toEqual(['size', 'x', 'y', 'hue', 'colour', 'type', 'speed']);
});
test('cards no taller than a picture with no rows keep rows 192 apart', () => {
  const k = addNode(createProject(), 'kick', 0, 0); const r = addNode(k.project, 'keys', 0, 0);
  // the video's card has its sound row, so the row below it starts lower
  expect([cardHeight(r.project.nodes.source), cardHeight(r.project.nodes[k.id]), cardHeight(r.project.nodes[r.id])]).toEqual([155, 88, 66]);
  const t = tidy(r.project);
  expect([xy(t, 'source'), xy(t, k.id), xy(t, r.id)]).toEqual([[0, 0], [0, 208], [0, 400]]);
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
test('a new card goes to the grid point nearest where it is asked when nothing is in the way', () => {
  expect(freeSpot(createProject(), 'kick', 1008, 992)).toEqual({ x: 1008, y: 992 });
  expect(freeSpot(createProject(), 'kick', 1001, 999)).toEqual({ x: 1008, y: 992 });
});
test('a new card asked to go on top of others goes to the nearest grid point where it overlaps none', () => {
  const p = createProject();   // video at 0, 0 and out at 240, 0
  for (const type of ['kick', 'gradient', 'code'] as const) {
    const at = freeSpot(p, type, 100, 20);
    expect(at, type).not.toEqual({ x: 96, y: 16 });
    expect(at.x % GRID === 0 && at.y % GRID === 0, type).toBe(true);
    expect(overlaps(addNode(p, type, at.x, at.y).project), type).toEqual([]);
    expect(Math.hypot(at.x - 100, at.y - 20), type).toBeLessThanOrEqual(400);
  }
});

// frames
test('a frame fitted round nodes has 32 px of room on each side and 48 above, for the name', () => {
  const p = createProject(), h = cardHeight(p.nodes.source);   // the video at 0, 0 and out at 240, 0
  expect(frameAround(p, ['source'])).toEqual({ x: -32, y: -48, w: CARD_W + 64, h: h + 80 });
  const k = addNode(p, 'kick', 480, 320), kh = cardHeight(k.project.nodes[k.id]);
  expect(frameAround(k.project, ['out', k.id, 'source'])).toEqual({ x: -32, y: -48, w: 480 + CARD_W + 64, h: 320 + kh + 80 });
});
test('tidy lays the nodes out as ever, then fits each frame round the nodes it held; a frame that held none stays', () => {
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch');
  const k = addNode(setPosition(g.project, g.id, 600, 600), 'kick', 1200, 1200);
  let p = addFrame(k.project, 1100, 1100, 400, 400, 'beat').project;      // round the kick
  p = addFrame(p, 500, 500, 300, 300, 'look').project;                     // round the glitch
  p = addFrame(p, -3000, -3000, 200, 200, 'empty').project;
  const t = tidy(p);
  expect(t.nodes).toEqual(tidy(k.project).nodes);
  expect(t.frames).toEqual({
    f1: { id: 'f1', name: 'beat', ...frameAround(t, [k.id]) },
    f2: { id: 'f2', name: 'look', ...frameAround(t, [g.id]) },
    f3: p.frames!.f3,
  });
  expect(tidy(t)).toBe(t);   // tidy again: nothing moves
});
