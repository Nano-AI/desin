import { REGISTRY } from '../model/registry';
import type { GraphNode } from '../model/types';
import { remove, setSignalRange, setSlider } from './actions';

export function SignalChip({ signal, duration }: { signal: GraphNode; duration: number }) {
  const { id, range } = signal;
  const { label, params } = REGISTRY[signal.type];
  // the two handles never cross: each stops at the other
  const handle = (i: 0 | 1, r: [number, number]) => (
    <label>{i ? 'to' : 'from'}<input type="range" min={0} max={duration} step={0.01} value={r[i]}
      onChange={(e) => { const v = Number(e.target.value); setSignalRange(id, i ? [r[0], Math.max(v, r[0])] : [Math.min(v, r[1]), r[1]]); }} /></label>
  );
  return (
    <div className="slider chip" role="group" aria-label={label}>
      <span>{label}</span>
      <button aria-label="time range" aria-pressed={range !== null} onClick={() => setSignalRange(id, range ? null : [0, duration])}>↔</button>
      <button aria-label="remove" onClick={() => remove(id)}>×</button>
      {params.map((d) => (
        <label key={d.name}>{d.name}<input type="range" min={d.min} max={d.max} step={d.step} value={signal.params[d.name].start}
          onChange={(e) => setSlider(id, d.name, { start: Number(e.target.value) })} /></label>
      ))}
      {range && <>{handle(0, range)}{handle(1, range)}</>}
    </div>
  );
}
