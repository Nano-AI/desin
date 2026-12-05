import { expect, test } from 'vitest';
import {
  addFrame, addNode, addVar, connectParam, createProject, disconnect, plugVar, setCode, setKeys, setParam, setParamCode, setText,
} from './graph';
import { numberValue } from './params';
import { parseProject, serialise } from './file';
import { onWire } from './fixtures';
import type { GraphNode, Project } from './types';

const BAD = "that file isn't a desin project";
const withNodes = (nodes: Record<string, unknown>, extra: object = {}) =>
  JSON.stringify({ ...createProject(), ...extra, nodes: { ...createProject().nodes, ...nodes } });
const glitch = (over: Partial<GraphNode> | Record<string, unknown> = {}) => ({
  id: 'n1', type: 'glitch', inputs: ['source'], params: { amount: { start: 0.5, end: null, from: null } }, x: 0, y: 0, ...over,
});
const kick = (over: Record<string, unknown> = {}) => ({ id: 'n2', type: 'kick', inputs: [], params: {}, x: 0, y: 0, ...over });
const add = (id: string, from: string | null) => ({ id, type: 'add', inputs: [], params: { a: { start: 0, end: null, from } }, x: 0, y: 0 });
const ascii = (colour: string | null) => ({
  id: 'n3', type: 'ascii', inputs: ['source'], params: { colour: { start: 0, end: null, from: colour } }, x: 0, y: 0,
});
const code = (over: Record<string, unknown> = {}) => ({ id: 'n7', type: 'code', inputs: [], params: {}, x: 0, y: 0, code: 'x', ...over });
const text = (over: Record<string, unknown> = {}) => ({ id: 'n8', type: 'text', inputs: [], params: {}, x: 0, y: 0, text: 'BPM {bpm}', vars: [], ...over });
// a code node saved before it had variables, with inputs a to d: a wired from the kick n2, b at 0, c at 0.5, d at 0
const oldCode = (formula: string, over: Record<string, { start: number; end: null; from: string | null }> = {}) => code({
  code: formula, params: {
    a: { start: 0, end: null, from: 'n2' }, b: { start: 0, end: null, from: null }, c: { start: 0.5, end: null, from: null },
    d: { start: 0, end: null, from: null }, ...over,
  },
});
// count add nodes, each wired from the next, so that following the wires from n1 goes count deep
const chain = (count: number) => withNodes(Object.fromEntries(Array.from({ length: count }, (_, i) => [`n${i + 1}`, add(`n${i + 1}`, i < count - 1 ? `n${i + 2}` : null)])));

