import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { keysAt } from '../model/params';
import type { GraphNode } from '../model/types';
import { setKeyList } from './actions';
import { clock, store } from './store';

const W = 248, H = 96, PAD = 6;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const px = (t: number) => PAD + t * (W - 2 * PAD);
const py = (v: number) => PAD + (1 - v) * (H - 2 * PAD);
const NUDGE: Record<string, [number, number]> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, 0.01], ArrowDown: [0, -0.01] };

// A keys node's curve over the clip: left is the start, right the end, up is 1.
export function KeysEditor({ node }: { node: GraphNode }) {
  const keys = node.keys ?? [];
  const [sel, setSel] = useState<number | null>(null);
  const dragging = useRef(false);
  const head = useRef<SVGLineElement>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const x = String(px(clamp01(clock.t / store.get().project.duration)));
      head.current?.setAttribute('x1', x);
      head.current?.setAttribute('x2', x);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  // replaces key i (adds one when i is null) and keeps it selected through the sort; a refused list changes nothing
  const put = (i: number | null, t: number, v: number) => {
    const k = { t: clamp01(t), v: clamp01(v) };
    const next = [...keys.filter((_, j) => j !== i), k].sort((a, b) => a.t - b.t);
    if (setKeyList(node.id, next)) setSel(next.indexOf(k));
  };
  const at = (e: PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left - PAD) / (W - 2 * PAD), 1 - (e.clientY - r.top - PAD) / (H - 2 * PAD)];
  };
  // the curve holds its first value before the first key and its last after the last, as keysAt does
  const line = keys.length ? [{ t: 0, v: keys[0].v }, ...keys, { t: 1, v: keys[keys.length - 1].v }] : [{ t: 0, v: 0 }, { t: 1, v: 0 }];

  return (
    <svg className="keys" width={W} height={H} tabIndex={0} aria-label="keys"
      onPointerDown={(e) => {
        e.currentTarget.focus();
        e.currentTarget.setPointerCapture(e.pointerId);
        dragging.current = true;
        const hit = (e.target as Element).getAttribute('data-i');
        if (hit !== null) setSel(Number(hit));
        else put(null, ...at(e));
      }}
      onPointerMove={(e) => { if (dragging.current && sel !== null) put(sel, ...at(e)); }}
      onLostPointerCapture={() => { dragging.current = false; }}
      onKeyDown={(e) => {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault(); e.stopPropagation();   // here these keys remove a point, never the node
          if (sel !== null && keys[sel]) { setKeyList(node.id, keys.filter((_, j) => j !== sel)); setSel(null); }
          return;
        }
        // Enter adds a point at the playhead, on the curve; PageUp and PageDown step through the points
        if (e.key === 'Enter') {
          e.preventDefault();
          const t = clamp01(clock.t / store.get().project.duration);
          return put(null, t, keysAt(keys, t));
        }
        if ((e.key === 'PageUp' || e.key === 'PageDown') && keys.length) {
          e.preventDefault();
          const up = e.key === 'PageUp';
          if (sel === null) { if (!up) setSel(0); return; }
          return setSel(Math.min(keys.length - 1, Math.max(0, sel + (up ? -1 : 1))));
        }
        const d = NUDGE[e.key];
        if (!d || !keys.length) return;
        e.preventDefault();
        if (sel === null || !keys[sel]) return setSel(0);
        const k = keys[sel], f = e.shiftKey ? 10 : 1;
        put(sel, k.t + d[0] * f, k.v + d[1] * f);
      }}>
      <polyline points={line.map((k) => `${px(k.t)},${py(k.v)}`).join(' ')} />
      <line ref={head} className="head" y1={0} y2={H} />
      {keys.map((k, i) => <circle key={i} data-i={i} className={i === sel ? 'on' : undefined} cx={px(k.t)} cy={py(k.v)} r={5} />)}
    </svg>
  );
}
