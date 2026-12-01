import { useEffect, useMemo, useRef } from 'react';
import { compile } from '../model/expr';
import { samples } from '../model/params';
import type { GraphNode } from '../model/types';
import { nameOf } from './actions';
import { timing } from './media';
import { clock, store, useApp } from './store';

const H = 96, PAD = 6, N = 240;

// A number node's value over the whole clip, low at the bottom and high at the top, with the playhead across it. While
// a formula does not compile, the last curve that did stays, grey.
export function Plot({ node }: { node: GraphNode }) {
  const project = useApp((s) => s.project);
  const song = useApp((s) => s.mediaVersion);   // the song's hits, which timing() reads
  const now = useMemo(() => samples(project, node.id, timing(), N), [project, song, node.id]);
  const broken = node.type === 'code' && !compile(node.code ?? '').ok;
  const good = useRef(now);
  if (!broken) good.current = now;
  const { values, lo, hi } = good.current;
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

  // a flat line sits in the middle
  const y = (v: number) => (hi > lo ? (hi - v) / (hi - lo) : 0.5);
  return (
    <svg className={broken ? 'plot broken' : 'plot'} width="100%" height={H} role="img" aria-label={`${nameOf(project, node.id)} over time`}>
      <svg y={PAD} height={H - 2 * PAD} viewBox={`0 0 ${N} 1`} preserveAspectRatio="none">
        <polyline points={values.map((v, i) => `${i},${y(v)}`).join(' ')} />
      </svg>
      <text className="hi" x="100%" dx={-4} y={12}>{hi.toFixed(2)}</text>
      <text className="lo" x="100%" dx={-4} y={H - 4}>{lo.toFixed(2)}</text>
      <line ref={head} className="head" y1={0} y2={H} />
    </svg>
  );
}
