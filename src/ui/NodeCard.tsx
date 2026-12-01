import { Handle, Position, type NodeProps } from '@xyflow/react';
import { REGISTRY } from '../model/registry';
import type { NodeId, Project } from '../model/types';
import { remove, shownParams } from './actions';
import { Icon } from './icons';
import { registerThumb, registerValue } from './preview';
import { useApp } from './store';

// a node's name on screen: its label, numbered from the second node of the same type on ("kick", "kick 2")
const names = new WeakMap<Project['nodes'], Record<NodeId, string>>();
export function nameOf(p: Project, id: NodeId): string {
  let all = names.get(p.nodes);
  if (!all) {
    const seen: Record<string, number> = {};
    all = {};
    for (const n of Object.values(p.nodes)) {
      const k = (seen[n.type] = (seen[n.type] ?? 0) + 1);
      all[n.id] = k === 1 ? REGISTRY[n.type].label : `${REGISTRY[n.type].label} ${k}`;
    }
    names.set(p.nodes, all);
  }
  return all[id] ?? '';
}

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
      </> : (
        <div className="name">{name}<span className="value" ref={(el) => registerValue(id, el)} />{out}</div>
      )}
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
      {selected && id !== 'source' && id !== 'out' &&
        <button className="remove nodrag nopan" aria-label="remove" onClick={(e) => { e.stopPropagation(); remove(id); }}>
          <Icon name="close" size={14} />
        </button>}
    </div>
  );
}
