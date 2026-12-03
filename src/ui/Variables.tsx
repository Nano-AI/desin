import { useEffect, useRef } from 'react';
import { MAX_VARS } from '../model/expr';
import { paramDefs } from '../model/registry';
import type { GraphNode, NodeId } from '../model/types';
import { addVariable, hinted, removeVariable, renameVariable, unwire, wire, wireOptions } from './actions';
import { Icon } from './icons';
import { Slider } from './Slider';
import { Tip } from './Tip';
import { WireList } from './WireList';

const ADD = hinted('A code node holds up to 8 variables.');
// Add variable at eight: drawn as a disabled button is, but still focusable, so a keyboard reaches its hint
const FULL = { color: 'var(--text-2)', cursor: 'default', borderColor: 'var(--line)', scale: 'none', opacity: 1 };

// A variable's name, typed: committed on Enter or on leaving the field, put back on Escape or when the name is refused
// (which says why). It follows the name, so a row that now shows another variable shows that one's.
function NameField({ node, name }: { node: NodeId; name: string }) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { field.current!.value = name; }, [name]);
  const commit = (el: HTMLInputElement) => {
    const to = el.value.trim();
    if (to !== name && !renameVariable(node, name, to)) el.value = name;
  };
  return (
    <input ref={field} className="name" type="text" aria-label={`${name} name`} defaultValue={name} maxLength={12} spellCheck={false}
      autoComplete="off" onBlur={(e) => commit(e.target)}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(e.currentTarget); else if (e.key === 'Escape') e.currentTarget.value = name; }} />
  );
}

// A code node's variables, a row each: its name, its value or what is wired in, and remove; then Add variable. Rows are
// keyed by place, so a field keeps focus while its variable is renamed.
export function Variables({ node }: { node: GraphNode }) {
  const defs = paramDefs(node), full = defs.length >= MAX_VARS;
  return (
    <section className="vars">
      <h3>Variables</h3>
      {defs.length === 0 && <p>Add a variable, or drag a number's dot onto this node's + pin.</p>}
      {defs.map((d, i) => {
        const prm = node.params[d.name], at = { node: node.id, param: d.name };
        const name = <NameField node={node.id} name={d.name} />;
        const select = <WireList label={`${d.name} wire`} value={prm.from} options={wireOptions(at)}
          onChange={(id) => (id === null ? unwire(at) : wire(id, at))} />;
        const remove = <Tip label="remove">
          <button aria-label={`remove ${d.name}`} onClick={() => removeVariable(node.id, d.name)}><Icon name="close" size={14} /></button>
        </Tip>;
        // a wired number is used as it is: there is no value of its own to set
        return prm.from === null
          ? <Slider key={i} node={node.id} def={d} param={prm} marks={null} ramp={false} label={name}>{select}{remove}</Slider>
          : <div key={i} className="slider" role="group" aria-label={d.name}><div className="head">{name}{select}{remove}</div></div>;
      })}
      <button className="add" aria-disabled={full} style={full ? FULL : undefined} onClick={full ? undefined : () => addVariable(node.id)}
        {...ADD}>
        <Icon name="plus" size={16} /><span>Add variable</span>
      </button>
    </section>
  );
}