test('a project survives a round trip', () => {
  expect(parseProject(serialise(createProject()))).toEqual(createProject());
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch');
  const k = addNode(g.project, 'kick', 10, 20);
  const c = addNode(connectParam(k.project, k.id, { node: g.id, param: 'amount' }), 'code', 30, 40);
  const named = addVar(addVar(c.project, c.id, 'speed'), c.id, 'constructor');
  const ks = addNode(setCode(named, c.id, 'sin(t) * speed + constructor'), 'keys', 50, 60);
  const p = connectParam(setKeys(ks.project, ks.id, [{ t: 0.25, v: 0.5 }]), ks.id, { node: c.id, param: 'speed' });
  expect(p.nodes[c.id]).toMatchObject({ vars: ['speed', 'constructor'], params: { speed: { from: ks.id } } });
  expect(parseProject(serialise(p))).toEqual(p);
});
test("a file from before the video's sound slider opens with it at 0, silent as before", () => {
  const old = withNodes({ source: { ...createProject().nodes.source, params: {} } });
  expect(parseProject(old).nodes.source.params.sound).toEqual({ start: 0, end: null, from: null });
});
test('a project with pictures wired into a slider and into a map survives a round trip', () => {
  const a = onWire(createProject(), { to: 'out', index: 0 }, 'ascii');
  const n = addNode(a.project, 'noise', 10, 20); const g = addNode(n.project, 'gradient', 30, 40);
  const p = connectParam(connectParam(g.project, n.id, { node: a.id, param: 'size' }), g.id, { node: a.id, param: 'colour' });
  expect(parseProject(serialise(p))).toEqual(p);
  expect(parseProject(withNodes({ n1: glitch({ params: { amount: { start: 0.5, end: null, from: 'source' } } }) })).nodes.n1.params.amount.from).toBe('source');
});
test('a project using the nine newer effects, with maps wired into displace and palette, survives a round trip', () => {
  let p = createProject();
  const ids: Record<string, string> = {};
  for (const type of ['displace', 'blur', 'edge', 'halftone', 'dither', 'wave', 'move', 'vhs', 'palette'] as const) {
    const r = onWire(p, { to: 'out', index: 0 }, type);
    p = r.project; ids[type] = r.id;
  }
  const n = addNode(p, 'noise', 10, 20); const g = addNode(n.project, 'gradient', 30, 40);
  p = connectParam(connectParam(g.project, n.id, { node: ids.displace, param: 'by' }), g.id, { node: ids.palette, param: 'colours' });
  expect(p.nodes[ids.displace].params.by.from).toBe(n.id); expect(p.nodes[ids.palette].params.colours.from).toBe(g.id);
  expect(parseProject(serialise(p))).toEqual(p);
});
test('a project using value, count, total and normalize survives a round trip', () => {
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch');
  let p = g.project;
  const ids: Record<string, string> = {};
  for (const type of ['value', 'kick', 'count', 'total', 'normalize'] as const) {
    const r = addNode(p, type, 0, 0);
    p = r.project; ids[type] = r.id;
  }
  p = connectParam(connectParam(p, ids.kick, { node: ids.count, param: 'a' }), ids.value, { node: ids.total, param: 'a' });
  p = connectParam(connectParam(p, ids.total, { node: ids.normalize, param: 'a' }), ids.normalize, { node: g.id, param: 'amount' });
  p = setParam(setParam(p, ids.value, 'value', { start: 2 }), ids.total, 'rate', { start: 0.5 });
  expect(p.nodes[ids.total].params).toEqual({ a: { start: 0, end: null, from: ids.value }, rate: { start: 0.5, end: null, from: null } });
  expect(parseProject(serialise(p))).toEqual(p);
});
test('a project using exposure, with numbers wired into both its sliders, survives a round trip', () => {
  const e = onWire(createProject(), { to: 'out', index: 0 }, 'exposure');
  const k = addNode(e.project, 'kick', 0, 0); const v = addNode(k.project, 'value', 0, 0);
  const p = connectParam(connectParam(setParam(v.project, e.id, 'brightness', { start: -0.5 }), k.id, { node: e.id, param: 'brightness' }),
    v.id, { node: e.id, param: 'contrast' });
  expect(p.nodes[e.id].params).toEqual({ brightness: { start: -0.5, end: 1, from: k.id }, contrast: { start: 1, end: 2, from: v.id } });
  expect(parseProject(serialise(p))).toEqual(p);
});
test('a file of 500 nodes opens', () => {
  expect(Object.keys(parseProject(chain(498)).nodes)).toHaveLength(500);
});
test('a null input is accepted', () => {
  const p = disconnect(createProject(), { to: 'out', index: 0 });
  expect(parseProject(serialise(p)).nodes.out.inputs).toEqual([null]);
});

