import type { PackType } from '../effects';

export type NodeId = string;
export type PictureType = 'source'|'out'|'ascii'|'glitch'|'crt'|'pixelate'|'colour'|'glow'|'rgbsplit'|'mirror'|'mix'|'switch'
  |'displace'|'blur'|'edge'|'halftone'|'dither'|'wave'|'move'|'vhs'|'palette'|'exposure'
  |'fill'|'gradient'|'shape'|'noise'|PackType;
export type NumberType = 'beat'|'kick'|'snare'|'hat'|'wobble'|'time'|'progress'|'beatcount'|'random'|'keys'
  |'add'|'multiply'|'invert'|'greater'|'pick'|'every'|'between'|'code'|'value'|'count'|'total'|'normalize';
export type NodeType = PictureType | NumberType;
// from = the number or picture node wired in; code = the slider's own formula, only while it holds one (from is then null)
export interface Param { start: number; end: number | null; from: NodeId | null; code?: string }
export interface Key { t: number; v: number }                                        // t: 0..1 through the clip
export interface GraphNode {
  id: NodeId; type: NodeType; inputs: (NodeId | null)[]; params: Record<string, Param>;
  x: number; y: number; code?: string; keys?: Key[];
  vars?: string[];   // a code or text node's variables, in the order shown: always there on those, never on others
  text?: string;     // a text node's template (src/model/text.ts): always there on text nodes, never on others
}
export interface Project {
  version: 2; nodes: Record<NodeId, GraphNode>;
  duration: number; bpm: number; firstBeat: number; songOffset: number;
  // sourcePath, songPath: where the desktop app last found the video and the song (absolute paths, or in a folder project media/<name> inside its folder); the web never reads them
  media: { source: string | null; song: string | null; sourcePath?: string; songPath?: string };
  frames?: Record<string, Frame>;   // only while there is one, so a project without frames is saved as before
}
// a named box round part of the graph, drawn behind it; what it holds is whatever stands inside it (graph.ts framed)
export interface Frame { id: string; name: string; x: number; y: number; w: number; h: number }
export interface Edge { to: NodeId; index: number }      // a picture input
export interface Port { node: NodeId; param: string }    // a slider's or a map's input
export interface Hits { kick: number[]; snare: number[]; hat: number[] }
export interface Timing { bpm: number; firstBeat: number; songOffset: number; hits: Hits }
