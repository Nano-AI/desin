import { PACK, type PackType } from '../effects';
import type { Effect, PackGroup } from '../effects/pack';
import type { GraphNode, NodeType, NumberType, PictureType } from './types';

export interface ParamDef { name: string; min: number; max: number; step: number; default: number; map?: true }   // map: no slider, takes only a picture
type EffectGroup = Exclude<PackGroup, 'make'>;   // the add menu's groups of effects
export interface NodeDef { family: 'picture' | 'number'; group: PackGroup | 'music' | 'time' | 'logic'; label: string; inputs: 0 | 1 | 2; params: ParamDef[] }

const p = (name: string, min: number, max: number, step: number, def: number): ParamDef => ({ name, min, max, step, default: def });
// a map's range is 0..0, so it holds no value of its own and a slider edit cannot give it one
const map = (name: string): ParamDef => ({ name, min: 0, max: 0, step: 0, default: 0, map: true });
const pic = (group: EffectGroup, label: string, inputs: 0 | 1 | 2, params: ParamDef[] = []): NodeDef => ({ family: 'picture', group, label, inputs, params });
const make = (label: string, params: ParamDef[]): NodeDef => ({ family: 'picture', group: 'make', label, inputs: 0, params });
const num = (group: 'music' | 'time' | 'logic', label: string, params: ParamDef[] = []): NodeDef => ({ family: 'number', group, label, inputs: 0, params });
const decay = [p('decay', 0.05, 2, 0.01, 0.25)];
const wide = (name: string, def: number, limit = 1000) => p(name, -limit, limit, 0.01, def);
const MILLION = 1e6;   // what value, count, total and normalize take: counts and sums outgrow 1000
// the packs' effects (src/effects), in pack order: a slider each, then a map each
const PACKED = Object.entries(PACK as Record<string, Effect>).map(([type, e]): [PackType, NodeDef] => [type as PackType,
  { family: 'picture', group: e.group, label: e.label ?? type, inputs: e.inputs ?? 1, params: [...e.sliders.map((s) => p(...s)), ...(e.maps ?? []).map(map)] }]);

