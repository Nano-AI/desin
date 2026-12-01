import type { ReactNode } from 'react';
import type { ParamDef } from '../model/registry';
import type { NodeId, Param } from '../model/types';
import { setSlider, toggleRamp } from './actions';

// marks: the names of the two handles (start/end, low/high, dark/bright), or null for one handle.
// ramp: whether the change-over-time toggle is offered.
export function Slider({ node, def, param, marks, ramp, children }: {
  node: NodeId; def: ParamDef; param: Param; marks: [string, string] | null; ramp: boolean; children?: ReactNode;
}) {
  // too many steps to hit a value by dragging: a number box sits next to the slider
  const fine = (def.max - def.min) / def.step > 1000;
  const range = (which: 'start' | 'end', name: string) => {
    const value = param[which] ?? param.start;
    const commit = (el: HTMLInputElement) => {
      if (el.value.trim() !== '' && Number(el.value) !== value) setSlider(node, def.name, { [which]: Number(el.value) });
      el.value = String(value);
    };
    return <>
      <input type="range" aria-label={name} min={def.min} max={def.max} step={def.step} value={value}
        onChange={(e) => setSlider(node, def.name, { [which]: Number(e.target.value) })} />
      {fine && <input key={value} className="exact" type="number" aria-label={name} min={def.min} max={def.max} step={def.step}
        defaultValue={value} onBlur={(e) => commit(e.target)} onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget)} />}
    </>;
  };
  return (
    <div className="slider" role="group" aria-label={def.name}>
      <span>{def.name}</span>
      {ramp && <button aria-label="change over time" aria-pressed={param.end !== null} onClick={() => toggleRamp(node, def.name)}>↗</button>}
      {children}
      {marks === null ? <div className="track">{range('start', def.name)}</div> : <>
        <label className="track">{marks[0]}{range('start', `${def.name} ${marks[0]}`)}</label>
        <label className="track">{marks[1]}{range('end', `${def.name} ${marks[1]}`)}</label>
      </>}
    </div>
  );
}