test.each([
  ['not json', '{nope'],
  ['version 1', JSON.stringify({ ...createProject(), version: 1 })],
  ['no out', JSON.stringify({ ...createProject(), nodes: { source: createProject().nodes.source } })],
  ['unknown type', withNodes({ n6: { id: 'n6', type: 'laser', inputs: [], params: {}, x: 0, y: 0 } })],
  ['an inherited name as a type', withNodes({ n6: { id: 'n6', type: 'constructor', inputs: [], params: {}, x: 0, y: 0 } })],
  ['dangling input', withNodes({ out: { ...createProject().nodes.out, inputs: ['ghost'] } })],
  ['an input naming an inherited name', withNodes({ out: { ...createProject().nodes.out, inputs: ['constructor'] } })],
  ['a node called __proto__', withNodes({ PROTO: glitch({ id: '__proto__' }) }).replace('"PROTO"', '"__proto__"')],
  ['bad number', JSON.stringify({ ...createProject(), bpm: null })],
  ['not an object', '5'],
  ['too many inputs', withNodes({ n1: glitch({ inputs: ['source', 'source'] }) })],
  ['too few inputs', withNodes({ out: { ...createProject().nodes.out, inputs: [] } })],
  ['source with an input', withNodes({ source: { ...createProject().nodes.source, inputs: ['out'] } })],
  ['bad param number', withNodes({ n1: glitch({ params: { amount: { start: null, end: null, from: null } } }) })],
  ['bad end number', withNodes({ n1: glitch({ params: { amount: { start: 0.5, end: 'x', from: null } } }) })],
  ['a picture wired into a number node', withNodes({ n2: kick({ params: { decay: { start: 0.25, end: null, from: 'source' } } }) })],
  ['a number wired into a map', withNodes({ n2: kick(), n3: ascii('n2') })],
  ['a loop through a slider wire', withNodes({ n4: glitch({ id: 'n4', inputs: ['n5'] }), n5: glitch({ id: 'n5', params: { amount: { start: 0.5, end: null, from: 'n4' } } }) })],
  ['a picture wired into its own slider', withNodes({ n1: glitch({ params: { amount: { start: 0.5, end: null, from: 'n1' } } }) })],
  ['an input naming out', withNodes({ n1: glitch({ inputs: ['out'] }) })],
  ['a from naming out', withNodes({ n3: ascii('out') })],
  ['more than 500 nodes (deep enough to overflow the stack)', chain(10000)],
  ['from naming nothing', withNodes({ n1: glitch({ params: { amount: { start: 0.5, end: null, from: 'ghost' } } }) })],
  ['picture input naming a number node', withNodes({ n2: kick(), out: { ...createProject().nodes.out, inputs: ['n2'] } })],
  ['picture loop', withNodes({ n4: glitch({ id: 'n4', inputs: ['n5'] }), n5: glitch({ id: 'n5', inputs: ['n4'] }) })],
  ['number loop', withNodes({ n4: add('n4', 'n5'), n5: add('n5', 'n4') })],
  ['a number wired into itself', withNodes({ n4: add('n4', 'n4') })],
  ['code on a non-code node', withNodes({ n1: glitch({ code: 'a' }) })],
  ['code too long', withNodes({ n7: { id: 'n7', type: 'code', inputs: [], params: {}, x: 0, y: 0, code: 'a'.repeat(2001) } })],
  ['vars naming __proto__', withNodes({ n7: code({ vars: ['__proto__'] }) })],
  ['vars naming a function', withNodes({ n7: code({ vars: ['sin'] }) })],
  ['vars with a name twice', withNodes({ n7: code({ vars: ['x', 'x'] }) })],
  ['nine vars', withNodes({ n7: code({ vars: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] }) })],
  ['vars that is not a list', withNodes({ n7: code({ vars: 'a' }) })],
  ['a var that is not a string', withNodes({ n7: code({ vars: [['a']] }) })],
  ['vars on a node that is not code', withNodes({ n1: glitch({ vars: [] }) })],
  ['a code node with vars and a wire into nothing it has', withNodes({ n7: code({ vars: ['x'], params: { x: { start: 0, end: null, from: 'ghost' } } }) })],
  ['text on a node that is not text', withNodes({ n1: glitch({ text: 'a' }) })],
  ['text on a code node', withNodes({ n7: code({ text: 'a' }) })],
  ['a text node with no text', withNodes({ n8: text({ text: undefined }) })],
  ['text too long', withNodes({ n8: text({ text: 'a'.repeat(2001) }) })],
  ['text that is not a string', withNodes({ n8: text({ text: ['a'] }) })],
  ['a text node\'s var named as its slider', withNodes({ n8: text({ vars: ['size'] }) })],
  ['a text node\'s var naming a function', withNodes({ n8: text({ vars: ['sin'] }) })],
  ['a picture wired into a text node\'s var', withNodes({ n8: text({ vars: ['a'], params: { a: { start: 0, end: null, from: 'source' } } }) })],
  ['code that is not a string', withNodes({ n7: { id: 'n7', type: 'code', inputs: [], params: {}, x: 0, y: 0, code: 5 } })],
  ['keys on a non-keys node', withNodes({ n2: kick({ keys: [] }) })],
  ['keys that are not finite', withNodes({ n8: { id: 'n8', type: 'keys', inputs: [], params: {}, x: 0, y: 0, keys: [{ t: 0, v: null }] } })],
  ['keys that are not a list', withNodes({ n8: { id: 'n8', type: 'keys', inputs: [], params: {}, x: 0, y: 0, keys: {} } })],
  ['a position that is not a number', withNodes({ n1: glitch({ x: 'left' }) })],
  ['a missing position', withNodes({ n1: glitch({ y: undefined }) })],
  ['duration below 0.1', JSON.stringify({ ...createProject(), duration: 0.05 })],
  ['duration above 600', JSON.stringify({ ...createProject(), duration: 601 })],
  ['bpm below 40', JSON.stringify({ ...createProject(), bpm: 39 })],
  ['bpm above 240', JSON.stringify({ ...createProject(), bpm: 241 })],
  ['a formula on a map', withNodes({ n3: { ...ascii(null), params: { colour: { start: 0, end: null, from: null, code: 't' } } } })],
  ['a formula on a code node\'s variable', withNodes({ n7: code({ vars: ['x'], params: { x: { start: 0, end: null, from: null, code: 't' } } }) })],
  ['a formula on a text node\'s variable', withNodes({ n8: text({ vars: ['speed'], params: { speed: { start: 0, end: null, from: null, code: 't' } } }) })],
  ['a formula on a wired slider', withNodes({ n2: kick(), n1: glitch({ params: { amount: { start: 0.5, end: 1, from: 'n2', code: 't' } } }) })],
  ['an empty formula', withNodes({ n1: glitch({ params: { amount: { start: 0.5, end: 1, from: null, code: '' } } }) })],
  ['a formula too long', withNodes({ n1: glitch({ params: { amount: { start: 0.5, end: 1, from: null, code: 't'.repeat(2001) } } }) })],
  ['a formula that is not text', withNodes({ n1: glitch({ params: { amount: { start: 0.5, end: 1, from: null, code: 5 } } }) })],
  ['a formula that is null', withNodes({ n1: glitch({ params: { amount: { start: 0.5, end: 1, from: null, code: null } } }) })],
])('rejects %s', (_, text) => {
  expect(() => parseProject(text)).toThrow(BAD);
});

