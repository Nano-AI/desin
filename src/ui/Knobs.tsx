import { connectParam, connectPicture } from '../model/graph';
import { REGISTRY } from '../model/registry';
import type { Edge, Port } from '../model/types';
import { unwire, wireParam, wirePicture } from './actions';
import { CodeEditor } from './CodeEditor';
import { KeysEditor } from './KeysEditor';
import { nameOf } from './NodeCard';
import { Slider } from './Slider';
import { useApp } from './store';

// Every wire can be made and removed here, without dragging: the list holds what the graph accepts at this spot.
function WireSelect({ at, label }: { at: Edge | Port; label: string }) {
  const p = useApp((s) => s.project);
  const cur = 'to' in at ? p.nodes[at.to].inputs[at.index] : p.nodes[at.node].params[at.param].from;
  // ponytail: asks the graph about every node for every list, O(nodes^2) per panel render; cache per project if 500-node graphs lag
  const ok = (id: string) => id === cur || ('to' in at ? connectPicture(p, id, at) : connectParam(p, id, at)) !== p;
  return (
    <select aria-label={label} value={cur ?? ''}
      onChange={(e) => {
        const id = e.target.value;
        if (!id) unwire(at);
        else if ('to' in at) wirePicture(id, at);
        else wireParam(id, at);
      }}>
      <option value="">none</option>
      {Object.keys(p.nodes).filter(ok).map((id) => <option key={id} value={id}>{nameOf(p, id)}</option>)}
    </select>
  );
}

export function Knobs() {
  const project = useApp((s) => s.project);
  const selected = useApp((s) => s.selected);
  const node = selected ? project.nodes[selected] : null;
  if (!node) return null;
  const def = REGISTRY[node.type];
  if (!node.inputs.length && !def.params.length && node.type !== 'keys') return null;
  return (
    <div className="knobs" role="group" aria-label={nameOf(project, node.id)}>
      {node.inputs.map((_, i) => (
        <div key={i} className="slider input">
          <i className="glyph picture" />
          <WireSelect at={{ to: node.id, index: i }} label={`input ${i + 1}`} />
        </div>
      ))}
      {node.type === 'keys' && <KeysEditor key={node.id} node={node} />}
      {node.type === 'code' && <CodeEditor node={node} />}
      {def.params.map((d) => {
        const prm = node.params[d.name];
        const from = prm.from === null ? null : REGISTRY[project.nodes[prm.from].type].family;
        const select = <WireSelect at={{ node: node.id, param: d.name }} label={`${d.name} wire`} />;
        // a map has no slider, and a number node uses a wired number as it is
        if (d.map || (def.family === 'number' && from !== null)) {
          return <div key={d.name} className="slider" role="group" aria-label={d.name}><span>{d.name}</span>{select}</div>;
        }
        const marks: [string, string] | null = def.family === 'number' ? null
          : from === 'picture' ? ['dark', 'bright'] : from === 'number' ? ['low', 'high'] : prm.end !== null ? ['start', 'end'] : null;
        return (
          <Slider key={d.name} node={node.id} def={d} param={prm} marks={marks} ramp={def.family === 'picture' && from === null}>
            {select}
          </Slider>
        );
      })}
    </div>
  );
}
