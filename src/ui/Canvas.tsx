import {
  Panel, ReactFlow, ReactFlowProvider, useReactFlow,
  type Connection, type Edge as Wire, type EdgeChangeset, type FinalConnectionState, type Node as Card, type NodeChangeset,
} from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { addNode, canMove, connectParam, connectPicture, moveNode } from '../model/graph';
import { REGISTRY } from '../model/registry';
import type { Edge, NodeId, NodeType, Port, Project } from '../model/types';
import { add, dropOnWire, place, remove, select, tidyUp, unwire, wireParam, wirePicture } from './actions';
import { NodeCard, nameOf } from './NodeCard';
import { OFFER, Picker } from './Picker';
import { store, useApp } from './store';

type At = Edge | Port;
// the port a dragged wire was let go from: source true for an output
type Loose = { node: NodeId; handle: string; source: boolean };
// where the picker puts the new node, and the wire it should join, if any
type Spot = { x: number; y: number; end?: Loose };

const nodeTypes = { card: NodeCard };
const FIT = { padding: '10%' as const, maxZoom: 1 };
const CARD_W = 148;

// handle ids: in0, in1 for picture inputs, p:<name> for params, out for the output
const atOf = (node: NodeId, handle: string): At =>
  handle.startsWith('p:') ? { node, param: handle.slice(2) } : { to: node, index: Number(handle.slice(2)) };
const connect = (p: Project, from: NodeId, at: At) => ('to' in at ? connectPicture(p, from, at) : connectParam(p, from, at));
const wire = (from: NodeId, at: At) => ('to' in at ? wirePicture(from, at) : wireParam(from, at));
const pointer = (e: MouseEvent | TouchEvent) => ('changedTouches' in e ? e.changedTouches[0] : e);

// The wire a new node `id` would make with a loose end: it feeds a dragged input, or takes a dragged output,
// a picture into its first input and a number into its first slider.
function join(p: Project, end: Loose, id: NodeId): { from: NodeId; at: At } | null {
  if (!end.source) return { from: id, at: atOf(end.node, end.handle) };
  const n = p.nodes[id];
  if (REGISTRY[p.nodes[end.node].type].family === 'picture') return n.inputs.length ? { from: end.node, at: { to: id, index: 0 } } : null;
  const d = REGISTRY[n.type].params.find((x) => !x.map);
  return d ? { from: end.node, at: { node: id, param: d.name } } : null;
}

// what the picker offers: everything, or only the types that can take the loose wire (asked of the graph functions)
function offer(p: Project, end?: Loose): NodeType[] {
  if (!end) return OFFER;
  return OFFER.filter((type) => {
    const { project: q, id } = addNode(p, type, 0, 0);
    const j = q !== p && join(q, end, id);
    return !!j && connect(q, j.from, j.at) !== q;
  });
}

function wiresOf(p: Project, chosen: string | null): Wire<{ at: At }>[] {
  const out: Wire<{ at: At }>[] = [];
  const push = (from: NodeId, to: NodeId, handle: string, at: At, what: string) => {
    const id = JSON.stringify([to, handle]);
    out.push({
      id, source: from, sourceHandle: 'out', target: to, targetHandle: handle, data: { at }, selected: id === chosen,
      className: REGISTRY[p.nodes[from].type].family, ariaLabel: `${nameOf(p, from)} to ${nameOf(p, to)}${what}`,
    });
  };
  for (const n of Object.values(p.nodes)) {
    n.inputs.forEach((from, index) => { if (from !== null) push(from, n.id, `in${index}`, { to: n.id, index }, ''); });
    for (const [param, v] of Object.entries(n.params)) if (v.from !== null) push(v.from, n.id, `p:${param}`, { node: n.id, param }, ` ${param}`);
  }
  return out;
}