test('missing params are filled, unknown params dropped, extra fields ignored', () => {
  const text = withNodes({ n1: glitch({ params: { bogus: { start: 1, end: null, from: null } } }), }, { extra: 1 });
  const p = parseProject(text) as Project;
  expect(p.nodes.n1.params).toEqual({ amount: { start: 0.5, end: null, from: null } });
  expect(p).not.toHaveProperty('extra');
});
test('a glow saved before it had a threshold opens with the default threshold', () => {
  const glow = { id: 'n9', type: 'glow', inputs: ['source'], x: 0, y: 0,
    params: { amount: { start: 0.5, end: null, from: null }, size: { start: 6, end: null, from: null } } };
  expect(parseProject(withNodes({ n9: glow })).nodes.n9.params).toEqual({
    amount: { start: 0.5, end: null, from: null }, size: { start: 6, end: null, from: null }, threshold: { start: 0.3, end: null, from: null },
  });
});
test('start and end are clamped to the registry range', () => {
  const k = kick({ params: { decay: { start: 0, end: 99, from: null } } });
  const p = parseProject(withNodes({ n2: k, n1: glitch({ params: { amount: { start: 0.5, end: null, from: 'n2' } } }) }));
  expect(p.nodes.n2.params.decay).toEqual({ start: 0.05, end: 2, from: null });
  expect(p.nodes.n1.params.amount.from).toBe('n2');
});
test('keys are clamped and sorted on the way in', () => {
  const q = { id: 'n8', type: 'keys', inputs: [], params: {}, x: 0, y: 0, keys: [{ t: 2, v: 0.5 }, { t: -1, v: 7, extra: 1 }] };
  expect(parseProject(withNodes({ n8: q })).nodes.n8.keys).toEqual([{ t: 0, v: 1 }, { t: 1, v: 0.5 }]);
});
test.each([
  ['firstBeat past one beat', { bpm: 60, firstBeat: 5 }, 'firstBeat', 1],
  ['firstBeat below 0', { firstBeat: -1 }, 'firstBeat', 0],
  ['songOffset below 0', { songOffset: -3 }, 'songOffset', 0],
] as const)('clamps %s', (_, over, key, want) => {
  expect(parseProject(JSON.stringify({ ...createProject(), ...over }))[key]).toBe(want);
});

