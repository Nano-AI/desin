import { useEffect, useState } from 'react';
import { layout } from '../model/layout';
import { REGISTRY } from '../model/registry';
import type { Edge } from '../model/types';
import { remove, select } from './actions';
import { Picker } from './Picker';
import { registerThumb } from './preview';
import { store, useApp } from './store';

// the strip's fixed grid: a column per layout col, a row per layout row (and lane)
const W = 144, H = 81, GAP = 56, ROW = 120, PAD = 16, BEND = 8;
const left = (col: number) => PAD + col * (W + GAP);
const top = (row: number) => PAD + row * ROW;
const mid = (row: number) => top(row) + H / 2;

export function Graph() {
  const project = useApp((s) => s.project);
  const selected = useApp((s) => s.selected);
  const [edge, setEdge] = useState<Edge | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest('dialog')) return;   // the picker handles its own keys
      const { selected, exporting } = store.get();
      if (exporting) return;   // the interface is inert while exporting
      if (e.key === 'Escape') select(null);
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !t?.closest('input')) remove(selected);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const { nodes, wires, cols, rows } = layout(project);
  const at = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const lines = wires.map((w) => {
    const a = at[w.from], b = at[w.to];
    const x1 = left(a.col) + W, x2 = left(b.col), y1 = mid(a.row), y2 = mid(b.row), yl = mid(w.lane);
    // out of the left node, along its lane, into the right node
    const points = `${x1},${y1} ${x1 + BEND},${y1} ${x1 + BEND},${yl} ${x2 - BEND},${yl} ${x2 - BEND},${y2} ${x2},${y2}`;
    return { key: `${w.to}:${w.index}`, edge: { to: w.to, index: w.index }, lane: w.lane, cx: (x1 + x2) / 2, points };
  });
  // reading order (row by row, left to right), so Tab walks the strip the way it reads
  const items = [
    ...nodes.map((n) => ({ row: n.row, x: left(n.col), el: (
      <button key={n.id} className="node" aria-pressed={n.id === selected} style={{ left: left(n.col), top: top(n.row) }}
        onClick={() => select(n.id === selected ? null : n.id)}>
        <canvas ref={(c) => registerThumb(n.id, c)} width={W * 2} height={H * 2} />
        {REGISTRY[project.nodes[n.id].type].label}
      </button>
    ) })),
    ...lines.map((l) => ({ row: l.lane, x: l.cx, el: (
      <button key={l.key} className="add" aria-label="add" style={{ left: l.cx - 14, top: mid(l.lane) - 14 }}
        onClick={() => setEdge(l.edge)}>+</button>
    ) })),
  ].sort((a, b) => a.row - b.row || a.x - b.x);

  return (
    <div className="graph">
      <div className="strip" style={{ width: left(cols) - GAP + PAD, height: top(rows) }}>
        <svg>{lines.map((l) => <polyline key={l.key} points={l.points} />)}</svg>
        {items.map((i) => i.el)}
      </div>
      {edge && <Picker edge={edge} onClose={() => setEdge(null)} />}
    </div>
  );
}
