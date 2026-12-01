export type NodeId = string;
export type PictureType = 'source'|'out'|'ascii'|'glitch'|'crt'|'pixelate'|'colour'|'glow'|'rgbsplit'|'mirror'|'mix'|'switch';
export type SignalType = 'beat'|'kick'|'snare'|'hat'|'wobble';
export type NodeType = PictureType | SignalType;
export interface Param { start: number; end: number | null; signals: NodeId[] }   // end null = one fixed value
export interface GraphNode { id: NodeId; type: NodeType; inputs: NodeId[]; params: Record<string, Param>; range: [number, number] | null }
export interface Project {
  version: 1; nodes: Record<NodeId, GraphNode>;
  duration: number; bpm: number; firstBeat: number; songOffset: number;
  media: { source: string | null; song: string | null };
}
export interface Edge { to: NodeId; index: number }
export interface Hits { kick: number[]; snare: number[]; hat: number[] }
export interface Timing { bpm: number; firstBeat: number; songOffset: number; hits: Hits }
