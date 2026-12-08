import { addNode, connectParam, connectPicture, createProject, setParam } from './graph';
import { parseProject } from './file';
import { tidy } from './layout';
import type { NodeId, NumberType, PictureType, Project } from './types';
import backdrop from '../../docs/samples/live-backdrop.desin.json?raw';
import house from '../../docs/samples/live-house.desin.json?raw';
import hyperpop from '../../docs/samples/live-hyperpop.desin.json?raw';
import night from '../../docs/samples/live-night.desin.json?raw';
import print from '../../docs/samples/live-print.desin.json?raw';
import rain from '../../docs/samples/live-rain.desin.json?raw';
import techno from '../../docs/samples/live-techno.desin.json?raw';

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

// A sample project's graph and frames on a new project: the ones made for Live (docs/samples, each beside the script that
// built it), where nothing depends on the project's length and every move comes from the drums.
const sample = (id: string, name: string, hint: string, text: string): Template => ({ id, name, hint, build() {
  const { nodes, frames } = parseProject(text);
  return { ...createProject(), nodes, ...(frames ? { frames } : {}) };
} });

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
  sample('live-backdrop', 'Live backdrop', 'For Live: four looks that turn every four bars.', backdrop),
  sample('live-night', 'Live night', 'For Live: dark, and hard on the drums.', night),
  sample('live-rain', 'Live rain', 'For Live: quiet faded tape that breathes.', rain),
  sample('live-print', 'Live print', 'For Live: a wall of text and print looks.', print),
  sample('live-hyperpop', 'Live hyperpop', 'For Live: loud candy colour, a new look each bar.', hyperpop),
  sample('live-house', 'Live house', 'For Live: a slow, turning kaleidoscope.', house),
  sample('live-techno', 'Live techno', 'For Live: stark black and white, a shutter kick.', techno),
];