export const REGISTRY: Record<NodeType, NodeDef> = {
  // never offered: any group will do. sound: the level of the video's own sound under the song; a file from before it
  // reads 0, silent as it was
  source: pic('look', 'video', 0, [p('sound', 0, 1, 0.01, 0)]),
  out: pic('look', 'out', 1),
  // set: the character set (src/render/shaders.ts SETS); a file from before it reads 0, the set there always was
  ascii: pic('look', 'ascii', 1, [p('size', 4, 48, 1, 12), p('green', 0, 1, 0.01, 1), p('set', 0, 6, 1, 0), map('colour')]),
  crt: pic('look', 'crt', 1, [p('amount', 0, 1, 0.01, 0.6)]),
  pixelate: pic('look', 'pixels', 1, [p('size', 1, 64, 1, 8)]),
  // paper (later): 0 light dots on black, as there always were; 1 ink dots on paper
  halftone: pic('look', 'halftone', 1, [p('size', 4, 64, 1, 10), p('angle', 0, 90, 1, 45), p('colour', 0, 1, 0.01, 0), p('paper', 0, 1, 1, 0)]),
  // kind (later): 0 the 4 x 4 Bayer there always was; 1 even noise, 2 lines; 3 Floyd–Steinberg and 4 Atkinson error
  // diffusion, each true within tiles of 4 x 4 dots
  dither: pic('look', 'dither', 1, [p('size', 1, 8, 1, 2), p('levels', 2, 8, 1, 2), p('colour', 0, 1, 1, 0), p('kind', 0, 4, 1, 0)]),
  vhs: pic('look', 'vhs', 1, [p('amount', 0, 1, 0.01, 0.6)]),
  glitch: pic('look', 'glitch', 1, [p('amount', 0, 1, 0.01, 0.5)]),
  exposure: pic('tone', 'exposure', 1, [p('brightness', -1, 1, 0.01, 0), p('contrast', 0, 2, 0.01, 1)]),
  colour: pic('tone', 'colour', 1, [p('hue', 0, 360, 1, 0), p('saturation', 0, 2, 0.01, 1), p('levels', 2, 32, 1, 32)]),
  palette: pic('tone', 'palette', 1, [p('amount', 0, 1, 0.01, 1), map('colours')]),
  glow: pic('tone', 'glow', 1, [p('amount', 0, 1, 0.01, 0.5), p('size', 0, 80, 1, 24), p('threshold', 0, 1, 0.01, 0.3)]),
  // radial (later): 0 one way, as there always was; 1 out from the middle
  rgbsplit: pic('tone', 'rgb', 1, [p('amount', 0, 1, 0.01, 0.3), p('angle', 0, 360, 1, 0), p('radial', 0, 1, 1, 0)]),
  edge: pic('tone', 'edge', 1, [p('amount', 0, 1, 0.01, 1), p('size', 1, 8, 1, 1), p('colour', 0, 1, 0.01, 1)]),
  blur: pic('blur', 'blur', 1, [p('size', 0, 80, 1, 12)]),
  mirror: pic('warp', 'mirror', 1, [p('segments', 1, 12, 1, 2)]),
  // a new move shows the picture tiled two by two
  move: pic('warp', 'move', 1, [p('zoom', 0.1, 8, 0.01, 0.5), p('turn', 0, 360, 1, 0), p('x', -1, 1, 0.01, 0), p('y', -1, 1, 0.01, 0),
    p('tile', 0, 1, 1, 1)]),
  wave: pic('warp', 'wave', 1, [p('amount', 0, 100, 1, 16), p('size', 8, 400, 1, 80), p('speed', 0, 4, 0.01, 1), p('angle', 0, 360, 1, 0)]),
  // soft (later): 0 the map as it is, as there always was; up, smoothed first
  displace: pic('warp', 'displace', 1, [p('amount', 0, 200, 1, 80), p('angle', 0, 360, 1, 0), p('soft', 0, 1, 0.01, 0), map('by')]),
  mix: pic('blend', 'mix', 2, [p('amount', 0, 1, 0.01, 0.5), p('mode', 0, 3, 1, 0)]),
  switch: pic('blend', 'switch', 2, [p('pick', 0, 1, 0.01, 0)]),
  fill: make('fill', [p('hue', 0, 360, 1, 320), p('saturation', 0, 1, 0.01, 1), p('brightness', 0, 1, 0.01, 1)]),
  gradient: make('gradient', [p('angle', 0, 360, 1, 90), p('radial', 0, 1, 1, 0), p('repeat', 1, 16, 1, 1), p('colour', 0, 1, 0.01, 0),
    p('hue', 0, 360, 1, 320), p('hue2', 0, 360, 1, 60)]),
  shape: make('shape', [p('sides', 0, 12, 1, 0), p('size', 0, 1, 0.01, 0.5), p('soft', 0, 1, 0.01, 0.02), p('ring', 0, 1, 0.01, 0),
    p('x', 0, 1, 0.01, 0.5), p('y', 0, 1, 0.01, 0.5), p('repeat', 1, 12, 1, 1)]),
  noise: make('noise', [p('scale', 1, 64, 0.5, 6), p('speed', 0, 4, 0.01, 0.5), p('detail', 1, 6, 1, 3)]),
  beat: num('music', 'beat', decay),
  kick: num('music', 'kick', decay),
  snare: num('music', 'snare', decay),
  hat: num('music', 'hat', decay),
  wobble: num('music', 'wobble', [p('beats', 0.5, 16, 0.5, 4)]),
  time: num('time', 'time'),
  progress: num('time', 'progress'),
  beatcount: num('time', 'beat no'),
  random: num('time', 'random', [p('every', 0.25, 16, 0.25, 1), p('seed', 0, 99, 1, 0)]),
  keys: num('time', 'keys'),
  count: num('time', 'count', [wide('a', 0, MILLION)]),
  total: num('time', 'total', [wide('a', 0, MILLION), p('rate', -100, 100, 0.01, 1)]),
  value: num('logic', 'value', [wide('value', 0, MILLION)]),
  add: num('logic', 'add', [wide('a', 0), wide('b', 0)]),
  multiply: num('logic', 'multiply', [wide('a', 1), wide('b', 1)]),
  invert: num('logic', 'invert', [wide('a', 0)]),
  greater: num('logic', 'greater', [wide('a', 0), wide('b', 0.5)]),
  pick: num('logic', 'pick', [p('when', 0, 1, 0.01, 0), wide('a', 1), wide('b', 0)]),
  every: num('logic', 'every', [p('n', 1, 32, 1, 2)]),
  between: num('logic', 'between', [p('from', 0, 600, 0.1, 0), p('to', 0, 600, 0.1, 4)]),
  normalize: num('logic', 'normalize', [wide('a', 0, MILLION)]),
  code: num('logic', 'code'),   // its params are its variables: see paramDefs
  ...(Object.fromEntries(PACKED) as Record<PackType, NodeDef>),
};

// A node's params: its type's, then its variables (a code node's and a text node's), each a number from -1000 to 1000.
export function paramDefs(node: GraphNode): ParamDef[] {
  return node.vars ? [...REGISTRY[node.type].params, ...node.vars.map((name) => wide(name, 0))] : REGISTRY[node.type].params;
}

// in the add menu's order, group by group; then the packs' effects and makers, in pack order
export const EFFECTS: PictureType[] = ['ascii', 'crt', 'pixelate', 'halftone', 'dither', 'vhs', 'glitch',
  'edge', 'glow', 'rgbsplit', 'exposure', 'colour', 'palette', 'blur', 'mirror', 'move', 'wave', 'displace', 'mix', 'switch',
  ...PACKED.filter(([, d]) => d.inputs > 0).map(([type]) => type)];
export const MAKERS: PictureType[] = ['fill', 'gradient', 'shape', 'noise', ...PACKED.filter(([, d]) => d.inputs === 0).map(([type]) => type)];
export const NUMBERS: NumberType[] = ['beat', 'kick', 'snare', 'hat', 'wobble', 'time', 'progress', 'beatcount', 'random', 'keys',
  'count', 'total', 'value', 'add', 'multiply', 'invert', 'greater', 'pick', 'every', 'between', 'normalize', 'code'];
