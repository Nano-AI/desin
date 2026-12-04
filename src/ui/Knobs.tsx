import { useRef } from 'react';
import { MAX_CODE } from '../model/expr';
import { REGISTRY } from '../model/registry';
import type { Edge, NodeId, Port } from '../model/types';
import { nameOf, setTemplate, shownParams, unwire, wire, wireOptions } from './actions';
import { CodeEditor, WordList } from './CodeEditor';
import { KeysEditor } from './KeysEditor';
import { Plot } from './Plot';
import { Slider } from './Slider';
import { useApp } from './store';
import { Variables } from './Variables';
import { WireList } from './WireList';
import { HINT } from './words';

// Every wire can be made and removed here, without dragging: the list holds what the graph accepts at this spot.
const wireList = (at: Edge | Port, label: string, value: NodeId | null) => (
  <WireList label={label} value={value} options={wireOptions(at)} onChange={(id) => (id === null ? unwire(at) : wire(id, at))} />
);

export function Knobs() {
  const project = useApp((s) => s.project);
  const selected = useApp((s) => s.selected);
  const formula = useRef<HTMLTextAreaElement>(null);   // a code node's formula box, which its word list types into
  const node = selected ? project.nodes[selected] : null;
  if (!node) return (
    <div className="knobs">
      <div className="title">
        <h2>Nothing selected</h2>
        <p>Click a node to change its settings.</p>
        <p>Drag from a dot on one node to a dot on another to connect them.</p>
        <p>Right-click the canvas, or press Add, to add a node.</p>
      </div>
    </div>
  );
  const def = REGISTRY[node.type];
  const name = nameOf(project, node.id);
  return (
    <div className="knobs" role="group" aria-label={name}>
      <div className="title"><h2>{name}</h2><p>{HINT[node.type]}</p></div>
      {def.family === 'number' && node.type !== 'keys' && <Plot key={node.id} node={node} />}
      {/* a picture input's row reads like a slider's: its name, then what is wired in; the list is named as it reads */}
      {node.inputs.map((from, i) => {
        const label = node.inputs.length > 1 ? `picture ${i + 1}` : 'picture';
        return <div key={i} className="slider"><div className="head"><span>{label}</span>{wireList({ to: node.id, index: i }, label, from)}</div></div>;
      })}
      {node.type === 'keys' && <KeysEditor key={node.id} node={node} />}
      {/* a code or text node's variables, with their names, above the formula or the text that reads them */}
      {node.vars && <Variables key={`vars-${node.id}`} node={node} />}
      {node.type === 'code' && <CodeEditor ref={formula} node={node} />}
      {node.type === 'text' && <section className="template">
        <h3>Text</h3>
        <textarea aria-label="Text" spellCheck={false} wrap="off" rows={Math.min(12, Math.max(3, (node.text ?? '').split('\n').length))}
          maxLength={MAX_CODE} value={node.text ?? ''} onChange={(e) => setTemplate(node.id, e.target.value)} />
      </section>}
      {node.type !== 'code' && shownParams(node).filter((d) => !node.vars?.includes(d.name)).map((d) => {
        const prm = node.params[d.name];
        const from = prm.from === null ? null : REGISTRY[project.nodes[prm.from].type].family;
        const select = wireList({ node: node.id, param: d.name }, `${d.name} wire`, prm.from);
        // a map has no slider, and a number node uses a wired number as it is
        if (d.map || (def.family === 'number' && from !== null)) {
          return <div key={d.name} className="slider" role="group" aria-label={d.name}><div className="head"><span>{d.name}</span>{select}</div></div>;
        }
        const marks: [string, string] | null = def.family === 'number' ? null
          : from === 'picture' ? ['dark', 'bright'] : from === 'number' ? ['low', 'high'] : prm.end !== null ? ['start', 'end'] : null;
        return (
          <Slider key={d.name} node={node.id} def={d} param={prm} marks={marks} ramp={def.family === 'picture' && from === null}>
            {select}
          </Slider>
        );
      })}
      {/* the word list is reference: last, after the inputs a formula reads */}
      {node.type === 'code' && <WordList node={node} formula={formula} />}
    </div>
  );
}
