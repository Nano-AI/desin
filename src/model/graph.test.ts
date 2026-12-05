import { expect, test } from 'vitest';
import {
  addNode, addVar, allPictures, canMove, connectParam, connectPicture, createProject, disconnect, MAX_NODES, moveNode,
  needsVideo, pictureOrder, plugVar, removeNode, removeVar, renameVar, setCode, setKeys, setParam, setParamCode, setPosition, setText, validId,
  addFrame, framed, MAX_FRAMES, MAX_XY, moveFrame, removeFrame, setFrame, validFrameId,
} from './graph';
import { CARD_W, cardHeight } from './layout';
import { MAX_CODE } from './expr';
import { onWire } from './fixtures';
import { parseProject, serialise } from './file';
import { MAKERS, REGISTRY } from './registry';

test('new project is video -> out', () => {
  const p = createProject();
  expect(pictureOrder(p)).toEqual(['source', 'out']);
  expect(p.version).toBe(2);
  expect(p.nodes.source).toMatchObject({ x: 0, y: 0, inputs: [] });
  expect(p.nodes.out).toMatchObject({ x: 240, y: 0, inputs: ['source'] });
});
test('a mix fed one picture twice, with a branch filled, draws each picture once, inputs first', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'mix');
  const b = onWire(a.project, { to: a.id, index: 1 }, 'glitch');
  expect(b.project.nodes[a.id].inputs).toEqual(['source', b.id]);
  const order = pictureOrder(b.project);
  expect(new Set(order).size).toBe(order.length);
  expect(order.indexOf(b.id)).toBeLessThan(order.indexOf(a.id));
});
test('edits do not mutate', () => {
  const p = createProject(); const snap = JSON.stringify(p);
  const g = onWire(p, { to: 'out', index: 0 }, 'crt');
  const k = addNode(g.project, 'kick', 0, 0); const snap2 = JSON.stringify(k.project);
  connectParam(k.project, k.id, { node: g.id, param: 'amount' });
  disconnect(k.project, { to: 'out', index: 0 });
  removeNode(k.project, g.id);
  setPosition(k.project, g.id, 5, 5);
  expect(JSON.stringify(p)).toBe(snap);
  expect(JSON.stringify(k.project)).toBe(snap2);
});
test('source and out cannot be removed', () => {
  const p = createProject();
  expect(removeNode(p, 'source')).toBe(p); expect(removeNode(p, 'out')).toBe(p);
});
test('removing an effect reconnects around it', () => {
  const { project, id } = onWire(createProject(), { to: 'out', index: 0 }, 'crt');
  expect(removeNode(project, id).nodes.out.inputs).toEqual(['source']);
});
test('setParam clamps to the slider range', () => {
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch');
  expect(setParam(g.project, g.id, 'amount', { start: 7, end: -3 }).nodes[g.id].params.amount)
    .toEqual({ start: 1, end: 0, from: null });
  expect(setParam(g.project, g.id, 'amount', { start: NaN }).nodes[g.id].params.amount.start).toBe(0.5);
});
test('addNode leaves a node unconnected', () => {
  const m = addNode(createProject(), 'mix', 100, 200);
  expect(m.project.nodes[m.id]).toMatchObject({ inputs: [null, null], x: 100, y: 200 });
  expect(m.project.nodes[m.id].params.amount).toEqual({ start: 0.5, end: null, from: null });
  expect(pictureOrder(m.project)).toEqual(['source', 'out']);
  expect(allPictures(m.project)).toEqual(['source', 'out', m.id]);
});
test('a new code node holds sin(t) and no variables, a new keys node a rising line', () => {
  const c = addNode(createProject(), 'code', 0, 0); const k = addNode(c.project, 'keys', 0, 0);
  expect(k.project.nodes[c.id]).toMatchObject({ code: 'sin(t)', vars: [], params: {} });
  expect(k.project.nodes[k.id]).not.toHaveProperty('vars');
  expect(k.project.nodes[k.id].keys).toEqual([{ t: 0, v: 0 }, { t: 1, v: 1 }]);
  expect(k.project.nodes[k.id].inputs).toEqual([]);
  expect(k.project.nodes[k.id]).not.toHaveProperty('code');
});
test('allPictures lists unreachable pictures inputs first', () => {
  const a = addNode(createProject(), 'glitch', 0, 0); const b = addNode(a.project, 'crt', 0, 0);
  const p = connectPicture(connectPicture(b.project, b.id, { to: a.id, index: 0 }), 'source', { to: b.id, index: 0 });
  expect(allPictures(p)).toEqual(['source', 'out', b.id, a.id]);
});
test('connectPicture wires, and refuses loops and wrong kinds', () => {
  const a = addNode(createProject(), 'ascii', 0, 0); const b = addNode(a.project, 'glitch', 0, 0); const k = addNode(b.project, 'kick', 0, 0);
  let p = connectPicture(k.project, 'source', { to: a.id, index: 0 });
  p = connectPicture(p, a.id, { to: b.id, index: 0 });
  expect(p.nodes[b.id].inputs).toEqual([a.id]);
  expect(connectPicture(p, b.id, { to: a.id, index: 0 })).toBe(p);        // loop
  expect(connectPicture(p, a.id, { to: a.id, index: 0 })).toBe(p);        // itself
  expect(connectPicture(p, k.id, { to: b.id, index: 0 })).toBe(p);        // a number is not a picture
  expect(connectPicture(p, 'out', { to: b.id, index: 0 })).toBe(p);
  expect(connectPicture(p, a.id, { to: b.id, index: 5 })).toBe(p);
});
test('connectParam gives an effect slider its second mark, and refuses loops', () => {
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch'); const k = addNode(g.project, 'kick', 0, 0);
  const p = connectParam(k.project, k.id, { node: g.id, param: 'amount' });
  expect(p.nodes[g.id].params.amount).toEqual({ start: 0.5, end: 1, from: k.id });
  const x = addNode(p, 'add', 0, 0); const y = addNode(x.project, 'multiply', 0, 0);
  let q = connectParam(y.project, x.id, { node: y.id, param: 'a' });
  expect(q.nodes[y.id].params.a).toEqual({ start: 1, end: null, from: x.id });   // number nodes keep end null
  expect(connectParam(q, y.id, { node: x.id, param: 'a' })).toBe(q);            // loop
  expect(connectParam(q, g.id, { node: x.id, param: 'a' })).toBe(q);            // a picture cannot drive a number node
  expect(connectParam(q, x.id, { node: g.id, param: 'nope' })).toBe(q);
  expect(connectParam(q, x.id, { node: g.id, param: 'constructor' })).toBe(q);
  expect(connectParam(q, 'ghost', { node: g.id, param: 'amount' })).toBe(q);
});
test('a picture can be wired into a slider or a map input, and loops through sliders are refused', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'ascii'); const n = addNode(a.project, 'noise', 0, 0); const g = addNode(n.project, 'gradient', 0, 0);
  let p = connectParam(g.project, n.id, { node: a.id, param: 'size' });
  expect(p.nodes[a.id].params.size).toEqual({ start: 12, end: 48, from: n.id });
  p = connectParam(p, g.id, { node: a.id, param: 'colour' });
  expect(p.nodes[a.id].params.colour.from).toBe(g.id);
  expect(pictureOrder(p).indexOf(n.id)).toBeLessThan(pictureOrder(p).indexOf(a.id));
  expect(pictureOrder(p)).toContain(g.id);
  const k = addNode(p, 'kick', 0, 0);
  expect(connectParam(k.project, k.id, { node: a.id, param: 'colour' })).toBe(k.project);   // a number cannot be a map
  expect(connectParam(k.project, n.id, { node: k.id, param: 'decay' })).toBe(k.project);    // a picture cannot drive a number node
  expect(connectParam(p, a.id, { node: a.id, param: 'size' })).toBe(p);                      // itself
  const c = onWire(p, { to: 'out', index: 0 }, 'crt');                                 // source -> ascii -> crt -> out
  expect(connectParam(c.project, c.id, { node: a.id, param: 'size' })).toBe(c.project);     // crt depends on ascii already
  expect(connectParam(p, 'out', { node: a.id, param: 'size' })).toBe(p);
});
test('a map input keeps no marks, and wiring the same picture again changes nothing', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'ascii'); const g = addNode(a.project, 'gradient', 0, 0);
  const p = connectParam(g.project, g.id, { node: a.id, param: 'colour' });
  expect(p.nodes[a.id].params.colour).toEqual({ start: 0, end: null, from: g.id });
  expect(connectParam(p, g.id, { node: a.id, param: 'colour' })).toBe(p);
  expect(setParam(p, a.id, 'colour', { start: 0.5, end: 1 })).toBe(p);                       // a map has no slider to set
  const s = addNode(p, 'shape', 0, 0);                                                        // a maker's slider takes a picture too
  expect(connectParam(s.project, g.id, { node: s.id, param: 'size' }).nodes[s.id].params.size).toEqual({ start: 0.5, end: 1, from: g.id });
});
test('a picture wire is refused when the picture already depends on the target through a slider', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'ascii'); const m = addNode(a.project, 'mix', 0, 0);
  const p = connectParam(m.project, m.id, { node: a.id, param: 'size' });                    // ascii depends on mix
  expect(connectPicture(p, a.id, { to: m.id, index: 0 })).toBe(p);
  expect(connectPicture(p, 'source', { to: m.id, index: 0 }).nodes[m.id].inputs).toEqual(['source', null]);
});
test('the makers make a picture from nothing', () => {
  expect(MAKERS.slice(0, 4)).toEqual(['fill', 'gradient', 'shape', 'noise']);   // then the packs' (src/effects)
  for (const type of MAKERS) {
    expect(REGISTRY[type]).toMatchObject({ family: 'picture', group: 'make', inputs: 0 });
    const m = addNode(createProject(), type, 0, 0);
    expect(m.project.nodes[m.id].inputs).toEqual([]);
    expect(canMove(m.project, m.id)).toBe(false);
  }
  expect(REGISTRY.ascii.params.find((d) => d.name === 'colour')).toMatchObject({ map: true });
  expect(REGISTRY.ascii.params.filter((d) => d.map)).toHaveLength(1);
});
test('allPictures puts a map before the picture it drives, wherever either sits', () => {
  const a = addNode(createProject(), 'glitch', 0, 0); const s = addNode(a.project, 'shape', 0, 0);
  const p = connectParam(s.project, s.id, { node: a.id, param: 'amount' });
  expect(pictureOrder(p)).toEqual(['source', 'out']);
  expect(allPictures(p)).toEqual(['source', 'out', s.id, a.id]);
});
test('RF4: removing a map clears the sliders it drove', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'ascii'); const n = addNode(a.project, 'noise', 0, 0);
  const p = connectParam(n.project, n.id, { node: a.id, param: 'size' });
  expect(removeNode(p, n.id).nodes[a.id].params.size.from).toBeNull();
});
test('disconnect clears a wire of either kind', () => {
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch'); const k = addNode(g.project, 'kick', 0, 0);
  const p = connectParam(k.project, k.id, { node: g.id, param: 'amount' });
  expect(disconnect(p, { node: g.id, param: 'amount' }).nodes[g.id].params.amount.from).toBeNull();
  expect(disconnect(p, { node: g.id, param: 'amount' }).nodes[g.id].params.amount.end).toBe(1);
  expect(disconnect(p, { to: 'out', index: 0 }).nodes.out.inputs).toEqual([null]);
});
test('edits that change nothing return the same project', () => {
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch'); const p = g.project;
  expect(connectPicture(p, g.id, { to: 'out', index: 0 })).toBe(p);
  expect(disconnect(p, { node: g.id, param: 'amount' })).toBe(p);
  expect(disconnect(p, { to: 'ghost', index: 0 })).toBe(p);
  expect(setParam(p, g.id, 'amount', { start: 0.5 })).toBe(p);
  expect(setParam(p, g.id, 'nope', { start: 0.5 })).toBe(p);
  expect(setPosition(p, g.id, 0, 0)).toBe(p);
  expect(setPosition(p, g.id, NaN, 0)).toBe(p);
  expect(setPosition(p, g.id, 10, 20).nodes[g.id]).toMatchObject({ x: 10, y: 20 });
});
test('RF4: removing nodes never leaves a dangling id', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'ascii'); const k = addNode(a.project, 'kick', 0, 0);
  let p = connectParam(k.project, k.id, { node: a.id, param: 'size' });
  expect(removeNode(p, k.id).nodes[a.id].params.size.from).toBeNull();
  expect(removeNode(p, a.id).nodes.out.inputs).toEqual(['source']);              // bypassed
  expect(removeNode(p, a.id).nodes[k.id]).toBeDefined();                          // unconnected nodes survive
  const m = onWire(createProject(), { to: 'out', index: 0 }, 'mix');
  expect(removeNode(m.project, m.id).nodes.out.inputs).toEqual([null]);           // two inputs: no bypass
});
test('setKeys sorts and clamps; setCode only applies to code nodes', () => {
  const k = addNode(createProject(), 'keys', 0, 0);
  expect(setKeys(k.project, k.id, [{ t: 2, v: 5 }, { t: 0.5, v: -1 }]).nodes[k.id].keys).toEqual([{ t: 0.5, v: 0 }, { t: 1, v: 1 }]);
  const c = addNode(createProject(), 'code', 0, 0);
  expect(setCode(c.project, c.id, 'a * 2').nodes[c.id].code).toBe('a * 2');
  expect(setCode(k.project, k.id, 'a')).toBe(k.project);
  expect(setKeys(c.project, c.id, [])).toBe(c.project);
  expect(setCode(c.project, c.id, 'a'.repeat(2500)).nodes[c.id].code).toHaveLength(2000);
  expect(setKeys(k.project, k.id, [{ t: NaN, v: 0 }, { t: 0.2, v: 0.3 }]).nodes[k.id].keys).toEqual([{ t: 0.2, v: 0.3 }]);
});

