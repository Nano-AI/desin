import { useRef, useState } from 'react';
import { compile, MAX_CODE } from '../model/expr';
import { MAX_FRAME_NAME } from '../model/graph';
import { REGISTRY, type ParamDef } from '../model/registry';
import type { Edge, GraphNode, NodeId, Port, Project } from '../model/types';
import {
  canFold, foldCode, nameOf, pullFormula, renameFrame, setSliderFormula, setTemplate, shownParams, unwire, wire, wireOptions,
} from './actions';
import { CodeEditor, WordList } from './CodeEditor';
import { Icon } from './icons';
import { KeysEditor } from './KeysEditor';
import { Plot } from './Plot';
import { Slider } from './Slider';
import { useApp } from './store';
import { Variables } from './Variables';
import { WireList } from './WireList';
import { FRAME_HINT, HINT } from './words';

// Every wire can be made and removed here, without dragging: the list holds what the graph accepts at this spot.
const wireList = (at: Edge | Port, label: string, value: NodeId | null) => (
  <WireList label={label} value={value} options={wireOptions(at)} onChange={(id) => (id === null ? unwire(at) : wire(id, at))} />
);

// The formula box is up while the slider holds a formula, or while the box is held open (see Knob).
export const boxShown = (code: string | undefined, held: boolean): boolean => code !== undefined || held;

// A param's row. A slider shows its marks: start and end over the clip, or low and high while a number or its own formula
// moves it (dark and bright for a picture). A map, and a number node's param that a number or a formula fills as it is,
// show only what fills them. Any slider but a variable (which Variables shows) may hold a formula, typed in a box in
// place of the wire list. `open`: the box is held up, from a press of Formula or from focus, until it is left, so an
// empty box (a formula not typed yet, or emptied while typing) stays; `keep`: Formula is being pressed, so leaving the
// box for it does not close it only for the press to open it again.
export function Knob({ project, node, d }: { project: Project; node: GraphNode; d: ParamDef }) {
  const [open, setOpen] = useState(false);
  const keep = useRef(false);
  const prm = node.params[d.name], code = prm.code;
  const number = REGISTRY[node.type].family === 'number';
  const from = prm.from === null ? null : REGISTRY[project.nodes[prm.from].type].family;
  const shown = boxShown(code, open);
  const toggle = !d.map && (
    <button className="word" aria-pressed={shown} onPointerDown={() => { keep.current = true; }} onPointerLeave={() => { keep.current = false; }}
      onClick={() => { keep.current = false; setOpen(!shown); if (shown) setSliderFormula(node.id, d.name, null); }}>
      <Icon name="maths" size={16} /><span>Formula</span>
    </button>
  );
  // emptied, the formula is gone (the model keeps none empty); left empty, the box goes too
  const fill = shown
    ? <textarea className="formula" aria-label={`${d.name} formula`} spellCheck={false} wrap="off" autoFocus={open}
        rows={Math.min(12, (code ?? '').split('\n').length)} maxLength={MAX_CODE} value={code ?? ''}
        onChange={(e) => setSliderFormula(node.id, d.name, e.target.value)} onFocus={() => setOpen(true)}
        onBlur={() => { if (!keep.current) setOpen(false); keep.current = false; }} />
    : wireList({ node: node.id, param: d.name }, `${d.name} wire`, prm.from);
  // the parser's message, as the formula box gives it; a loop works only in a code node
  const c = code === undefined ? null : compile(code);
  const error = !c || (c.ok && !c.loops) ? null : c.ok ? 'Loops need a code node.' : `line ${c.line}: ${c.error}`;
  const below = code !== undefined && (
    <div className="note">
      {error && <span className="error">{error}</span>}
      <button className="word" onClick={() => pullFormula(node.id, d.name)}><Icon name="earlier" size={16} /><span>Pull out as a node</span></button>
    </div>
  );
  if (d.map || (number && (from !== null || shown))) {
    return <div className="slider" role="group" aria-label={d.name}><div className="head"><span>{d.name}</span>{toggle}{fill}</div>{below}</div>;
  }
  const marks: [string, string] | null = number ? null
    : from === 'picture' ? ['dark', 'bright'] : from === 'number' || code !== undefined ? ['low', 'high'] : prm.end !== null ? ['start', 'end'] : null;
  return (
    <Slider node={node.id} def={d} param={prm} marks={marks} ramp={!number && from === null && code === undefined} below={below}>
      {toggle}{fill}
    </Slider>
  );
}

export function Knobs() {
  const project = useApp((s) => s.project);
  const selected = useApp((s) => s.selected);
  const formula = useRef<HTMLTextAreaElement>(null);   // a code node's formula box, which its word list types into
  const node = selected ? project.nodes[selected] : null;
  // a frame: its name, which can be changed here as well as on the canvas
  const frame = selected ? project.frames?.[selected] : undefined;
  if (frame) return (
    <div className="knobs" role="group" aria-label={frame.name || 'frame'}>
      <div className="title"><h2>{frame.name || 'frame'}</h2><p>{FRAME_HINT}</p></div>
      <div className="slider"><div className="head">
        <span>name</span>
        <input className="field" aria-label="name" maxLength={MAX_FRAME_NAME} spellCheck={false} value={frame.name}
          onChange={(e) => renameFrame(frame.id, e.target.value)} />
      </div></div>
    </div>
  );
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
      {node.type === 'code' && canFold(node.id) && <button className="fold" onClick={() => foldCode(node.id)}>
        <Icon name="later" size={16} /><span>Move into sliders</span>
      </button>}
      {node.type === 'text' && <section className="template">
        <h3>Text</h3>
        <textarea aria-label="Text" spellCheck={false} wrap="off" rows={Math.min(12, Math.max(3, (node.text ?? '').split('\n').length))}
          maxLength={MAX_CODE} value={node.text ?? ''} onChange={(e) => setTemplate(node.id, e.target.value)} />
      </section>}
      {/* keyed by node too, so a row's open box stays with its node */}
      {node.type !== 'code' && shownParams(node).filter((d) => !node.vars?.includes(d.name))
        .map((d) => <Knob key={`${node.id} ${d.name}`} project={project} node={node} d={d} />)}
      {/* the word list is reference: last, after the inputs a formula reads */}
      {node.type === 'code' && <WordList node={node} formula={formula} />}
    </div>
  );
}
