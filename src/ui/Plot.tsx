import { useEffect, useMemo, useRef } from 'react';
import { compile } from '../model/expr';
import { samples } from '../model/params';
import type { GraphNode } from '../model/types';
import { nameOf } from './actions';
import { timing } from './media';
import { clock, store, useApp } from './store';

const H = 96, PAD = 6, N = 240;
const label = (v: number) => (Math.abs(v) > 1e6 ? v.toExponential(1) : v.toFixed(2));

// Samples as the polyline's points (x the sample's index, y 0 at the top to 1 at the bottom) and the range's labels. A
// flat curve, or one whose range is too wide to subtract, sits in the middle.
export function curve({ values, lo, hi }: { values: number[]; lo: number; hi: number }): { points: string; hi: string; lo: string } {
  const span = hi - lo;
  const y = (v: number) => (span > 0 && Number.isFinite(span) ? (hi - v) / span : 0.5);
  return { points: values.map((v, i) => `${i},${y(v)}`).join(' '), hi: label(hi), lo: label(lo) };
}

// A number node's value over the whole clip, low at the bottom and high at the top, with the playhead across it. While
// a formula does not compile, the last curve that did stays, grey.
export function Plot({ node }: { node: GraphNode }) {
  const project = useApp((s) => s.project);
  const song = useApp((s) => s.mediaVersion);   // the song's hits, which timing() reads
  const now = useMemo(() => samples(project, node.id, timing(), N), [project, song, node.id]);
  const broken = node.type === 'code' && !compile(node.code ?? '', node.vars).ok;
  const good = useRef(now);
  if (!broken) good.current = now;
  const shown = curve(good.current);
  const head = useRef<SVGLineElement>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const x = `${Math.min(1, Math.max(0, clock.t / store.get().project.duration)) * 100}%`;
      head.current?.setAttribute('x1', x);
      head.current?.setAttribute('x2', x);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <svg className={broken ? 'plot broken' : 'plot'} width="100%" height={H} role="img" aria-label={`${nameOf(project, node.id)} over time`}>
      <svg y={PAD} height={H - 2 * PAD} viewBox={`0 0 ${N} 1`} preserveAspectRatio="none">
        <polyline points={shown.points} />
      </svg>
      <text className="hi" x="100%" dx={-4} y={12}>{shown.hi}</text>
      <text className="lo" x="100%" dx={-4} y={H - 4}>{shown.lo}</text>
      <line ref={head} className="head" y1={0} y2={H} />
    </svg>
  );
}