// source -> a(ascii) -> b(glitch) -> c(crt) -> out
function chain() {
  let p = createProject();
  const c = onWire(p, { to: 'out', index: 0 }, 'crt'); p = c.project;
  const b = onWire(p, { to: c.id, index: 0 }, 'glitch'); p = b.project;
  const a = onWire(p, { to: b.id, index: 0 }, 'ascii'); p = a.project;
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
test('moveNode keeps number wires', () => {
  const k = addNode(p, 'kick', 0, 0);
  const wired = connectParam(k.project, k.id, { node: b, param: 'amount' });
  const moved = moveNode(wired, b, { to: a, index: 0 });
  expect(moved.nodes[b].params.amount.from).toBe(k.id);
  expect(moved.nodes[k.id]).toBeDefined();
});
test('moveNode into and out of a branch', () => {
  const m = onWire(p, { to: 'out', index: 0 }, 'mix');        // mix [c, c]
  const moved = moveNode(m.project, a, { to: m.id, index: 1 });      // a onto the lower branch
  expect(moved.nodes[m.id].inputs).toEqual([c, a]);
  expect(moved.nodes[a].inputs).toEqual([c]);
  expect(moved.nodes[b].inputs).toEqual(['source']);
});
test('moveNode works with empty inputs', () => {
  const cut = disconnect(p, { to: a, index: 0 });                    // a has no input
  const moved = moveNode(cut, a, { to: 'out', index: 0 });
  expect(moved.nodes[b].inputs).toEqual([null]);
  expect(moved.nodes[a].inputs).toEqual([c]);
  expect(moved.nodes.out.inputs).toEqual([a]);
  const empty = disconnect(p, { to: 'out', index: 0 });              // out has no input
  expect(moveNode(empty, a, { to: 'out', index: 0 }).nodes[a].inputs).toEqual([null]);
});
test('moves that change nothing, or are not allowed, return the same project', () => {
  expect(moveNode(p, a, { to: a, index: 0 })).toBe(p);               // the wire into itself
  expect(moveNode(p, a, { to: b, index: 0 })).toBe(p);               // the wire out of itself
  expect(moveNode(p, 'source', { to: 'out', index: 0 })).toBe(p);
  expect(moveNode(p, 'out', { to: a, index: 0 })).toBe(p);
  expect(moveNode(p, a, { to: 'ghost', index: 0 })).toBe(p);
  expect(moveNode(p, a, { to: 'out', index: 3 })).toBe(p);
  const m = onWire(p, { to: 'out', index: 0 }, 'mix');
  expect(moveNode(m.project, m.id, { to: a, index: 0 })).toBe(m.project);
  expect(canMove(m.project, m.id)).toBe(false); expect(canMove(p, a)).toBe(true);
  const k = addNode(p, 'kick', 0, 0);
  expect(canMove(k.project, k.id)).toBe(false);
});
test('moveNode does not mutate', () => {
  const snap = JSON.stringify(p); moveNode(p, a, { to: 'out', index: 0 });
  expect(JSON.stringify(p)).toBe(snap);
});
test('moveNode refuses a move that would loop through a map', () => {
  const a = addNode(createProject(), 'glitch', 0, 0);
  let q = connectPicture(a.project, 'source', { to: a.id, index: 0 });
  const x = addNode(q, 'pixelate', 0, 0);
  q = connectPicture(x.project, 'source', { to: x.id, index: 0 });
  q = connectParam(q, a.id, { node: x.id, param: 'size' });           // x reads a as a map
  q = connectPicture(q, x.id, { to: 'out', index: 0 });               // source -> x -> out
  expect(moveNode(q, a.id, { to: 'out', index: 0 })).toBe(q);        // a would read x, which reads a
  expect(moveNode(q, a.id, { to: x.id, index: 0 }).nodes[x.id].inputs).toEqual([a.id]);   // source -> a -> x: fine
});
test('a project of 500 nodes takes no more, and still opens', () => {
  expect(MAX_NODES).toBe(500);
  let p = createProject();
  while (Object.keys(p.nodes).length < MAX_NODES) p = addNode(p, 'glitch', 0, 0).project;
  expect(Object.keys(p.nodes)).toHaveLength(500);
  expect(addNode(p, 'kick', 0, 0)).toEqual({ project: p, id: '' });
  expect(addNode(p, 'kick', 0, 0).project).toBe(p);
  expect(parseProject(serialise(p))).toEqual(p);
  const room = removeNode(p, 'n2');                                     // one fewer: room for one more
  expect(Object.keys(addNode(room, 'kick', 0, 0).project.nodes)).toHaveLength(500);
});

test('a wire into a slider at its maximum moves it down: the second mark is the min', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'ascii'); const k = addNode(a.project, 'kick', 0, 0);
  expect(connectParam(k.project, k.id, { node: a.id, param: 'green' }).nodes[a.id].params.green).toEqual({ start: 1, end: 0, from: k.id });
  const c = onWire(k.project, { to: 'out', index: 0 }, 'colour');
  expect(connectParam(c.project, k.id, { node: c.id, param: 'levels' }).nodes[c.id].params.levels).toEqual({ start: 32, end: 2, from: k.id });
});
test('setKeys refuses more than 256 keys', () => {
  const k = addNode(createProject(), 'keys', 0, 0);
  const keys = (n: number) => Array.from({ length: n }, (_, i) => ({ t: i / n, v: 0 }));
  expect(setKeys(k.project, k.id, keys(256)).nodes[k.id].keys).toHaveLength(256);
  expect(setKeys(k.project, k.id, keys(257))).toBe(k.project);
});
test('setPosition keeps a node within a million either way', () => {
  const p = createProject();
  expect(setPosition(p, 'out', 1e308, -1e308).nodes.out).toMatchObject({ x: 1e6, y: -1e6 });
  expect(setPosition(setPosition(p, 'out', 1e6, 0), 'out', 2e6, 0).nodes.out.x).toBe(1e6);
});
test('the result needs the video only while the video reaches out, by picture wire or map wire', () => {
  const p = createProject();
  expect(needsVideo(p)).toBe(true);
  const f = addNode(p, 'fill', 0, 0); const q = connectPicture(f.project, f.id, { to: 'out', index: 0 });
  expect(needsVideo(q)).toBe(false);
  const a = onWire(q, { to: 'out', index: 0 }, 'ascii');                       // fill -> ascii -> out
  expect(needsVideo(a.project)).toBe(false);
  expect(needsVideo(connectParam(a.project, 'source', { node: a.id, param: 'colour' }))).toBe(true);   // the video as a map
});
test('R6: addNode refuses an id the file could not read back', () => {
  const base = createProject();
  const big = { ...addNode(base, 'kick', 0, 0).project.nodes.n1, id: 'n999999999' };
  const p = { ...base, nodes: { ...base.nodes, n999999999: big } };
  expect(parseProject(serialise(p))).toEqual(p);
  expect(addNode(p, 'kick', 0, 0)).toEqual({ project: p, id: '' });   // n1000000000 would make the autosave unreadable
  expect(addNode(p, 'kick', 0, 0).project).toBe(p);
  expect(validId('n999999999')).toBe(true); expect(validId('n1000000000')).toBe(false);
});