test('a wired slider saved with no second mark gets one: the max, or the min when it starts at the max', () => {
  const a = { id: 'n3', type: 'ascii', inputs: ['source'], x: 0, y: 0,
    params: { size: { start: 12, end: null, from: 'n2' }, green: { start: 1, end: null, from: 'n2' }, colour: { start: 0, end: 0, from: 'source' } } };
  const p = parseProject(withNodes({ n2: kick(), n3: a }));
  expect(p.nodes.n3.params.size).toEqual({ start: 12, end: 48, from: 'n2' });
  expect(p.nodes.n3.params.green).toEqual({ start: 1, end: 0, from: 'n2' });
  expect(p.nodes.n3.params.colour).toEqual({ start: 0, end: null, from: 'source' });   // a map keeps no marks
  expect(parseProject(withNodes({ n1: glitch() })).nodes.n1.params.amount.end).toBeNull();   // unwired: left alone
});
test('songOffset is kept under a day', () => {
  expect(parseProject(JSON.stringify({ ...createProject(), songOffset: 1e17 })).songOffset).toBe(86400);
});
test('positions are kept within a million either way', () => {
  const p = parseProject(withNodes({ n1: glitch({ x: 1e308, y: -1e308 }) }));
  expect([p.nodes.n1.x, p.nodes.n1.y]).toEqual([1e6, -1e6]);
});
test('node ids are source, out, or n and up to nine digits', () => {
  expect(parseProject(withNodes({ n999999999: glitch({ id: 'n999999999' }) })).nodes.n999999999.type).toBe('glitch');
  for (const id of ['g', 'n0', 'n01', 'n1234567890', 'n9007199254740992', 'n1x', 'N1']) {
    expect(() => parseProject(withNodes({ [id]: glitch({ id }) })), id).toThrow(BAD);
  }
});
test('a keys node holds at most 256 keys', () => {
  const keys = (n: number) => ({ id: 'n8', type: 'keys', inputs: [], params: {}, x: 0, y: 0, keys: Array.from({ length: n }, (_, i) => ({ t: i / n, v: 0 })) });
  expect(parseProject(withNodes({ n8: keys(256) })).nodes.n8.keys).toHaveLength(256);
  expect(() => parseProject(withNodes({ n8: keys(257) }))).toThrow(BAD);
});

