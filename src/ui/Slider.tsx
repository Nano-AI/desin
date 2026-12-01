import type { ReactNode } from 'react';
import type { ParamDef } from '../model/registry';
import type { NodeId, Param } from '../model/types';
import { setSlider, toggleRamp } from './actions';

export function Slider({ node, def, param, children }: { node: NodeId; def: ParamDef; param: Param; children?: ReactNode }) {
  const range = (which: 'start' | 'end', name?: string) => (
    <input type="range" aria-label={name} min={def.min} max={def.max} step={def.step} value={param[which] ?? param.start}
      onChange={(e) => setSlider(node, def.name, { [which]: Number(e.target.value) })} />
  );
  return (
    <div className="slider" role="group" aria-label={def.name}>
      <span>{def.name}</span>
      <button aria-label="change over time" aria-pressed={param.end !== null} onClick={() => toggleRamp(node, def.name)}>↗</button>
      {children}
      {param.end === null ? range('start', def.name) : <>
        <label>start{range('start')}</label>
        <label>end{range('end')}</label>
      </>}
    </div>
  );
}