test('addVar names a, then b, then the first letter free; refuses a ninth, a taken name, a word of the language, a node not code', () => {
  const c = addNode(createProject(), 'code', 0, 0);
  let p = addVar(c.project, c.id);
  expect(p.nodes[c.id]).toMatchObject({ vars: ['a'], params: { a: { start: 0, end: null, from: null } } });
  p = addVar(p, c.id);
  expect(p.nodes[c.id].vars).toEqual(['a', 'b']);
  for (const name of ['a', 'sin', 'pi', 'if', 'Kick', '']) expect(addVar(p, c.id, name), name).toBe(p);
  expect(addVar(removeVar(addVar(p, c.id, 'c'), c.id, 'b'), c.id).nodes[c.id].vars).toEqual(['a', 'c', 'b']);
  const k = addNode(p, 'kick', 0, 0);
  expect(addVar(k.project, k.id, 'x')).toBe(k.project);
  expect(addVar(p, 'ghost', 'x')).toBe(p);
  for (const name of ['kick', 'constructor', 'x', 'y', 'z', 'w']) p = addVar(p, c.id, name);
  expect(p.nodes[c.id].vars).toEqual(['a', 'b', 'kick', 'constructor', 'x', 'y', 'z', 'w']);
  expect(Object.keys(p.nodes[c.id].params)).toEqual(p.nodes[c.id].vars);
  expect(addVar(p, c.id)).toBe(p);
  expect(addVar(p, c.id, 'nine')).toBe(p);
});
test('renameVar keeps the value and the wire, and renames the whole name wherever the formula reads it', () => {
  const c = addNode(createProject(), 'code', 0, 0); const k = addNode(c.project, 'kick', 0, 0);
  const p = connectParam(setParam(setCode(addVar(k.project, c.id), c.id, 'a + sin(a * t) + abs(1)'), c.id, 'a', { start: 0.5 }), k.id, { node: c.id, param: 'a' });
  const r = renameVar(p, c.id, 'a', 'speed');
  expect(r.nodes[c.id]).toMatchObject({ vars: ['speed'], code: 'speed + sin(speed * t) + abs(1)', params: { speed: { start: 0.5, end: null, from: k.id } } });
  expect(Object.keys(r.nodes[c.id].params)).toEqual(['speed']);
  // whole names only, and in a formula still being typed
  expect(renameVar(setCode(p, c.id, 'a+a1+ba+A+a'), c.id, 'a', 'x').nodes[c.id].code).toBe('x+a1+ba+A+x');
  expect(renameVar(setCode(p, c.id, 'a # (a +'), c.id, 'a', 'x').nodes[c.id].code).toBe('x # (x +');
  // its place among the others is kept; a name taken, invalid or empty is refused, as is one the node does not have
  const two = addVar(p, c.id, 'b');
  expect(renameVar(two, c.id, 'a', 'z').nodes[c.id].vars).toEqual(['z', 'b']);
  for (const to of ['b', 'a', 'sin', 'not', '', 'Speed', '1x', 'thirteenchars']) expect(renameVar(two, c.id, 'a', to), to).toBe(two);
  expect(renameVar(two, c.id, 'nope', 'x')).toBe(two);
  expect(renameVar(two, k.id, 'decay', 'x')).toBe(two);
});
test('renameVar refuses a name the formula already reads, which the rename would merge with the variable', () => {
  const c = addNode(createProject(), 'code', 0, 0);
  const p = setCode(addVar(c.project, c.id), c.id, 'a + t');
  expect(renameVar(p, c.id, 'a', 't')).toBe(p);                                          // the built-in t
  expect(renameVar(p, c.id, 'a', 'speed').nodes[c.id].code).toBe('speed + t');
  const script = setCode(p, c.id, 'x = a * 2\nfor i in 1..3 { x += i }\nx');
  for (const to of ['x', 'i']) expect(renameVar(script, c.id, 'a', to), to).toBe(script);   // names the script sets
  const typing = setCode(p, c.id, 'a + y +');                                             // not compiling yet
  expect(renameVar(typing, c.id, 'a', 'y')).toBe(typing);
});
test('renameVar refuses a rename that would make the formula longer than MAX_CODE, which no file could hold', () => {
  const c = addNode(createProject(), 'code', 0, 0);
  const uses = (n: number) => setCode(addVar(c.project, c.id), c.id, Array(n).fill('a').join('+'));
  const probe = uses(400);                                                                // 799 characters
  expect(renameVar(probe, c.id, 'a', 'abcdefghijkl')).toBe(probe);                       // would be 5199
  expect(renameVar(uses(667), c.id, 'a', 'ab').nodes[c.id].code).toHaveLength(MAX_CODE);  // exactly full still fits
  const over = uses(668);
  expect(renameVar(over, c.id, 'a', 'ab')).toBe(over);
  const renamed = renameVar(uses(667), c.id, 'a', 'ab');
  expect(parseProject(serialise(renamed))).toEqual(renamed);
});
test('removeVar drops the variable, its value and its wire, and leaves the formula as written', () => {
  const c = addNode(createProject(), 'code', 0, 0); const k = addNode(c.project, 'kick', 0, 0);
  const p = connectParam(setCode(addVar(addVar(k.project, c.id), c.id), c.id, 'a * b'), k.id, { node: c.id, param: 'a' });
  const r = removeVar(p, c.id, 'a');
  expect(r.nodes[c.id]).toMatchObject({ vars: ['b'], params: { b: { start: 0, end: null, from: null } }, code: 'a * b' });
  expect(r.nodes[c.id].params).not.toHaveProperty('a');
  expect(r.nodes[k.id]).toBeDefined();
  expect(removeVar(r, c.id, 'a')).toBe(r);
  expect(removeVar(r, k.id, 'decay')).toBe(r);
});
test('plugVar adds a variable named after the number plugged in, wired from it', () => {
  const c = addNode(createProject(), 'code', 0, 0);
  const k1 = addNode(c.project, 'kick', 0, 0); const k2 = addNode(k1.project, 'kick', 0, 0); const b = addNode(k2.project, 'beatcount', 0, 0);
  const r1 = plugVar(b.project, k1.id, c.id);
  expect(r1.name).toBe('kick');
  expect(r1.project.nodes[c.id].params.kick).toEqual({ start: 0, end: null, from: k1.id });
  const r2 = plugVar(r1.project, k2.id, c.id);
  expect(r2.name).toBe('kick2');
  const r3 = plugVar(r2.project, b.id, c.id);
  expect(r3.name).toBe('beatno');
  expect(r3.project.nodes[c.id].vars).toEqual(['kick', 'kick2', 'beatno']);
  const rnd = addNode(r3.project, 'random', 0, 0);   // random is a function's name
  expect(plugVar(rnd.project, rnd.id, c.id).name).toBe('random2');
});
test('plugVar refuses a picture, a loop, a ninth variable and a node that is not code', () => {
  const c = addNode(createProject(), 'code', 0, 0); const k = addNode(c.project, 'kick', 0, 0); const g = addNode(k.project, 'glitch', 0, 0);
  const p = g.project;
  const refused = { project: p, name: '' };
  expect(plugVar(p, g.id, c.id)).toEqual(refused);
  expect(plugVar(p, 'source', c.id)).toEqual(refused);
  expect(plugVar(p, 'out', c.id)).toEqual(refused);
  expect(plugVar(p, 'ghost', c.id)).toEqual(refused);
  expect(plugVar(p, c.id, c.id)).toEqual(refused);                     // itself
  const c2 = addNode(p, 'code', 0, 0);
  const fed = plugVar(c2.project, c.id, c2.id);                         // c2 reads c
  expect(fed.name).toBe('code');
  expect(plugVar(fed.project, c2.id, c.id)).toEqual({ project: fed.project, name: '' });   // a loop
  let full = p;
  for (const name of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) full = addVar(full, c.id, name);
  expect(plugVar(full, k.id, c.id)).toEqual({ project: full, name: '' });
  expect(plugVar(p, k.id, g.id)).toEqual(refused);
  // a random node has a param named every: an every node plugged into it is still refused
  const r = addNode(p, 'random', 0, 0); const e = addNode(r.project, 'every', 0, 0);
  expect(plugVar(e.project, e.id, r.id)).toEqual({ project: e.project, name: '' });
});
test('a variable is a param like any other: set within -1000 to 1000, wired, unwired, and cleared when its number goes', () => {
  const c = addNode(createProject(), 'code', 0, 0); const k = addNode(c.project, 'kick', 0, 0);
  const p = addVar(k.project, c.id, 'x');
  expect(setParam(p, c.id, 'x', { start: 5000 }).nodes[c.id].params.x.start).toBe(1000);
  expect(setParam(p, c.id, 'x', { start: -2.5 }).nodes[c.id].params.x.start).toBe(-2.5);
  const wired = connectParam(p, k.id, { node: c.id, param: 'x' });
  expect(wired.nodes[c.id].params.x).toEqual({ start: 0, end: null, from: k.id });
  expect(disconnect(wired, { node: c.id, param: 'x' }).nodes[c.id].params.x.from).toBeNull();
  expect(removeNode(wired, k.id).nodes[c.id].params.x.from).toBeNull();
});

