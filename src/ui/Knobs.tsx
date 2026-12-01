import { REGISTRY } from '../model/registry';
import { Slider } from './Slider';
import { useApp } from './store';

export function Knobs() {
  const node = useApp((s) => (s.selected ? s.project.nodes[s.selected] : null));
  const defs = node ? REGISTRY[node.type].params : [];
  if (!node || !defs.length) return null;
  return (
    <div className="knobs">
      {defs.map((d) => <Slider key={d.name} node={node.id} def={d} param={node.params[d.name]} />)}
    </div>
  );
}
