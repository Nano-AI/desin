import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { createContext, useContext, useEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import { HEAD, THUMB } from '../model/layout';
import { REGISTRY } from '../model/registry';
import type { NodeId } from '../model/types';
import { hint, hinted, nameOf, remove, scrub, shownParams } from './actions';
import { Icon } from './icons';
import { registerThumb, registerTrace, registerValue } from './preview';
import { format } from './Slider';
import { store, useApp } from './store';
import { Tip } from './Tip';
import { GROUP, HINT } from './words';

const OUT = hinted("Drag to another node's dot to connect.");
const PICTURE_IN = hinted('Takes a picture.');
const NUMBER_IN = hinted('Takes a number, so it changes over time.');
const MAP_IN = hinted('Takes a picture, used as a map.');
const PLUG = { code: hinted('Drop a number here to use it in the code by name.'), text: hinted('Drop a number here to use it in the text by name.') };

// while a wire is being dragged, the pins it may be dropped on, as "<node id> <handle id>" (see wireTargets); else null
export const Fits = createContext<Set<string> | null>(null);

// A value dragged sideways. It changes once the pointer has moved 3 px, so a click still selects the card; pressing or
// letting go of Shift carries on from the value reached, at the new speed.
function startScrub(e: PointerEvent<HTMLElement>, node: NodeId, name: string, start: number): void {
  if (e.button !== 0) return;
  const el = e.currentTarget;
  let x0 = e.clientX, from = start, fine = e.shiftKey, moved = false;
  el.setPointerCapture(e.pointerId);
  const move = (m: globalThis.PointerEvent) => {
    if (!moved && Math.abs(m.clientX - x0) < 3) return;
    moved = true;
    if (m.shiftKey !== fine) {
      fine = m.shiftKey; x0 = m.clientX;
      from = store.get().project.nodes[node]?.params[name]?.start ?? from;
    }
    scrub(node, name, from, m.clientX - x0, fine);
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('lostpointercapture', () => el.removeEventListener('pointermove', move), { once: true });
}

// A node, top to bottom: a header with its group's mark, its name and, for a number, its value now; its picture or
// its trace; then a row per param it shows, with the param's pin, name and value; a code or text node's last row is an
// empty pin that takes a number as a new variable.
export function NodeCard({ id }: NodeProps) {
  const project = useApp((s) => s.project);
  const selected = useApp((s) => s.selected === id);
  const node = project.nodes[id];
  // The library finds a card's pins again only when the card changes size. A renamed variable's pin keeps its place
  // under a new id (and an undo can do the same), so it is told, or the wire into that pin would be lost from view.
  const update = useUpdateNodeInternals();
  const pins = node ? shownParams(node).map((d) => d.name).join(' ') : '';
  const was = useRef(pins);
  useEffect(() => {
    if (was.current !== pins) { was.current = pins; update(id); }
  }, [pins, id, update]);
  // a pin a dragged wire may be dropped on, and a card holding one, are marked `fits`; the rest fade (app.css)
  const fits = useContext(Fits);
  const fit = (pin: string) => (fits?.has(`${id} ${pin}`) ? ' fits' : '');
  // ponytail: every card reads the whole set once per drag, O(cards x pins); index it by node if big graphs stall at drag start
  const holds = fits && [...fits].some((k) => k.startsWith(`${id} `));
  // a card taken away under the pointer (undo, redo, New, Open) hears no pointer leave: its sentence goes with it
  const pointed = useRef(false);
  useEffect(() => () => { if (pointed.current) hint(null); }, []);
  if (!node) return null;   // removed; the canvas drops it on its next render
  const def = REGISTRY[node.type];
  const picture = def.family === 'picture';
  const group = node.type === 'source' || node.type === 'out' ? null : def.group;   // in no group of the add menu
  const style = { '--g': group ? `var(--g-${group})` : 'var(--text-2)' } as CSSProperties;
  return (
    <div className={`card ${def.family}${holds ? ' fits' : ''}`} style={style}
      onPointerEnter={() => { pointed.current = true; }} onPointerLeave={() => { pointed.current = false; }}>
      <div className="head" {...hinted(HINT[node.type])}>
        <Icon name={group ? GROUP[group].icon : 'film'} size={14} />
        <span className="name">{nameOf(project, id)}</span>
        {!picture && <span className="value" ref={(el) => registerValue(id, el)} />}
      </div>
      {picture
        ? <canvas ref={(c) => registerThumb(id, c)} width={352} height={198} />
        : <canvas className="trace" ref={(c) => registerTrace(id, c)} width={320} height={64} />}
      {node.inputs.map((_, i) => (
        <Handle key={i} id={`in${i}`} type="target" position={Position.Left} className={`port picture${fit(`in${i}`)}`} {...PICTURE_IN}
          style={{ top: HEAD + (THUMB * (i + 1)) / (node.inputs.length + 1) }} />
      ))}
      {node.type !== 'out' && <Handle id="out" type="source" position={Position.Right} className={`port ${def.family}${fit('out')}`} {...OUT}
        style={{ top: picture ? HEAD + THUMB / 2 : HEAD / 2 }} />}
      {shownParams(node).map((d) => {
        const { start, end, from, code } = node.params[d.name];
        const kind = from === null ? '' : ` from-${REGISTRY[project.nodes[from].type].family}`;
        // only a value of its own, not moving between two marks nor moved by a formula, is dragged
        const free = from === null && code === undefined && end === null && !d.map;
        return (
          <div key={d.name} className="row">
            <Handle id={`p:${d.name}`} type="target" position={Position.Left}
              className={`port param${d.map ? ' map' : ''}${kind}${fit(`p:${d.name}`)}`}
              {...(d.map ? MAP_IN : NUMBER_IN)} />
            <span>{d.name}</span>
            {/* a formula of its own reads as a wired number does, in the number's colour, cut short with an ellipsis */}
            <span className={`value${code === undefined ? kind : ' from-number'}${free ? ' nodrag nopan' : ''}`}
              onPointerDown={free ? (e) => startScrub(e, id, d.name, start) : undefined}>
              {code ?? (from !== null ? nameOf(project, from)
                : d.map ? '' : end === null ? format(start, d.step) : `${format(start, d.step)} → ${format(end, d.step)}`)}
            </span>
          </div>
        );
      })}
      {node.vars && <div className="row" {...PLUG[node.type === 'text' ? 'text' : 'code']}>
        <Handle id="p:+" type="target" position={Position.Left} className={`port param${fit('p:+')}`} />
        <span>+ variable</span>
      </div>}
      {selected && id !== 'source' && id !== 'out' && <Tip label="remove">
        <button className="remove nodrag nopan" aria-label="remove" onClick={(e) => { e.stopPropagation(); remove(id); }}>
          <Icon name="close" size={14} />
        </button>
      </Tip>}
    </div>
  );
}