function Flow() {
  const project = useApp((s) => s.project);
  const selected = useApp((s) => s.selected);
  const flow = useReactFlow();
  const box = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<string | null>(null);   // the selected wire's id
  const [drag, setDrag] = useState<{ id: NodeId; x: number; y: number } | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  // only the library knows a card's measured size; handing it back keeps cards from being measured again
  const sizes = useRef(new Map<NodeId, { width: number; height: number }>());
  const cards = useRef(new Map<NodeId, Card>());

  // the project is the truth; a card object is reused while nothing about it changed, and a drag in progress overrides its spot
  const nodes = useMemo(() => {
    const next = new Map<NodeId, Card>();
    for (const id of sizes.current.keys()) if (!project.nodes[id]) sizes.current.delete(id);   // an id can come back as another type
    for (const n of Object.values(project.nodes)) {
      const at = drag?.id === n.id ? drag : n;
      const old = cards.current.get(n.id);
      const on = n.id === selected;
      next.set(n.id, old && old.position.x === at.x && old.position.y === at.y && old.selected === on ? old : {
        id: n.id, type: 'card', position: { x: at.x, y: at.y }, data: {}, selected: on,
        measured: sizes.current.get(n.id), ariaLabel: nameOf(project, n.id),
      });
    }
    cards.current = next;
    return [...next.values()];
  }, [project, selected, drag]);
  const edges = useMemo(() => wiresOf(project, chosen), [project, chosen]);

  // a node chosen anywhere else (panel, picker) takes over from a chosen wire
  useEffect(() => { if (selected) setChosen(null); }, [selected]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      // fields, lists and the picker handle their own keys; the interface is inert while exporting
      if (e.defaultPrevented || t?.closest('input, textarea, select, dialog') || store.get().exporting) return;
      const wired = chosen === null ? undefined : edges.find((w) => w.id === chosen);
      if (e.key === 'Escape') { setChosen(null); select(null); }
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (wired) { unwire(wired.data!.at); setChosen(null); }
        else if (store.get().selected) remove(store.get().selected!);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [chosen, edges]);

  const onNodesChange = (changes: NodeChangeset<Card>) => {
    for (const c of changes) {
      if (c.type === 'dimensions' && c.dimensions) sizes.current.set(c.id, c.dimensions);
      else if (c.type === 'select') {
        if (c.selected && store.get().project.nodes[c.id]) select(c.id);
        else if (!c.selected && store.get().selected === c.id) select(null);
      } else if (c.type === 'position' && c.position) {
        if (c.dragging) setDrag({ id: c.id, ...c.position });
        else { place(c.id, c.position.x, c.position.y); setDrag(null); }   // a finished drag, or an arrow key
      }
    }
  };
  const onEdgesChange = (changes: EdgeChangeset<Wire<{ at: At }>>) => {
    for (const c of changes) if (c.type === 'select') setChosen((w) => (c.selected ? c.id : w === c.id ? null : w));
  };
  const isValidConnection = (c: Wire | Connection) => {
    const p = store.get().project;
    return !!c.targetHandle && connect(p, c.source, atOf(c.target, c.targetHandle)) !== p;
  };
  // a wire let go over empty canvas opens the picker with what can take it
  const onConnectEnd = (e: MouseEvent | TouchEvent, s: FinalConnectionState) => {
    if (s.isValid || s.toHandle || !s.fromNode || !s.fromHandle) return;
    const { clientX, clientY } = pointer(e);
    if (document.elementFromPoint(clientX, clientY)?.closest('.react-flow__node')) return;
    const end = { node: s.fromNode.id, handle: s.fromHandle.id ?? '', source: s.fromHandle.type === 'source' };
    setSpot({ ...flow.screenToFlowPosition({ x: clientX, y: clientY }), end });
  };
  // a picture node with one input, let go over a picture wire, goes into that wire
  const onNodeDragStop = (e: MouseEvent | TouchEvent, card: Card) => {
    const p = store.get().project;
    if (!canMove(p, card.id)) return;
    const { clientX, clientY } = pointer(e);
    for (const el of document.elementsFromPoint(clientX, clientY)) {
      const id = el.closest('.react-flow__edge')?.getAttribute('data-id');
      const at = id ? edges.find((w) => w.id === id)?.data?.at : undefined;
      if (at && 'to' in at && moveNode(p, card.id, at) !== p) return dropOnWire(card.id, at);
    }
  };
  const openAt = (x: number, y: number) => setSpot(flow.screenToFlowPosition({ x, y }));
  const onDoubleClick = (e: ReactMouseEvent) => {
    const t = e.target as Element;
    if (t.closest('.react-flow__pane') && !t.closest('.react-flow__node, .react-flow__edge, .react-flow__panel')) openAt(e.clientX, e.clientY);
  };
  const pick = (type: NodeType) => {
    if (!spot) return;
    const id = add(type, spot.x - CARD_W / 2, spot.y - 20);
    const j = id && spot.end ? join(store.get().project, spot.end, id) : null;
    if (j) wire(j.from, j.at);
  };

  return (
    <div className="canvas" ref={box}>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
        onConnect={(c) => { if (c.targetHandle) wire(c.source, atOf(c.target, c.targetHandle)); }} isValidConnection={isValidConnection}
        onConnectEnd={onConnectEnd} onNodeDragStop={onNodeDragStop} onDoubleClick={onDoubleClick}
        deleteKeyCode={null} selectionKeyCode={null} multiSelectionKeyCode={null} zoomOnDoubleClick={false}
        onlyRenderVisibleElements fitView fitViewOptions={FIT} minZoom={0.2} maxZoom={2}
        forceColorMode="dark" proOptions={{ hideAttribution: true }}>
        <Panel position="bottom-left" className="tools">
          <button aria-label="add" onClick={() => {
            const r = box.current!.getBoundingClientRect();
            openAt(r.left + r.width / 2, r.top + r.height / 2);
          }}>+</button>
          <button aria-label="tidy" onClick={() => { tidyUp(); requestAnimationFrame(() => void flow.fitView(FIT)); }}>⊞</button>
        </Panel>
      </ReactFlow>
      {spot && <Picker types={offer(project, spot.end)} onPick={pick} onClose={() => setSpot(null)} />}
    </div>
  );
}

export function Canvas() {
  return <ReactFlowProvider><Flow /></ReactFlowProvider>;
}