test('a code node saved with inputs a to d keeps those its formula reads, those wired and those set, and gives the same values', () => {
  const p = parseProject(withNodes({ n2: kick(), n7: oldCode('a * 2 + c') }));
  expect(p.nodes.n7.vars).toEqual(['a', 'c']);
  expect(p.nodes.n7.params).toEqual({ a: { start: 0, end: null, from: 'n2' }, c: { start: 0.5, end: null, from: null } });
  const T = { bpm: 120, firstBeat: 0, songOffset: 0, hits: { kick: [1, 2.5], snare: [], hat: [] } };
  // what the formula gave before: twice the kick, plus 0.5
  for (const t of [0.5, 1.2, 2.6]) expect(numberValue(p, 'n7', t, T), `${t} s`).toBeCloseTo(2 * numberValue(p, 'n2', t, T) + 0.5);
  expect(numberValue(p, 'n7', 1.2, T)).toBeCloseTo(2 * Math.exp(-0.2 / 0.25) + 0.5);
  // in the order a to d, whichever rule keeps each; a formula that does not compile reads nothing
  expect(parseProject(withNodes({ n2: kick(), n7: oldCode('d', { a: { start: 0, end: null, from: null }, b: { start: 0, end: null, from: 'n2' } }) }))
    .nodes.n7.vars).toEqual(['b', 'c', 'd']);
  expect(parseProject(withNodes({ n2: kick(), n7: oldCode('b +') })).nodes.n7.vars).toEqual(['a', 'c']);
  expect(parseProject(withNodes({ n7: code({ code: 'sin(t)' }) })).nodes.n7).toMatchObject({ vars: [], params: {} });
});
test('a code node keeps the params its vars name, filling those missing and dropping the rest', () => {
  const p = parseProject(withNodes({ n7: code({ vars: ['x', 'y'], params: { x: { start: 5000 }, z: { start: 1, end: null, from: null } } }) }));
  expect(p.nodes.n7.vars).toEqual(['x', 'y']);
  expect(p.nodes.n7.params).toEqual({ x: { start: 1000, end: null, from: null }, y: { start: 0, end: null, from: null } });
});
test('where the desktop app found the video and the song survives a round trip', () => {
  const p: Project = { ...createProject(), media: { source: 'rose.mp4', song: 'beat.wav', sourcePath: '/Users/me/rose.mp4', songPath: '/Users/me/beat.wav' } };
  expect(parseProject(serialise(p))).toEqual(p);
});
test('a media path longer than 4096 characters, or not text, is dropped and the project still opens', () => {
  const media = (sourcePath: unknown, songPath: unknown) =>
    parseProject(JSON.stringify({ ...createProject(), media: { source: 'a.mp4', song: null, sourcePath, songPath } })).media;
  expect(media(`/${'a'.repeat(4095)}`, 5)).toStrictEqual({ source: 'a.mp4', song: null, sourcePath: `/${'a'.repeat(4095)}` });
  expect(media(`/${'a'.repeat(4096)}`, ['/b.wav'])).toStrictEqual({ source: 'a.mp4', song: null });
  expect(media(null, { path: '/b.wav' })).toStrictEqual({ source: 'a.mp4', song: null });
});
test('a video or song name longer than 255 characters is refused like any other malformed file', () => {
  const open = (source: string | null, song: string | null) => JSON.stringify({ ...createProject(), media: { source, song } });
  const most = `${'a'.repeat(251)}.mp4`;
  expect(parseProject(open(most, most)).media).toEqual({ source: most, song: most });
  expect(() => parseProject(open(`a${most}`, null))).toThrow("that file isn't a desin project");
  expect(() => parseProject(open(null, `a${most}`))).toThrow("that file isn't a desin project");
});

test('a project with a text node, its template and a number wired into its variable, survives a round trip', () => {
  const r = addNode(createProject(), 'text', 0, 0); const k = addNode(r.project, 'kick', 0, 0);
  const p = connectParam(setText(plugVar(k.project, k.id, r.id).project, r.id, 'HIT {kick:2}\n{bar} {'), k.id, { node: r.id, param: 'y' });
  expect(p.nodes[r.id]).toMatchObject({ vars: ['kick'], params: { kick: { from: k.id, end: null }, y: { from: k.id, end: 1 } } });
  expect(parseProject(serialise(p))).toEqual(p);
  expect(parseProject(serialise(setText(p, r.id, 'a'.repeat(2000)))).nodes[r.id].text).toHaveLength(2000);
  // a text node's missing vars are none, its missing sliders their defaults; a wired variable saved with no mark keeps none
  expect(parseProject(withNodes({ n8: text({ vars: undefined }) })).nodes.n8).toMatchObject({ text: 'BPM {bpm}', vars: [],
    params: { size: { start: 28, end: null, from: null }, type: { start: 1, end: null, from: null } } });
  const wired = parseProject(withNodes({ n2: kick(), n8: text({ vars: ['speed'], params: { speed: { start: 2, end: null, from: 'n2' } } }) }));
  expect(wired.nodes.n8.params.speed).toEqual({ start: 2, end: null, from: 'n2' });
});

