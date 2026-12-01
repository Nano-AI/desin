import { Handle, Position, type NodeProps } from '@xyflow/react';
import { REGISTRY } from '../model/registry';
import { nameOf, remove, shownParams } from './actions';
import { Icon } from './icons';
import { registerThumb, registerTrace, registerValue } from './preview';
import { useApp } from './store';
import { Tip } from './Tip';

const THUMB_H = 81;

export function NodeCard({ id }: NodeProps) {
  const project = useApp((s) => s.project);
  const selected = useApp((s) => s.selected === id);
  const node = project.nodes[id];
  if (!node) return null;   // removed; the canvas drops it on its next render
  const def = REGISTRY[node.type];
  const picture = def.family === 'picture';
  const name = nameOf(project, id);
  const out = node.type !== 'out' &&
    <Handle id="out" type="source" position={Position.Right} className={`port ${def.family}`}
      style={picture ? { top: 1 + THUMB_H / 2 } : undefined} />;
  return (
    <div className={`card ${def.family}`}>
      {picture ? <>
        <canvas ref={(c) => registerThumb(id, c)} width={288} height={162} />
        <div className="name">{name}</div>
        {node.inputs.map((_, i) => (
          <Handle key={i} id={`in${i}`} type="target" position={Position.Left} className="port picture"
            style={{ top: 1 + (THUMB_H * (i + 1)) / (node.inputs.length + 1) }} />
        ))}
        {out}
      </> : <>
        <div className="name">{name}<span className="value" ref={(el) => registerValue(id, el)} />{out}</div>
        <canvas className="trace" ref={(c) => registerTrace(id, c)} width={264} height={48} />
      </>}
      {shownParams(node).map((d) => {
        const from = node.params[d.name].from;
        const kind = from === null ? '' : ` from-${REGISTRY[project.nodes[from].type].family}`;
        return (
          <div key={d.name} className="row">
            <Handle id={`p:${d.name}`} type="target" position={Position.Left} className={`port param${d.map ? ' map' : ''}${kind}`} />
            {d.name}
          </div>
        );
      })}
      {selected && id !== 'source' && id !== 'out' && <Tip label="remove">
        <button className="remove nodrag nopan" aria-label="remove" onClick={(e) => { e.stopPropagation(); remove(id); }}>
          <Icon name="close" size={14} />
        </button>
      </Tip>}
    </div>
  );
}