test('a new text node holds its template and no variables; setText keeps it to MAX_CODE, on text nodes only', () => {
  const r = addNode(createProject(), 'text', 0, 0); const c = addNode(r.project, 'code', 0, 0);
  const p = c.project;
  expect(p.nodes[r.id]).toMatchObject({ text: 'BPM {bpm}\nBAR {floor(bar) + 1}', vars: [], inputs: [] });
  expect(Object.keys(p.nodes[r.id].params)).toEqual(['size', 'x', 'y', 'hue', 'colour', 'type']);
  expect(p.nodes[c.id]).not.toHaveProperty('text');
  expect(setText(p, r.id, 'x'.repeat(MAX_CODE + 5)).nodes[r.id].text).toHaveLength(MAX_CODE);
  expect(setText(p, r.id, p.nodes[r.id].text!)).toBe(p);
  expect(setText(p, c.id, 'x')).toBe(p);
  expect(setText(p, 'ghost', 'x')).toBe(p);
});
test('a text node takes variables as a code node does, none named as one of its sliders, each a number used as it is', () => {
  const r = addNode(createProject(), 'text', 0, 0); const k = addNode(r.project, 'kick', 0, 0);
  let p = addVar(k.project, r.id);
  expect(p.nodes[r.id].vars).toEqual(['a']);
  for (const name of ['size', 'x', 'y', 'hue', 'colour', 'type']) expect(addVar(p, r.id, name), name).toBe(p);
  expect(renameVar(p, r.id, 'a', 'hue')).toBe(p);
  // a number wired in gets no second mark, as on a code node; a picture is refused
  p = connectParam(p, k.id, { node: r.id, param: 'a' });
  expect(p.nodes[r.id].params.a).toEqual({ start: 0, end: null, from: k.id });
  expect(connectParam(p, 'source', { node: r.id, param: 'a' })).toBe(p);
  // its sliders are a picture node's: a picture moves them, and a number gets a second mark
  expect(connectParam(p, 'source', { node: r.id, param: 'size' }).nodes[r.id].params.size).toEqual({ start: 28, end: 200, from: 'source' });
  expect(connectParam(p, k.id, { node: r.id, param: 'x' }).nodes[r.id].params.x).toEqual({ start: 0.06, end: 1, from: k.id });
  expect(plugVar(p, k.id, r.id).name).toBe('kick');
  expect(removeVar(p, r.id, 'a').nodes[r.id]).toMatchObject({ vars: [] });
  expect(removeVar(p, r.id, 'a').nodes[r.id].params).not.toHaveProperty('a');
});
test('renaming a text node\'s variable renames it in the holes only, and refuses a name a hole reads', () => {
  const r = addNode(createProject(), 'text', 0, 0);
  const p = setText(addVar(r.project, r.id, 'speed'), r.id, 'speed {speed:1} {speed2} {floor(speed)} {speed');
  expect(renameVar(p, r.id, 'speed', 'kmh').nodes[r.id].text).toBe('speed {kmh:1} {speed2} {floor(kmh)} {speed');
  const q = setText(p, r.id, 'bar {speed + bar}');
  expect(renameVar(q, r.id, 'speed', 'bar')).toBe(q);
  expect(renameVar(setText(p, r.id, 'kmh {speed}'), r.id, 'speed', 'kmh').nodes[r.id].text).toBe('kmh {kmh}');
  const full = setText(p, r.id, `${'x'.repeat(MAX_CODE - 7)}{speed}`);
  expect(renameVar(full, r.id, 'speed', 'speedy')).toBe(full);
});

