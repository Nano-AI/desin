import { addNode, allPictures, framed, pictureOrder, setFrame, setPosition, wiredInto } from './graph';
import { paramDefs, REGISTRY } from './registry';
import type { GraphNode, NodeId, NodeType, Project } from './types';

// The canvas's grid (its dots): cards placed by the app stand on it, and a dragged card snaps to it.
export const GRID = 16;
export const onGrid = (v: number) => Math.round(v / GRID) * GRID;
// tidy's column pitch (one column right of a node is COLUMN further on) and the least gap between its rows
export const COLUMN = 240;
const GAP = 48;

// A card's size on the canvas (src/ui/NodeCard.tsx and its rules in app.css): 176 wide; a 28 px header, a picture's
// 99 px thumbnail or a number's 32 px trace, a 22 px row per param it shows and a code or text node's + variable row,
// and 6 px below.
export const CARD_W = 176, HEAD = 28, THUMB = 99;
const TRACE = 32, ROW = 22, FOOT = 6;
const BARE = HEAD + THUMB + FOOT;   // a picture card with no rows (out's)
export const cardHeight = (n: GraphNode) =>
  HEAD + (REGISTRY[n.type].family === 'picture' ? THUMB : TRACE) + ROW * (paramDefs(n).length + (n.vars ? 1 : 0)) + FOOT;

type Box = { x: number; y: number; h: number };
const box = (n: GraphNode): Box => ({ x: n.x, y: n.y, h: cardHeight(n) });
const covers = (a: Box, b: Box) => a.x < b.x + CARD_W && b.x < a.x + CARD_W && a.y < b.y + b.h && b.y < a.y + a.h;

// steps of two grid points round a point, nearest first, out to 30 steps
const STEP = 2 * GRID;
const AROUND = Array.from({ length: 61 * 61 }, (_, k) => [(k % 61) - 30, Math.floor(k / 61) - 30])
  .sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2));

// Where a new card of `type` should go, asked for at (x, y): the grid point nearest it if no card is in the way, else
// the nearest point round that, STEP apart, where it overlaps none.
// ponytail: looks 960 px out at most, then gives up and returns the grid point; widen AROUND if a graph ever fills that.
export function freeSpot(p: Project, type: NodeType, x: number, y: number): { x: number; y: number } {
  const fresh = addNode(p, type, 0, 0);
  const h = fresh.id ? cardHeight(fresh.project.nodes[fresh.id]) : 0;   // refused: the project is full, nothing is placed
  const boxes = Object.values(p.nodes).map(box);
  const x0 = onGrid(x), y0 = onGrid(y);
  for (const [i, j] of AROUND) {
    const at = { x: x0 + i * STEP, y: y0 + j * STEP, h };
    if (!boxes.some((b) => covers(b, at))) return { x: at.x, y: at.y };
  }
  return { x: x0, y: y0 };
}

// After `node` was dropped on a wire into `to`: if its card overlaps another, every other node at or right of `to`
// moves one column right.
export function makeRoom(p: Project, node: NodeId, to: NodeId): Project {
  const others = Object.keys(p.nodes).filter((id) => id !== node);
  const dropped = box(p.nodes[node]);
  if (!others.some((id) => covers(dropped, box(p.nodes[id])))) return p;
  const x = p.nodes[to].x;
  return others.reduce((q, id) => (p.nodes[id].x >= x ? setPosition(q, id, p.nodes[id].x + COLUMN, p.nodes[id].y) : q), p);
}

// Sets every node's x and y on a grid. A node's column is one past the furthest node wired into it, by picture or
// number wire, so every wire runs left to right. Picture rows: a node shares its first input's row, and each
// further input, then each map wired into its params, opens a new row below; pictures that do not reach out follow
// in rows of their own, and number nodes sit below all of them, stacked by column. A row starts on the grid at least a
// gap below the tallest card of the row above (never less tall than a picture card with no rows, so plain rows stay 192
// apart).
export function tidy(p: Project): Project {
  const held = Object.keys(p.frames ?? {}).map((id) => [id, framed(p, id)] as const);   // what each frame held before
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
  for (const [id, r] of row) tallest[r] = Math.max(tallest[r] ?? BARE, cardHeight(p.nodes[id]));
  const top = [0];
  for (let r = 1; r < tallest.length; r++) top[r] = Math.ceil((top[r - 1] + (tallest[r - 1] ?? BARE) + GAP) / GRID) * GRID;

  const nodes = { ...p.nodes };
  let moved = false;
  for (const [id, n] of Object.entries(p.nodes)) {
    const x = colOf(id) * COLUMN, y = top[row.get(id)!];
    if (n.x !== x || n.y !== y) { nodes[id] = { ...n, x, y }; moved = true; }
  }
  // then each frame that held nodes goes round them where they are now; one that held none stays
  return held.reduce((r, [id, ids]) => (ids.length ? setFrame(r, id, frameAround(r, ids)) : r), moved ? { ...p, nodes } : p);
}

// A frame fitted round nodes: their cards' bounding box, with 32 px of room each side and 48 above for its name.
const ROOM = 32, NAME_ROOM = 48;
export function frameAround(p: Project, ids: NodeId[]): { x: number; y: number; w: number; h: number } {
  const boxes = ids.map((id) => box(p.nodes[id]));
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + CARD_W)), bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x - ROOM, y: y - NAME_ROOM, w: right - x + 2 * ROOM, h: bottom - y + NAME_ROOM + ROOM };
}
