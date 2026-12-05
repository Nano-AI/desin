import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { ParamDef } from '../model/registry';
import type { NodeId, Param } from '../model/types';
import { hinted, setSlider, snap, toggleRamp } from './actions';
import { Icon } from './icons';
import { shouldCommit } from './Timeline';

type Range = Pick<ParamDef, 'min' | 'max' | 'step'>;
// the change-over-time toggle shows its word, so it needs no tooltip; its sentence goes in the hint line
const RAMP = hinted('Change this from the start of the clip to the end.');

// a slider's value as shown: integers for whole steps, two decimals otherwise
export const format = (v: number, step: number) => (step >= 1 ? String(Math.round(v)) : v.toFixed(2));

// The value, typed: committed on Enter or on leaving the box, put back on Escape. It follows the slider.
function ValueBox({ value, def, label, onCommit }: { value: number; def: Range; label: string; onCommit(v: number): void }) {
  const box = useRef<HTMLInputElement>(null);
  const shown = format(value, def.step);
  useEffect(() => { box.current!.value = shown; }, [shown]);
  const commit = (el: HTMLInputElement) => {
    if (shouldCommit(el.value, shown)) onCommit(snap(Number(el.value), def));
    el.value = shown;
  };
  return (
    <input ref={box} className="exact" type="number" aria-label={label} min={def.min} max={def.max} step={def.step} defaultValue={shown}
      onBlur={(e) => commit(e.target)}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(e.currentTarget); else if (e.key === 'Escape') e.currentTarget.value = shown; }} />
  );
}

// marks: the names of the two handles (start/end, low/high, dark/bright), or null for one handle.
// ramp: whether the change-over-time toggle is offered.
// label: shown in place of its name (a code node's variable: a field to rename it).
// children: put in the head, after the toggle; below: put under the head (what is wrong with its formula).
export function Slider({ node, def, param, marks, ramp, label, below, children }: {
  node: NodeId; def: ParamDef; param: Param; marks: [string, string] | null; ramp: boolean; label?: ReactNode; below?: ReactNode; children?: ReactNode;
}) {
  // too many steps to set by dragging: the value box alone, beside the name (only number nodes have these, with one mark)
  const wide = (def.max - def.min) / def.step > 1000;
  const box = (which: 'start' | 'end', name: string) => (
    <ValueBox value={param[which] ?? param.start} def={def} label={`${name} value`}
      onCommit={(v) => setSlider(node, def.name, { [which]: v })} />
  );
  const row = (which: 'start' | 'end', name: string, mark: string | null) => {
    const value = param[which] ?? param.start;
    // --f: how far along the track is filled
    const fill = { '--f': (value - def.min) / (def.max - def.min) } as CSSProperties;
    return (
      <div className="row">
        {mark && <span>{mark}</span>}
        <input type="range" aria-label={name} min={def.min} max={def.max} step={def.step} value={value} style={fill}
          onChange={(e) => setSlider(node, def.name, { [which]: Number(e.target.value) })} />
        {box(which, name)}
      </div>
    );
  };
  return (
    <div className="slider" role="group" aria-label={def.name}>
      <div className="head">
        {label ?? <span>{def.name}</span>}
        {wide && box('start', def.name)}
        {ramp && <button className="ramp" aria-pressed={param.end !== null} onClick={() => toggleRamp(node, def.name)} {...RAMP}>
          <Icon name="ramp" size={16} /><span>Over time</span>
        </button>}
        {children}
      </div>
      {below}
      {wide ? null : marks === null ? row('start', def.name, null) : <>
        {row('start', `${def.name} ${marks[0]}`, marks[0])}
        {row('end', `${def.name} ${marks[1]}`, marks[1])}
      </>}
    </div>
  );
}
