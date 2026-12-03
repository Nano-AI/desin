import { allPictures, pictureOrder, setPosition, wiredInto } from './graph';
import { REGISTRY } from './registry';
import type { GraphNode, NodeId, NodeType, Project } from './types';

const W = 240, GAP = 54;
// A card's size on the canvas (src/ui/NodeCard.tsx): 148 wide; a picture's thumbnail and name, or a number's name and
// value (35) and its 24 px trace with a 4 px gap, then a 20 px row per param. A code node shows only the inputs its
// formula reads, but is estimated here at all four, so tidy leaves it room for any formula.
export const CARD_W = 148;
const PICTURE = 116, NUMBER = 35 + 24 + 4, ROW = 20;
export const cardHeight = (type: NodeType) => (REGISTRY[type].family === 'picture' ? PICTURE : NUMBER) + ROW * REGISTRY[type].params.length;

// would a card of `type` at (x, y) overlap node n's card?
const covers = (n: GraphNode, type: NodeType, x: number, y: number) =>
  x < n.x + CARD_W && n.x < x + CARD_W && y < n.y + cardHeight(n.type) && n.y < y + cardHeight(type);
const overlap = (p: Project, a: NodeId, b: NodeId) => covers(p.nodes[b], p.nodes[a].type, p.nodes[a].x, p.nodes[a].y);

// grid steps round a point, nearest first, out to 30 steps
const STEP = 40;
const AROUND = Array.from({ length: 61 * 61 }, (_, k) => [(k % 61) - 30, Math.floor(k / 61) - 30])
  .sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2));

// Where a new card of `type` should go, asked for at (x, y): there if no card is in the way, else the nearest point on
// a 40 px grid round it where it overlaps none.
// ponytail: looks 1200 px out at most, then gives up and returns (x, y); widen AROUND if a graph ever fills that.
export function freeSpot(p: Project, type: NodeType, x: number, y: number): { x: number; y: number } {
  const nodes = Object.values(p.nodes);
  for (const [i, j] of AROUND) {
    const at = { x: x + i * STEP, y: y + j * STEP };
    if (!nodes.some((n) => covers(n, type, at.x, at.y))) return at;
  }
  return { x, y };
}

// After `node` was dropped on a wire into `to`: if its card overlaps another, every other node at or right of `to`
// moves one column right.
export function makeRoom(p: Project, node: NodeId, to: NodeId): Project {
  const others = Object.keys(p.nodes).filter((id) => id !== node);
  if (!others.some((id) => overlap(p, node, id))) return p;
  const x = p.nodes[to].x;
  return others.reduce((q, id) => (p.nodes[id].x >= x ? setPosition(q, id, p.nodes[id].x + W, p.nodes[id].y) : q), p);
}

// Sets every node's x and y on a grid. A node's column is one past the furthest node wired into it, by picture or
// number wire, so every wire runs left to right. Picture rows: a node shares its first input's row, and each
// further input, then each map wired into its params, opens a new row below; pictures that do not reach out follow
// in rows of their own, and number nodes sit below all of them, stacked by column. A row is as tall as its tallest
// card (never less than a video's, so plain rows stay 170 apart) plus a gap.
export function tidy(p: Project): Project {
  const col = new Map<NodeId, number>();
  const colOf = (id: NodeId): number => {
    if (!col.has(id)) {
      col.set(id, 0);   // a loop in a hand-edited file stops here
      const fed = wiredInto(p.nodes[id]).filter((x): x is NodeId => x !== null && Object.hasOwn(p.nodes, x));
      col.set(id, Math.max(-1, ...fed.map(colOf)) + 1);
    }
    return col.get(id)!;
  };

  const row = new Map<NodeId, number>();
  const extent = new Map<NodeId, number>();   // deepest row used by a node's inputs chain
  let rows = 0;                                // rows used so far
  const isPicture = (id: NodeId | null) => id !== null && Object.hasOwn(p.nodes, id) && REGISTRY[p.nodes[id].type].family === 'picture';
  // places id at r (keeping the smaller row if reached twice); returns the deepest row it occupies
  const place = (id: NodeId, r: number): number => {
    if (row.has(id) && row.get(id)! <= r) return extent.get(id)!;
    row.set(id, r);
    let deepest = r;
    const n = p.nodes[id];
    const maps = Object.values(n.params).map((v) => v.from).filter(isPicture);
    [...n.inputs, ...maps].forEach((i, k) => {
      if (i !== null) deepest = Math.max(deepest, place(i, k === 0 ? r : deepest + 1));
    });
    rows = Math.max(rows, deepest + 1);
    extent.set(id, deepest);
    return deepest;
  };
  place('out', 0);
  const reachable = new Set(pictureOrder(p));
  const consumed = new Set(Object.values(p.nodes).flatMap(wiredInto));
  for (const id of allPictures(p)) if (!reachable.has(id) && !consumed.has(id)) place(id, rows);

  const stacked = new Map<number, number>();   // number nodes already in each column
  for (const [id, n] of Object.entries(p.nodes)) {
    if (REGISTRY[n.type].family !== 'number') continue;
    const c = colOf(id), k = stacked.get(c) ?? 0;
    row.set(id, rows + k);
    stacked.set(c, k + 1);
  }

  const tallest: number[] = [];
  for (const [id, r] of row) tallest[r] = Math.max(tallest[r] ?? PICTURE, cardHeight(p.nodes[id].type));
  const top = [0];
  for (let r = 1; r < tallest.length; r++) top[r] = top[r - 1] + (tallest[r - 1] ?? PICTURE) + GAP;

  const nodes = { ...p.nodes };
  let moved = false;
  for (const [id, n] of Object.entries(p.nodes)) {
    const x = colOf(id) * W, y = top[row.get(id)!];
    if (n.x !== x || n.y !== y) { nodes[id] = { ...n, x, y }; moved = true; }
  }
  return moved ? { ...p, nodes } : p;
}
