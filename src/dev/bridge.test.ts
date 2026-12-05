import { beforeEach, expect, test, vi } from 'vitest';
import { frameAround } from '../model/layout';
import * as actions from '../ui/actions';
import { history, store } from '../ui/store';
import { runOps, type Op } from './bridge';

// as src/ui/actions.test.ts: a fresh store, and a fetch that never answers, so a demo asked for changes nothing
beforeEach(() => { store.reset(); vi.unstubAllGlobals(); vi.stubGlobal('fetch', () => new Promise(() => {})); });
const nodes = () => store.get().project.nodes;

test('a small edit: a formula with a named input, a drive wire, a text node, a mix into out; one undo step', () => {
  const before = store.get().project;
  const ops: Op[] = [
    { op: 'add', as: 'k', type: 'kick' },
    { op: 'add', as: 'drop', type: 'code', formula: 'within(bar, 2, 4) * hit', vars: { hit: 'k' } },
    { op: 'add', as: 'glow', type: 'glow', sliders: { size: 30 } },
    { op: 'wire', from: 'source', to: 'glow' },
    { op: 'drive', from: 'drop', node: 'glow', slider: 'amount', start: 0.1, end: 0.9 },
    { op: 'add', as: 'words', type: 'text', text: 'BAR {floor(bar) + 1}\nHIT {hit:2}', vars: { hit: 'k' }, sliders: { size: 40 } },
    { op: 'add', as: 'm', type: 'mix', sliders: { mode: 1, amount: 1 } },
    { op: 'wire', from: 'glow', to: 'm', input: 0 },
    { op: 'wire', from: 'words', to: 'm', input: 1 },
    { op: 'wire', from: 'm', to: 'out' },
  ];
  const r = runOps(actions, ops, {});
  expect(r).toMatchObject({ applied: ops.length, error: null });
  const id = r.aliases;
  expect(Object.keys(id)).toEqual(['k', 'drop', 'glow', 'words', 'm']);
  expect(nodes()[id.drop]).toMatchObject({ type: 'code', code: 'within(bar, 2, 4) * hit', vars: ['hit'], params: { hit: { from: id.k } } });
  expect(nodes()[id.glow]).toMatchObject({ inputs: ['source'], params: { amount: { start: 0.1, end: 0.9, from: id.drop }, size: { start: 30 } } });
  expect(nodes()[id.words]).toMatchObject({ text: 'BAR {floor(bar) + 1}\nHIT {hit:2}', vars: ['hit'], params: { hit: { from: id.k }, size: { start: 40 } } });
  expect(nodes()[id.m]).toMatchObject({ inputs: [id.glow, id.words], params: { mode: { start: 1 } } });
  expect(nodes().out.inputs).toEqual([id.m]);
  expect(history.undo).toEqual([before]);   // the whole call is one step back
  actions.undo();
  expect(store.get().project).toEqual(before);
});

test('a bad op stops the run, says why, and keeps the ops before it', () => {
  const r = runOps(actions, [
    { op: 'add', as: 'g', type: 'glow' },
    { op: 'wire', from: 'source', to: 'g' },
    { op: 'set', node: 'g', sliders: { amount: 5 } },
    { op: 'add', as: 'never', type: 'crt' },
  ], {});
  expect(r.applied).toBe(2);
  expect(r.error).toBe('amount must be from 0 to 1, not 5');
  expect(r.aliases).toEqual({ g: expect.any(String) });
  expect(nodes()[r.aliases.g].inputs).toEqual(['source']);
  expect(Object.values(nodes()).some((n) => n.type === 'crt')).toBe(false);
});

