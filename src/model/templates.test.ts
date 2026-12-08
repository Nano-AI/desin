import { expect, test } from 'vitest';
import { parseProject, serialise } from './file';
import { CARD_W, cardHeight } from './layout';
import { TEMPLATES } from './templates';
import type { NodeType, Project } from './types';

const of = (p: Project, type: NodeType) => Object.values(p.nodes).find((n) => n.type === type)!;
// the picture types from the video to out, following each node's first input back
function chain(p: Project): NodeType[] {
  const types: NodeType[] = [];
  for (let id = p.nodes.out.inputs[0]; id; id = p.nodes[id].inputs[0]) types.unshift(p.nodes[id].type);
  return types;
}

test('every template saves and opens unchanged, shows a picture, names no media, and keeps its cards apart', () => {
  expect(TEMPLATES.map((t) => t.id)).toEqual(['empty', 'terminal', 'tape', 'print', 'neon', 'kaleido', 'live-backdrop', 'live-night', 'live-rain', 'live-print', 'live-hyperpop', 'live-house', 'live-techno']);
  for (const t of TEMPLATES) {
    const p = t.build();
    expect(parseProject(serialise(p)), t.id).toEqual(p);
    expect(p.nodes.out.inputs[0], t.id).not.toBeNull();
    expect(p.media, t.id).toEqual({ source: null, song: null });
    const nodes = Object.values(p.nodes);
    for (const a of nodes) for (const b of nodes) {
      if (a === b) continue;
      const overlap = a.x < b.x + CARD_W && b.x < a.x + CARD_W && a.y < b.y + cardHeight(b) && b.y < a.y + cardHeight(a);
      expect(overlap, `${t.id}: ${a.id} and ${b.id}`).toBe(false);
    }
  }
});

test('terminal: the kick drives the glitch between 0.05 and 0.8', () => {
  const p = TEMPLATES.find((t) => t.id === 'terminal')!.build();
  expect(of(p, 'glitch').params.amount).toEqual({ start: 0.05, end: 0.8, from: of(p, 'kick').id });
});

test('each template is the chain and the wiring it promises', () => {
  const build = (id: string) => TEMPLATES.find((t) => t.id === id)!.build();
  const wired = (p: Project, node: NodeType, param: string, start: number, end: number, from: NodeType) =>
    expect(of(p, node).params[param], `${node} ${param}`).toEqual({ start, end, from: of(p, from).id });

  expect(chain(build('empty'))).toEqual(['source']);

  const terminal = build('terminal');
  expect(chain(terminal)).toEqual(['source', 'ascii', 'glitch']);

  const tape = build('tape');
  expect(chain(tape)).toEqual(['source', 'vhs', 'rgbsplit']);
  expect(of(tape, 'vhs').params.amount.start).toBe(0.6);
  wired(tape, 'rgbsplit', 'amount', 0.05, 0.5, 'kick');

  const print = build('print');
  expect(chain(print)).toEqual(['source', 'halftone']);
  expect(of(print, 'halftone').params.colour.start).toBe(1);
  wired(print, 'halftone', 'size', 6, 18, 'wobble');

  const neon = build('neon');
  expect(chain(neon)).toEqual(['source', 'edge', 'glow', 'colour']);
  wired(neon, 'glow', 'amount', 0.3, 1, 'beat');
  wired(neon, 'colour', 'hue', 0, 360, 'progress');

  const kaleido = build('kaleido');
  expect(chain(kaleido)).toEqual(['source', 'mirror', 'move']);
  expect(of(kaleido, 'mirror').params.segments.start).toBe(6);
  expect(of(kaleido, 'move').params).toMatchObject({ zoom: { start: 1 }, tile: { start: 1 } });
  wired(kaleido, 'move', 'turn', 0, 360, 'progress');
});

test('the live templates: a sample graph with its frames, on a new project, with no move tied to the project\'s length', () => {
  for (const id of ['live-backdrop', 'live-night', 'live-rain', 'live-print', 'live-hyperpop', 'live-house', 'live-techno']) {
    const p = TEMPLATES.find((t) => t.id === id)!.build();
    expect(Object.keys(p.nodes).length, id).toBeGreaterThan(10);
    expect(Object.keys(p.frames ?? {}).length, id).toBeGreaterThan(2);
    // no slider ramps over the project, and no formula reads the looping clock
    for (const n of Object.values(p.nodes)) for (const [name, q] of Object.entries(n.params)) {
      expect(/\b(t|progress)\b/.test(q.code ?? ''), `${id} ${n.id} ${name}: ${q.code}`).toBe(false);
    }
    expect(Object.values(p.nodes).some((n) => n.type === 'progress' || n.type === 'time' || n.type === 'keys'), id).toBe(false);
  }
});