test('setParamCode gives a slider a formula of its own in place of its wire, with a second mark on a picture node', () => {
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch'); const k = addNode(g.project, 'kick', 0, 0);
  const wired = connectParam(k.project, k.id, { node: g.id, param: 'amount' });
  const p = setParamCode(wired, g.id, 'amount', 'sin(t)');
  expect(p.nodes[g.id].params.amount).toEqual({ start: 0.5, end: 1, from: null, code: 'sin(t)' });   // unwired, marks kept
  expect(setParamCode(g.project, g.id, 'amount', 'kick').nodes[g.id].params.amount).toEqual({ start: 0.5, end: 1, from: null, code: 'kick' });
  expect(setParamCode(p, g.id, 'amount', 'sin(t)')).toBe(p);
  expect(setParamCode(p, g.id, 'amount', 'x'.repeat(MAX_CODE + 5)).nodes[g.id].params.amount.code).toHaveLength(MAX_CODE);
  // null, or an empty box, takes it away and leaves the marks; the field is gone, not undefined
  for (const gone of [null, '']) {
    const q = setParamCode(p, g.id, 'amount', gone);
    expect(q.nodes[g.id].params.amount).toStrictEqual({ start: 0.5, end: 1, from: null });
    expect(setParamCode(q, g.id, 'amount', gone)).toBe(q);
  }
  // the marks move as ever, and keep the formula
  expect(setParam(p, g.id, 'amount', { start: 0.1 }).nodes[g.id].params.amount).toEqual({ start: 0.1, end: 1, from: null, code: 'sin(t)' });
  // a number node's param keeps one mark
  const a = addNode(p, 'add', 0, 0);
  expect(setParamCode(a.project, a.id, 'b', 'beat').nodes[a.id].params.b).toEqual({ start: 0, end: null, from: null, code: 'beat' });
});
test('a map, a variable, an unknown param or node take no formula; a wire into a slider takes the formula\'s place', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'ascii'); const c = addNode(a.project, 'code', 0, 0);
  const r = addNode(addVar(c.project, c.id, 'x'), 'text', 0, 0); const k = addNode(addVar(r.project, r.id, 'speed'), 'kick', 0, 0);
  const p = k.project;
  expect(setParamCode(p, a.id, 'colour', 't')).toBe(p);        // a map
  expect(setParamCode(p, c.id, 'x', 't')).toBe(p);             // a code node's variable
  expect(setParamCode(p, r.id, 'speed', 't')).toBe(p);             // a text node's variable
  expect(setParamCode(p, a.id, 'nope', 't')).toBe(p);
  expect(setParamCode(p, a.id, 'constructor', 't')).toBe(p);
  expect(setParamCode(p, 'ghost', 'size', 't')).toBe(p);
  // a text node's own sliders, and the video's sound, take one
  expect(setParamCode(p, r.id, 'type', 'progress').nodes[r.id].params.type.code).toBe('progress');
  expect(setParamCode(p, 'source', 'sound', 'kick').nodes.source.params.sound.code).toBe('kick');
  // a number or a picture wired in removes the formula and keeps the marks
  const f = setParam(setParamCode(p, a.id, 'size', 'beat'), a.id, 'size', { end: 30 });
  expect(connectParam(f, k.id, { node: a.id, param: 'size' }).nodes[a.id].params.size).toStrictEqual({ start: 12, end: 30, from: k.id });
  expect(connectParam(f, 'source', { node: a.id, param: 'size' }).nodes[a.id].params.size).toStrictEqual({ start: 12, end: 30, from: 'source' });
  expect(disconnect(f, { node: a.id, param: 'size' })).toBe(f);   // a formula is no wire
});