test('unknown types, sliders, inputs and refs are refused with what there is', () => {
  const one = (op: Op, aliases = {}) => runOps(actions, [op], aliases).error;
  expect(one({ op: 'add', type: 'sparkles' })).toMatch(/^unknown node type 'sparkles'; valid: .*\bglow\b.*\btext\b/);
  expect(one({ op: 'add', type: 'out' })).toMatch(/^unknown node type 'out'/);
  expect(one({ op: 'add', type: 'glow', sliders: { glitter: 1 } })).toBe('a glow has no slider \'glitter\'; its sliders: amount 0..1, size 0..80, threshold 0..1');
  const g = runOps(actions, [{ op: 'add', as: 'g', type: 'glow' }], {}).aliases;
  expect(one({ op: 'wire', from: 'source', to: 'g', input: 1 }, g)).toMatch(/has picture input 0, not 1$/);
  expect(one({ op: 'drive', from: 'source', node: 'g', slider: 'nope' }, g)).toMatch(/has no slider 'nope'; its sliders: amount/);
  expect(one({ op: 'wire', from: 'nowhere', to: 'out' }, g)).toBe("unknown ref 'nowhere': not an alias (g) nor a node id");
  expect(one({ op: 'add', type: 'code', formula: 'sin(' })).toMatch(/^formula: /);
  expect(one({ op: 'add', type: 'text', text: 'X {nope}' })).toBe('text hole {nope}: unknown name');
  expect(one({ op: 'add', type: 'code', vars: { sin: 'g' } })).toMatch(/^'sin' can't name a variable/);
  expect(one({ op: 'add', type: 'code', vars: { a: 'g' } }, g)).toMatch(/is a picture; a variable takes a number node$/);
  expect(one({ op: 'wire', from: 'g', to: 'g' }, g)).toMatch(/would make a loop$/);
});

test('aliases carry over between calls, cannot be taken twice, and go with their node', () => {
  const first = runOps(actions, [{ op: 'add', as: 'b', type: 'beat' }, { op: 'add', as: 'v', type: 'vhs' }], {});
  const second = runOps(actions, [
    { op: 'wire', from: 'source', to: 'v' },
    { op: 'drive', from: 'b', node: 'v', slider: 'amount' },
    { op: 'wire', from: 'v', to: 'out' },
  ], first.aliases);
  expect(second.error).toBeNull();
  expect(nodes()[first.aliases.v].params.amount).toMatchObject({ from: first.aliases.b, end: 1 });   // the wire's own second mark
  expect(runOps(actions, [{ op: 'add', as: 'v', type: 'crt' }], second.aliases).error).toMatch(/^the alias 'v' already names n\d+/);
  const third = runOps(actions, [{ op: 'remove', node: 'v' }], second.aliases);
  expect(third.aliases).toEqual({ b: first.aliases.b });
  expect(nodes().out.inputs).toEqual(['source']);   // a removed one-input effect is bridged
});

test('drive puts a formula of its own into a slider in place of a wire, as one undo step with the rest', () => {
  const before = store.get().project;
  const r = runOps(actions, [
    { op: 'add', as: 'k', type: 'kick' }, { op: 'add', as: 'g', type: 'glow' }, { op: 'add', as: 'a', type: 'add' },
    { op: 'drive', from: 'k', node: 'g', slider: 'amount' },
    { op: 'drive', formula: 'within(bar, 4, 8) * kick', node: 'g', slider: 'amount', start: 0.1, end: 0.9 },
    { op: 'drive', formula: 'beat', node: 'a', slider: 'a' },
  ], {});
  expect(r.error).toBeNull();
  const id = r.aliases;
  expect(nodes()[id.g].params.amount).toEqual({ start: 0.1, end: 0.9, from: null, code: 'within(bar, 4, 8) * kick' });
  expect(nodes()[id.a].params.a).toEqual({ start: 0, end: null, from: null, code: 'beat' });
  expect(history.undo).toEqual([before]);
  // a wire takes the formula's place again
  expect(runOps(actions, [{ op: 'drive', from: 'k', node: 'g', slider: 'amount' }], id).error).toBeNull();
  expect(nodes()[id.g].params.amount).toStrictEqual({ start: 0.1, end: 0.9, from: id.k });
});

test('a formula that does not work, a loop, a map and a variable are refused for drive', () => {
  const id = runOps(actions, [
    { op: 'add', as: 'k', type: 'kick' }, { op: 'add', as: 'g', type: 'glow' }, { op: 'add', as: 'd', type: 'displace' },
    { op: 'add', as: 'c', type: 'code', formula: 'x * 2', vars: { x: 'k' } },
  ], {}).aliases;
  const one = (op: Op) => runOps(actions, [op], id).error;
  const p = store.get().project;
  expect(one({ op: 'drive', formula: 'sin(', node: 'g', slider: 'amount' })).toBe('formula: missing bracket (line 1, character 5)');
  expect(one({ op: 'drive', formula: 'for i in 1..2 { i }', node: 'g', slider: 'amount' })).toMatch(/^Loops need a code node/);
  expect(one({ op: 'drive', formula: 'beat', node: 'd', slider: 'by' })).toMatch(/'by' on displace n\d+ takes only a picture/);
  expect(one({ op: 'drive', formula: 'beat', node: 'c', slider: 'x' })).toMatch(/^'x' is a variable of code n\d+: it takes a number node, not a formula/);
  expect(store.get().project).toBe(p);
});

test('frame puts a named box round the nodes given, fitted with room for its name, as one undo step with the rest', () => {
  const before = store.get().project;
  const r = runOps(actions, [
    { op: 'add', as: 'k', type: 'kick' }, { op: 'add', as: 'g', type: 'glow' }, { op: 'tidy' },
    { op: 'frame', name: 'grade', around: ['g', 'k'] }, { op: 'frame', around: ['source'] },
  ], {});
  expect(r).toMatchObject({ applied: 5, error: null });
  const p = store.get().project;
  expect(p.frames).toEqual({
    f1: { id: 'f1', name: 'grade', ...frameAround(p, [r.aliases.g, r.aliases.k]) },
    f2: { id: 'f2', name: '', ...frameAround(p, ['source']) },
  });
  expect(store.get().selected).toBeNull();
  expect(history.undo).toEqual([before]);
  expect(runOps(actions, [{ op: 'frame', name: 'x', around: ['k', 'nowhere'] }], r.aliases).error)
    .toBe("unknown ref 'nowhere': not an alias (k, g) nor a node id");
  const full = runOps(actions, Array.from({ length: 99 }, (): Op => ({ op: 'frame', around: ['out'] })), {});
  expect(full).toMatchObject({ applied: 98, error: 'the project holds 100 frames, the most it can' });
});
