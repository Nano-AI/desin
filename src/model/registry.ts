import type { NodeType, PictureType, SignalType } from './types';

export interface ParamDef { name: string; min: number; max: number; step: number; default: number }
export interface NodeDef { family: 'picture' | 'signal'; label: string; inputs: 0 | 1 | 2; params: ParamDef[] }

const p = (name: string, min: number, max: number, step: number, def: number): ParamDef => ({ name, min, max, step, default: def });
const pic = (label: string, inputs: 0 | 1 | 2, params: ParamDef[] = []): NodeDef => ({ family: 'picture', label, inputs, params });
const sig = (label: string, params: ParamDef[]): NodeDef => ({ family: 'signal', label, inputs: 0, params });
const hit = [p('amount', -1, 1, 0.01, 0.5), p('decay', 0.05, 2, 0.01, 0.25)];

export const REGISTRY: Record<NodeType, NodeDef> = {
  source: pic('video', 0),
  out: pic('out', 1),
  ascii: pic('ascii', 1, [p('size', 4, 48, 1, 12), p('green', 0, 1, 0.01, 1)]),
  glitch: pic('glitch', 1, [p('amount', 0, 1, 0.01, 0.5)]),
  crt: pic('crt', 1, [p('amount', 0, 1, 0.01, 0.6)]),
  pixelate: pic('pixels', 1, [p('size', 1, 64, 1, 8)]),
  colour: pic('colour', 1, [p('hue', 0, 360, 1, 0), p('saturation', 0, 2, 0.01, 1), p('levels', 2, 32, 1, 32)]),
  glow: pic('glow', 1, [p('amount', 0, 1, 0.01, 0.5), p('size', 1, 20, 0.5, 6)]),
  rgbsplit: pic('rgb', 1, [p('amount', 0, 1, 0.01, 0.3), p('angle', 0, 360, 1, 0)]),
  mirror: pic('mirror', 1, [p('segments', 1, 12, 1, 2)]),
  mix: pic('mix', 2, [p('amount', 0, 1, 0.01, 0.5), p('mode', 0, 3, 1, 0)]),
  switch: pic('switch', 2, [p('every', 0.25, 8, 0.25, 1)]),
  beat: sig('beat', hit),
  kick: sig('kick', hit),
  snare: sig('snare', hit),
  hat: sig('hat', hit),
  wobble: sig('wobble', [p('amount', -1, 1, 0.01, 0.5), p('beats', 0.5, 16, 0.5, 4)]),
};

export const EFFECTS: PictureType[] = ['ascii', 'glitch', 'crt', 'pixelate', 'colour', 'glow', 'rgbsplit', 'mirror', 'mix', 'switch'];
export const SIGNALS: SignalType[] = ['beat', 'kick', 'snare', 'hat', 'wobble'];