// frames
test('a frame gets the next id from f1; a project with none has no frames key', () => {
  const p = createProject();
  expect(p).not.toHaveProperty('frames');
  const a = addFrame(p, 0, 16, 400, 300, 'grade');
  expect(a.id).toBe('f1');
  expect(a.project.frames).toEqual({ f1: { id: 'f1', name: 'grade', x: 0, y: 16, w: 400, h: 300 } });
  const b = addFrame(a.project, 10, 20, 200, 100);
  expect([b.id, b.project.frames!.f2.name]).toEqual(['f2', '']);
  expect(addFrame(removeFrame(b.project, 'f1'), 0, 0, 100, 100).id).toBe('f3');
  expect(removeFrame(removeFrame(b.project, 'f1'), 'f2')).not.toHaveProperty('frames');
  expect(removeFrame(p, 'f1')).toBe(p);
  expect(validFrameId('f1') && validFrameId('f123456789')).toBe(true);
  for (const id of ['f0', 'f01', 'f1234567890', 'n1', 'source', 'f', 'F1']) expect(validFrameId(id), id).toBe(false);
});
test('a frame is kept within its limits, refuses numbers that are not numbers, and a project holds at most 100', () => {
  const { project, id } = addFrame(createProject(), -2e6, 2e6, 5, 9999, 'x'.repeat(50));
  expect(project.frames![id]).toEqual({ id, name: 'x'.repeat(40), x: -MAX_XY, y: MAX_XY, w: 96, h: 8000 });
  const p = createProject();
  for (const bad of [[NaN, 0, 100, 100], [0, Infinity, 100, 100], [0, 0, NaN, 100], [0, 0, 100, -Infinity]]) {
    expect(addFrame(p, bad[0], bad[1], bad[2], bad[3])).toEqual({ project: p, id: '' });
  }
  let q = p;
  for (let i = 0; i < MAX_FRAMES; i++) q = addFrame(q, 0, 0, 100, 100).project;
  expect(Object.keys(q.frames!)).toHaveLength(100);
  expect(addFrame(q, 0, 0, 100, 100)).toEqual({ project: q, id: '' });
});
test('setFrame changes a name, place or size within the limits; an unknown frame, no change or a bad number changes nothing', () => {
  const { project: p, id } = addFrame(createProject(), 0, 0, 400, 300, 'grade');
  expect(setFrame(p, id, { name: '3D', x: 16, h: 200 }).frames![id]).toEqual({ id, name: '3D', x: 16, y: 0, w: 400, h: 200 });
  expect(setFrame(p, id, { name: 'y'.repeat(41), w: 1, y: -5e6 }).frames![id]).toEqual({ id, name: 'y'.repeat(40), x: 0, y: -MAX_XY, w: 96, h: 300 });
  expect(setFrame(p, id, { x: NaN, w: Infinity }).frames![id]).toEqual(p.frames![id]);
  expect(setFrame(p, id, { name: 'grade', x: 0 })).toBe(p);
  expect(setFrame(p, 'f9', { name: 'x' })).toBe(p);
  expect(setFrame(p, id, { name: '' }).frames![id].name).toBe('');
});
test('a frame holds the nodes whose card centre is inside it, wherever they were put', () => {
  // the video's card is 176 wide, so its centre is 88 across; out stands at 240. An edge on the centre counts.
  const p0 = createProject(), mid = cardHeight(p0.nodes.source) / 2;
  const { project: p, id } = addFrame(p0, -32, -48, 120, 48 + mid);
  expect(framed(p, id)).toEqual(['source']);
  expect(framed(setFrame(p, id, { w: 119 }), id)).toEqual([]);                     // the centre is 1 px outside
  expect(framed(setFrame(p, id, { h: 47 + mid }), id)).toEqual([]);
  expect(framed(setFrame(p, id, { w: 1000 }), id)).toEqual(['source', 'out']);
  expect(framed(setPosition(p, 'source', 500, 0), id)).toEqual([]);                 // moved out, it is out
  expect(framed(p, 'f9')).toEqual([]);
  expect(CARD_W).toBe(176);
});
test('moving a frame moves the nodes inside it by as much, and nothing else', () => {
  const k = addNode(createProject(), 'kick', 0, 400);
  const { project: p, id } = addFrame(k.project, -32, -48, 1000, 300, 'top row');
  const q = moveFrame(p, id, 68, -28);
  expect(q.frames![id]).toMatchObject({ x: 68, y: -28, w: 1000, h: 300 });
  expect([q.nodes.source, q.nodes.out, q.nodes[k.id]].map((n) => [n.x, n.y])).toEqual([[100, 20], [340, 20], [0, 400]]);
  expect(moveFrame(p, id, -32, -48)).toBe(p);
  expect(moveFrame(p, 'f9', 0, 0)).toBe(p);
  expect(moveFrame(p, id, NaN, 0)).toBe(p);
  // removing a frame leaves its nodes where they are
  expect(removeFrame(q, id).nodes).toBe(q.nodes);
});
