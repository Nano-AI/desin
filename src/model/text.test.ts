import { expect, test, vi } from 'vitest';
import * as expr from './expr';
import { MAX_CODE } from './expr';
import { addNode, addVar, connectParam, createProject, plugVar, setParam, setText } from './graph';
import { textAt } from './text';
import type { Timing } from './types';

// compile counted: a template's holes are compiled once, not once a frame
vi.mock('./expr', async (original) => {
  const m = await original<typeof import('./expr')>();
  return { ...m, compile: vi.fn(m.compile) };
});

const T: Timing = { bpm: 120, firstBeat: 0, songOffset: 0, hits: { kick: [1], snare: [], hat: [] } };
// a project holding one text node showing `text` (duration 10)
function make(text: string) {
  const r = addNode(createProject(), 'text', 0, 0);
  const project = setText(r.project, r.id, text);
  return { project, id: r.id, node: project.nodes[r.id] };
}
const at = (text: string, t = 0) => { const { project, node } = make(text); return textAt(node, project, t, T); };

test('a new text node shows the tempo and the bar, which move with the time', () => {
  const r = addNode(createProject(), 'text', 0, 0), n = r.project.nodes[r.id];
  expect(n.text).toBe('BPM {bpm}\nBAR {floor(bar) + 1}');
  expect(textAt(n, r.project, 0, T)).toBe('BPM 120\nBAR 1');
  expect(textAt(n, r.project, 2.5, T)).toBe('BPM 120\nBAR 2');   // beat 5: bar 1.25
  expect(textAt(n, r.project, 0, { ...T, bpm: 90 })).toBe('BPM 90\nBAR 1');
  expect(at('{kick:2} {t:1} {progress:2}', 1.5)).toBe(`${Math.exp(-0.5 / 0.25).toFixed(2)} 1.5 0.15`);
});
test('a hole shows a whole number, rounded to the nearest, or 0 to 4 decimals; a minus only below 0', () => {
  expect(at('{t}', 2.4)).toBe('2'); expect(at('{t}', 2.6)).toBe('3'); expect(at('{-t}', 2.6)).toBe('-3');
  expect(at('{t:2}', 1.234)).toBe('1.23'); expect(at('{t:0}', 1.6)).toBe('2'); expect(at('{t:4}', 1.234)).toBe('1.2340');
  expect(at('{t:1} {t:3}', 0.26)).toBe('0.3 0.260'); expect(at('{-t:1}', 0.26)).toBe('-0.3');
  // a value that rounds to nothing shows no minus
  expect(at('{t - 2.7}', 2.5)).toBe('0'); expect(at('{t - 2.501:2}', 2.5)).toBe('0.00');
  // the ternary's colon is not a count of decimals
  expect(at('{t > 1 ? 10 : 20}', 2)).toBe('10');
  expect(at('{1e21}')).toBe('1e+21');
});
test('a hole that does not parse, or whose value is not a number, shows ?, and the rest is drawn', () => {
  expect(at('A {sin(} B')).toBe('A ? B');
  expect(at('{nope}|{}|{ }|{1/0}|{0/0}|{t:5}|{t:-1}|{t:12}')).toBe('?|?|?|?|?|?|?|?');
  expect(at('{bpm} {kick}', 1)).toBe('120 1');
  // a carriage return, a line separator or a paragraph separator in a hole is a space to the formula
  expect(at('{\r}|{t }|{ :2}|{a\rb}', 2)).toBe('?|2|?|?');
});
test('a { with no } is plain text, and a hole never nests or runs onto the next line', () => {
  expect(at('BPM {bpm')).toBe('BPM {bpm');
  expect(at('{bpm} {')).toBe('120 {');
  expect(at('{a{bpm}}')).toBe('{a120}');
  expect(at('}{bpm}')).toBe('}120');
  expect(at('{bpm\n}')).toBe('{bpm\n}');
});
test('at most 12 lines of 64 characters and 16 holes are drawn, from a template read to MAX_CODE', () => {
  const lines = (n: number) => Array.from({ length: n }, (_, i) => `L${i}`).join('\n');
  expect(at(lines(14))).toBe(lines(12));
  expect(at('x'.repeat(70))).toBe('x'.repeat(64));
  expect(at(`${'x'.repeat(62)}{bpm}`)).toBe(`${'x'.repeat(62)}12`);
  expect(at('░'.repeat(70))).toBe('░'.repeat(64));
  expect(at(Array(17).fill('{1}').join(' '))).toBe(`${Array(16).fill('1').join(' ')} ?`);
  // holes past the twelfth line are not counted
  expect(at(`${'\n'.repeat(12)}${Array(20).fill('{1}').join('')}`)).toBe('\n'.repeat(11));
  // a hand-edited file's node may hold more than the editor keeps: only the first MAX_CODE characters are read
  const { project, node } = make('');
  expect(textAt({ ...node, text: `${' '.repeat(MAX_CODE - 5)}\n{bpm}` }, project, 0, T)).toBe(`${' '.repeat(64)}\n{bpm`);
});
test('type shows its share of the characters, rounded, line breaks not counted', () => {
  const { project, id } = make('BPM {bpm}\nBAR {floor(bar) + 1}');   // 'BPM 120', 'BAR 1': 12 characters
  const typed = (type: number) => { const p = setParam(project, id, 'type', { start: type }); return textAt(p.nodes[id], p, 0, T); };
  expect([typed(1), typed(0.5), typed(0.6), typed(0.67), typed(0.04), typed(0)]).toEqual(['BPM 120\nBAR 1', 'BPM 12\n', 'BPM 120\n', 'BPM 120\nB', '\n', '\n']);
  // a number wired in types it out: progress from 0 to 1 over the clip's 10 seconds
  const pr = addNode(project, 'progress', 0, 0);
  const p = setParam(connectParam(pr.project, pr.id, { node: id, param: 'type' }), id, 'type', { start: 0, end: 1 });
  expect([0, 5, 10].map((t) => textAt(p.nodes[id], p, t, T))).toEqual(['\n', 'BPM 12\n', 'BPM 120\nBAR 6']);
});
test('a number wired into a text node is read by its name, over a built-in of that name', () => {
  const { project, id } = make('');
  const v = addNode(project, 'value', 0, 0);
  let p = plugVar(setParam(v.project, v.id, 'value', { start: 88.24 }), v.id, id).project;
  p = setText(setParam(addVar(p, id, 'bpm'), id, 'bpm', { start: 5 }), id, 'SPEED {value:1} KM/H {bpm} {nope}');
  expect(textAt(p.nodes[id], p, 0, T)).toBe('SPEED 88.2 KM/H 5 ?');
});
test('a template is read and its holes compiled once, not once a frame', () => {
  const compile = vi.mocked(expr.compile);
  const { project, node } = make('{t:3} and {bar:2}, {beat}');
  compile.mockClear();
  for (let i = 0; i < 30; i++) textAt(node, project, i / 30, T);
  expect(compile).toHaveBeenCalledTimes(3);
  expect(textAt(node, project, 1, T)).toBe('1.000 and 0.50, 2');
});
test('a project\'s templates, far past 100 of them, stay read from one frame to the next', () => {
  const compile = vi.mocked(expr.compile);
  const { project, node } = make('');
  // 300 and the few the other tests read stay under MAX_NODES, so nothing clears between the two frames
  const frame = () => { for (let i = 0; i < 300; i++) textAt({ ...node, text: `#${i} {t}` }, project, 0, T); };
  frame();
  compile.mockClear();
  frame();
  expect(compile.mock.calls.length).toBe(0);
});
