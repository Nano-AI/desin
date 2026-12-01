import { pictureOrder } from './graph';
import type { NodeId, Project } from './types';

export interface Placed { id: NodeId; col: number; row: number }
export interface Wire { from: NodeId; to: NodeId; index: number; lane: number }

export function layout(p: Project): { nodes: Placed[]; wires: Wire[]; cols: number; rows: number } {
  const order = pictureOrder(p);   // inputs before users
  const col: Record<NodeId, number> = {};
  for (const id of order) col[id] = id === 'source' ? 0 : 1 + Math.max(...p.nodes[id].inputs.map((i) => col[i]));

  const row: Record<NodeId, number> = {};
  const extent: Record<NodeId, number> = {};   // deepest row used by a node's inputs chain
  // places id at r (keeping the smaller row if reached twice); returns the deepest row it occupies
  const place = (id: NodeId, r: number): number => {
    if (row[id] !== undefined && row[id] <= r) return extent[id];
    row[id] = r;
    let deepest = r;
    p.nodes[id].inputs.forEach((i, k) => {
      deepest = Math.max(deepest, place(i, k === 0 ? r : deepest + 1));
    });
    return (extent[id] = deepest);
  };
  place('out', 0);

  const nodes = order.map((id) => ({ id, col: col[id], row: row[id] }));
  const wires: Wire[] = [];
  for (const id of order) {
    p.nodes[id].inputs.forEach((from, index) => {
      wires.push({ from, to: id, index, lane: index === 0 ? row[id] : Math.max(row[from], row[id] + 1) });
    });
  }
  const rows = 1 + Math.max(...nodes.map((n) => n.row), ...wires.map((w) => w.lane));
  return { nodes, wires, cols: 1 + Math.max(...nodes.map((n) => n.col)), rows };
}
