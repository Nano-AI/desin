import type { NodeType, NumberType, PictureType } from './types';

export interface ParamDef { name: string; min: number; max: number; step: number; default: number; map?: true }   // map: no slider, takes only a picture
export interface NodeDef { family: 'picture' | 'number'; group: 'picture' | 'make' | 'music' | 'time' | 'logic'; label: string; inputs: 0 | 1 | 2; params: ParamDef[] }

const p = (name: string, min: number, max: number, step: number, def: number): ParamDef => ({ name, min, max, step, default: def });
// a map's range is 0..0, so it holds no value of its own and a slider edit cannot give it one
const map = (name: string): ParamDef => ({ name, min: 0, max: 0, step: 0, default: 0, map: true });
const pic = (label: string, inputs: 0 | 1 | 2, params: ParamDef[] = []): NodeDef => ({ family: 'picture', group: 'picture', label, inputs, params });
const make = (label: string, params: ParamDef[]): NodeDef => ({ family: 'picture', group: 'make', label, inputs: 0, params });
const num = (group: 'music' | 'time' | 'logic', label: string, params: ParamDef[] = []): NodeDef => ({ family: 'number', group, label, inputs: 0, params });
const decay = [p('decay', 0.05, 2, 0.01, 0.25)];
const wide = (name: string, def: number) => p(name, -1000, 1000, 0.01, def);

export const REGISTRY: Record<NodeType, NodeDef> = {
  source: pic('video', 0),
  out: pic('out', 1),
  ascii: pic('ascii', 1, [p('size', 4, 48, 1, 12), p('green', 0, 1, 0.01, 1), map('colour')]),
  glitch: pic('glitch', 1, [p('amount', 0, 1, 0.01, 0.5)]),
  crt: pic('crt', 1, [p('amount', 0, 1, 0.01, 0.6)]),
  pixelate: pic('pixels', 1, [p('size', 1, 64, 1, 8)]),
  colour: pic('colour', 1, [p('hue', 0, 360, 1, 0), p('saturation', 0, 2, 0.01, 1), p('levels', 2, 32, 1, 32)]),
  glow: pic('glow', 1, [p('amount', 0, 1, 0.01, 0.5), p('size', 0, 80, 1, 24), p('threshold', 0, 1, 0.01, 0.3)]),
  rgbsplit: pic('rgb', 1, [p('amount', 0, 1, 0.01, 0.3), p('angle', 0, 360, 1, 0)]),
  mirror: pic('mirror', 1, [p('segments', 1, 12, 1, 2)]),
  mix: pic('mix', 2, [p('amount', 0, 1, 0.01, 0.5), p('mode', 0, 3, 1, 0)]),
  switch: pic('switch', 2, [p('pick', 0, 1, 0.01, 0)]),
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
  add: num('logic', 'add', [wide('a', 0), wide('b', 0)]),
  multiply: num('logic', 'multiply', [wide('a', 1), wide('b', 1)]),
  invert: num('logic', 'invert', [wide('a', 0)]),
  greater: num('logic', 'greater', [wide('a', 0), wide('b', 0.5)]),
  pick: num('logic', 'pick', [p('when', 0, 1, 0.01, 0), wide('a', 1), wide('b', 0)]),
  every: num('logic', 'every', [p('n', 1, 32, 1, 2)]),
  between: num('logic', 'between', [p('from', 0, 600, 0.1, 0), p('to', 0, 600, 0.1, 4)]),
  code: num('logic', 'code', [wide('a', 0), wide('b', 0), wide('c', 0), wide('d', 0)]),
};

export const EFFECTS: PictureType[] = ['ascii', 'glitch', 'crt', 'pixelate', 'colour', 'glow', 'rgbsplit', 'mirror', 'mix', 'switch'];
export const MAKERS: PictureType[] = ['fill', 'gradient', 'shape', 'noise'];
export const NUMBERS: NumberType[] = ['beat', 'kick', 'snare', 'hat', 'wobble', 'time', 'progress', 'beatcount', 'random', 'keys',
  'add', 'multiply', 'invert', 'greater', 'pick', 'every', 'between', 'code'];
