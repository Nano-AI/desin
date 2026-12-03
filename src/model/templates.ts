import { addNode, connectParam, connectPicture, createProject, setParam } from './graph';
import { tidy } from './layout';
import type { NodeId, NumberType, PictureType, Project } from './types';

// a starting point: a graph with no media named
export interface Template { id: string; name: string; hint: string; build(): Project }

// video, then each of `types` in turn, into out; the ids of `types`, in order
function chain(...types: PictureType[]): { p: Project; ids: NodeId[] } {
  let p = createProject(), prev: NodeId = 'source';
  const ids: NodeId[] = [];
  for (const type of types) {
    const added = addNode(p, type, 0, 0);
    p = connectPicture(added.project, prev, { to: added.id, index: 0 });
    ids.push(prev = added.id);
  }
  return { p: connectPicture(p, prev, { to: 'out', index: 0 }), ids };
}

// a new `type` node wired into node's param, which moves between the marks start and end
function drive(p: Project, type: NumberType, node: NodeId, param: string, start: number, end: number): Project {
  const added = addNode(p, type, 0, 0);
  return setParam(connectParam(added.project, added.id, { node, param }), node, param, { start, end });
}

export const TEMPLATES: Template[] = [
  { id: 'empty', name: 'Empty', hint: 'Just your video.', build: createProject },
  { id: 'terminal', name: 'Terminal', hint: 'Text characters that glitch on the kick.', build() {
    const { p, ids: [, glitch] } = chain('ascii', 'glitch');
    return tidy(drive(p, 'kick', glitch, 'amount', 0.05, 0.8));
  } },
  { id: 'tape', name: 'Old tape', hint: 'Worn VHS with colour that splits on the kick.', build() {
    const { p, ids: [vhs, split] } = chain('vhs', 'rgbsplit');
    return tidy(drive(setParam(p, vhs, 'amount', { start: 0.6 }), 'kick', split, 'amount', 0.05, 0.5));
  } },
  { id: 'print', name: 'Print', hint: 'Newspaper dots that breathe with the beat.', build() {
    const { p, ids: [dots] } = chain('halftone');
    return tidy(drive(setParam(p, dots, 'colour', { start: 1 }), 'wobble', dots, 'size', 6, 18));
  } },
  { id: 'neon', name: 'Neon', hint: 'Glowing outlines that change colour.', build() {
    const { p, ids: [, glow, colour] } = chain('edge', 'glow', 'colour');
    return tidy(drive(drive(p, 'beat', glow, 'amount', 0.3, 1), 'progress', colour, 'hue', 0, 360));
  } },
  { id: 'kaleido', name: 'Kaleidoscope', hint: 'A mirrored pattern that slowly turns.', build() {
    const { p, ids: [mirror, move] } = chain('mirror', 'move');
    const set = setParam(setParam(setParam(p, mirror, 'segments', { start: 6 }), move, 'zoom', { start: 1 }), move, 'tile', { start: 1 });
    return tidy(drive(set, 'progress', move, 'turn', 0, 360));
  } },
];