test('sliders with formulas of their own survive a round trip; a formula saved with no second mark gets one', () => {
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch');
  const a = addNode(g.project, 'add', 10, 20); const r = addNode(a.project, 'text', 30, 40);
  let p = setParamCode(setParamCode(r.project, g.id, 'amount', 'within(bar, 4, 8)\n* kick'), a.id, 'b', 'beat');
  p = setParamCode(setParam(p, r.id, 'type', { end: 0.5 }), r.id, 'type', 'x = progress * 2; min(x, 1)');
  p = setParamCode(p, 'source', 'sound', 't'.repeat(2000));
  expect(p.nodes[g.id].params.amount).toEqual({ start: 0.5, end: 1, from: null, code: 'within(bar, 4, 8)\n* kick' });
  expect(parseProject(serialise(p))).toEqual(p);
  const saved = parseProject(withNodes({ n1: glitch({ params: { amount: { start: 0.5, end: null, from: null, code: 'kick' } } }) }));
  expect(saved.nodes.n1.params.amount).toEqual({ start: 0.5, end: 1, from: null, code: 'kick' });
  // a formula that does not compile, or has a loop, is still the person's text: it is kept, and the slider rests at its first mark
  expect(parseProject(withNodes({ n1: glitch({ params: { amount: { start: 0.5, end: 1, from: null, code: 'for i in 1..2 {' } } }) })).nodes.n1.params.amount.code)
    .toBe('for i in 1..2 {');
});
test('a project without formulas is saved exactly as before: no param holds a code field', () => {
  const g = onWire(createProject(), { to: 'out', index: 0 }, 'glitch'); const k = addNode(g.project, 'kick', 0, 0);
  const text = serialise(setParam(connectParam(k.project, k.id, { node: g.id, param: 'amount' }), g.id, 'amount', { start: 0.1 }));
  const p = parseProject(text);
  expect(serialise(p)).toBe(text);
  expect(Object.values(p.nodes).flatMap((n) => Object.values(n.params)).filter((v) => 'code' in v)).toEqual([]);
});

// frames
const frame = (over: Record<string, unknown> = {}) => ({ id: 'f1', name: 'grade', x: 0, y: 0, w: 400, h: 300, ...over });
test('frames survive a round trip; a project without frames is saved exactly as before, with no frames key', () => {
  const p = addFrame(addFrame(createProject(), -32, -48, 400, 300, 'grade').project, 500, 0, 96, 8000, '').project;
  expect(parseProject(serialise(p))).toEqual(p);
  const old = serialise(createProject());
  expect(old).not.toContain('frames');
  expect(serialise(parseProject(old))).toBe(old);
  expect(parseProject(withNodes({}, { frames: {} }))).not.toHaveProperty('frames');
});
test('a frame out of bounds is kept inside them, as a node is', () => {
  const p = parseProject(withNodes({}, { frames: { f1: frame({ x: -2e6, y: 2e6, w: 1, h: 1e5 }) } }));
  expect(p.frames).toEqual({ f1: { id: 'f1', name: 'grade', x: -1e6, y: 1e6, w: 96, h: 8000 } });
});
test('a bad frame refuses the file', () => {
  const many = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`f${i + 1}`, frame({ id: `f${i + 1}` })]));
  for (const frames of [[], 'x', { f1: 'x' }, { n1: frame({ id: 'n1' }) }, { f0: frame({ id: 'f0' }) }, { f1: frame({ id: 'f2' }) },
    { f1: frame({ name: 3 }) }, { f1: frame({ name: 'x'.repeat(41) }) }, { f1: frame({ x: null }) }, { f1: frame({ w: '400' }) },
    { f1: frame({ h: undefined }) }, many]) {
    expect(() => parseProject(withNodes({}, { frames })), JSON.stringify(frames).slice(0, 60)).toThrow(BAD);
  }
  expect(parseProject(withNodes({}, { frames: { f1: frame({ name: 'x'.repeat(40) }) } })).frames!.f1.name).toHaveLength(40);
});
