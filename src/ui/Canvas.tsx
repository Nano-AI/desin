import * as ContextMenu from '@radix-ui/react-context-menu';
import {
  Background, Panel, ReactFlow, ReactFlowProvider, useConnection, useReactFlow, useReactFlowStoreApi,
  type Connection, type Edge as Wire, type EdgeChangeset, type FinalConnectionState, type HandleBounds, type Node as Card, type NodeChange,
  type NodeChangeset,
} from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { canMove, framed, moveNode } from '../model/graph';
import { CARD_W, freeSpot, GRID, onGrid } from '../model/layout';
import { REGISTRY } from '../model/registry';
import type { Edge, Frame, NodeId, NodeType, Port, Project } from '../model/types';
import {
  add, addFrame, addFrom, atOf, canWire, disconnectNode, dropOnWire, hangsFrom, hinted, moveFrame, nameOf, offerFor, pictureFrom, place, redo,
  remove, removeFrame, select, tidyUp, undo, unwire, wire, wireTargets, type End,
} from './actions';
import { FrameBox } from './FrameBox';
import { Icon } from './icons';
import { Fits, NodeCard } from './NodeCard';
import { Picker, type Box, type Point } from './Picker';
import { history, store, useApp } from './store';
import { Tip } from './Tip';
import { DEFAULT_HINT } from './words';

type At = Edge | Port;
// where the picker puts the new node (x, y on the canvas) and stands (at, in the canvas box), the loose wire the node
// should join, if any, and whether the node should move to the nearest place clear of other cards; n counts the
// openings, so a menu opened while the last one folds away replaces it
type Spot = { x: number; y: number; at: Point; box: Box; end?: End; clear?: boolean; n: number };
// what a right-click menu is open on: a card, or a wire
type Menu = { node: NodeId } | { at: At };

const nodeTypes = { card: NodeCard, frame: FrameBox };
// A frame is drawn behind every wire and card, even selected (the library raises a selected node by 1000), and takes no
// pointer itself: app.css gives its name bar and edge one back (see FrameBox).
const BEHIND = -2000, THROUGH = { pointerEvents: 'none' } as const;
const FIT = { padding: '10%' as const, maxZoom: 1 };
const SNAP: [number, number] = [GRID, GRID];
// a wire dragged from a round port (a number's output, a slider) is a number's colour; from a square one, a picture's
const NUMBER_WIRE = { stroke: 'var(--number)' };

// the loose end of a wire dragged from a pin: out of an output, or out of an input or param
const endOf = (pin: HandleBounds): End => (pin.type === 'source' ? { from: pin.nodeId } : { at: atOf(pin.nodeId, pin.id ?? '') });
const pointer = (e: MouseEvent | TouchEvent) => ('changedTouches' in e ? e.changedTouches[0] : e);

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

// The hint line: what is pointed at, or what a wire being dragged can do. Its own component, so pointing at things
// re-renders only it.
function HintLine() {
  const hint = useApp((s) => s.hint);
  const wiring = useConnection((c) => c.inProgress);
  return (
    <Panel position="bottom-center" className="hint" aria-live="off">
      {wiring ? 'Drop on a glowing dot to connect, or on empty canvas to add a node.' : hint ?? DEFAULT_HINT}
    </Panel>
  );
}

function Flow() {
  const project = useApp((s) => s.project);
  const selected = useApp((s) => s.selected);
  const flow = useReactFlow();
  const box = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<string | null>(null);   // the selected wire's id
  const [drag, setDrag] = useState<{ id: NodeId; x: number; y: number } | null>(null);
  const [sizing, setSizing] = useState<Frame | null>(null);   // a frame's box while an edge or corner is dragged
  const [spot, setSpot] = useState<Spot | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [numberWire, setNumberWire] = useState(false);
  // The pin a wire is being dragged from (the same all through one drag), and the pins it may be dropped on, worked out
  // once when the drag starts. Escape lets the wire go: the library has no key for that, and still ends the drag on the
  // next pointer move or release, which `escaped` makes do nothing.
  const from = useConnection((c) => (c.inProgress ? c.fromHandle : null));
  const fits = useMemo(() => (from ? wireTargets(endOf(from)) : null), [from]);
  const stores = useReactFlowStoreApi();
  const escaped = useRef(false);
  const canUndo = useApp(() => history.undo.length > 0), canRedo = useApp(() => history.redo.length > 0);
  // a project replaced as a whole (New, Open, the first start) is fitted to the view, once its cards are measured
  const projectVersion = useApp((s) => s.projectVersion);
  useEffect(() => { requestAnimationFrame(() => void flow.fitView(FIT)); }, [projectVersion, flow]);
  // the add menu closes when the node its loose wire hangs from goes (an undo)
  if (spot?.end && !project.nodes[hangsFrom(spot.end)]) setSpot(null);
  // the right-click menu is drawn outside the app, which goes inert while exporting: it closes instead
  const busy = useApp((s) => s.exporting !== null);
  if (busy && menu) setMenu(null);
  // only the library knows a card's measured size; handing it back keeps cards from being measured again
  const sizes = useRef(new Map<NodeId, { width: number; height: number }>());
  const cards = useRef(new Map<NodeId, Card>());

  // the project is the truth; a card object is reused while nothing about it changed, and a drag in progress overrides its
  // spot. A frame being dragged takes the cards it held when the drag began along; frames go first, behind.
  const nodes = useMemo(() => {
    const next = new Map<NodeId, Card>();
    for (const id of sizes.current.keys()) if (!project.nodes[id]) sizes.current.delete(id);   // an id can come back as another type
    const moving = drag && project.frames?.[drag.id], along = new Set(moving ? framed(project, moving.id) : []);
    for (const n of Object.values(project.nodes)) {
      const at = drag?.id === n.id ? drag : moving && along.has(n.id) ? { x: n.x + drag.x - moving.x, y: n.y + drag.y - moving.y } : n;
      const old = cards.current.get(n.id);
      const on = n.id === selected;
      const name = nameOf(project, n.id);   // "kick 2" becomes "kick" when the first kick goes
      next.set(n.id, old && old.position.x === at.x && old.position.y === at.y && old.selected === on && old.ariaLabel === name ? old : {
        id: n.id, type: 'card', position: { x: at.x, y: at.y }, data: {}, selected: on,
        measured: sizes.current.get(n.id), ariaLabel: name,
      });
    }
    cards.current = next;
    const frames = Object.values(project.frames ?? {}).map((f): Card => {
      const r = sizing?.id === f.id ? sizing : drag?.id === f.id ? { ...f, x: drag.x, y: drag.y } : f;
      return { id: f.id, type: 'frame', position: { x: r.x, y: r.y }, width: r.w, height: r.h, measured: { width: r.w, height: r.h },
        zIndex: BEHIND, style: THROUGH, selected: f.id === selected, ariaLabel: `frame ${f.name}`.trim(), data: {} };
    });
    return [...frames, ...next.values()];
  }, [project, selected, drag, sizing]);
  const edges = useMemo(() => wiresOf(project, chosen), [project, chosen]);

  // a node chosen anywhere else (panel, picker) takes over from a chosen wire
  useEffect(() => { if (selected) setChosen(null); }, [selected]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stores.connectionStore.getState().connection.inProgress) {
        escaped.current = true;
        return stores.optionsStore.getState().cancelConnection();
      }
      const t = e.target instanceof Element ? e.target : null;
      // fields, lists, the panel, the open picker (not one folding away) and the lists and menus drawn over the page (the
      // Live menu's Esc closes only it) handle their own keys; the interface is inert while exporting, and the canvas
      // while the start dialog is open
      if (e.defaultPrevented || t?.closest('input, textarea, select, .knobs, [data-radix-popper-content-wrapper], .live-menu') || store.get().exporting
        || document.querySelector('.radial:not([inert]), dialog[open]')) return;
      const wired = chosen === null ? undefined : edges.find((w) => w.id === chosen);
      if (e.key === 'Escape') { setChosen(null); select(null); }
      // only from the canvas (not its tool buttons), or with nothing focused: a key meant for a button removes nothing
      else if ((e.key === 'Delete' || e.key === 'Backspace') && (t === document.body || (t?.closest('.canvas') && !t.closest('.tools')))) {
        if (wired) { unwire(wired.data!.at); setChosen(null); }
        else if (store.get().selected) {
          const id = store.get().selected!;
          if (store.get().project.frames?.[id]) removeFrame(id); else remove(id);
        }
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [chosen, edges, stores]);

  const onNodesChange = (changes: NodeChangeset<Card>) => {
    for (const c of changes) {
      const f = store.get().project.frames?.[c.id];
      if (f && c.type !== 'select') frameChange(f, c, changes);
      else if (c.type === 'dimensions' && c.dimensions) sizes.current.set(c.id, c.dimensions);
      else if (c.type === 'select') {
        if (c.selected && (store.get().project.nodes[c.id] || f)) select(c.id);
        else if (!c.selected && store.get().selected === c.id) select(null);
      } else if (c.type === 'position' && c.position) {
        if (c.dragging) setDrag({ id: c.id, ...c.position });
        else { place(c.id, c.position.x, c.position.y); setDrag(null); }   // a finished drag, or an arrow key
      }
    }
  };
  // A frame's edge or corner dragged comes as its size marked resizing, with its place when the top or left edge moves; the
  // box is kept at the end by FrameBox. Any other place is the frame dragged, let go, or moved by an arrow key.
  const frameChange = (f: Frame, c: NodeChange<Card>, all: NodeChangeset<Card>) => {
    const resizing = all.getForNode(f.id).some((d) => d.type === 'dimensions' && d.resizing);
    if (c.type === 'dimensions' && c.resizing && c.dimensions) {
      const { width: w, height: h } = c.dimensions;
      setSizing((s) => ({ ...(s?.id === f.id ? s : f), w, h }));
    } else if (c.type === 'dimensions' && c.resizing === false) setSizing(null);
    else if (c.type === 'position' && c.position) {
      const { x, y } = c.position;
      if (resizing) setSizing((s) => ({ ...(s?.id === f.id ? s : f), x, y }));
      else if (c.dragging) setDrag({ id: f.id, x, y });
      else { moveFrame(f.id, x, y); setDrag(null); }
    }
  };
  const onEdgesChange = (changes: EdgeChangeset<Wire<{ at: At }>>) => {
    for (const c of changes) if (c.type === 'select') setChosen((w) => (c.selected ? c.id : w === c.id ? null : w));
  };
  const isValidConnection = (c: Wire | Connection) => !!c.targetHandle && canWire(c.source, atOf(c.target, c.targetHandle));
  // a wire let go over empty canvas opens the picker with what can take it
  const onConnectEnd = (e: MouseEvent | TouchEvent, s: FinalConnectionState) => {
    if (escaped.current) { escaped.current = false; return; }
    if (s.isValid || s.toHandle || !s.fromHandle) return;
    const { clientX, clientY } = pointer(e);
    if (document.elementFromPoint(clientX, clientY)?.closest('.react-flow__node')) return;
    openAt(clientX, clientY, endOf(s.fromHandle));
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
  const openAt = (x: number, y: number, end?: End, clear = false) => {
    const r = box.current!.getBoundingClientRect();
    setSpot({ ...flow.screenToFlowPosition({ x, y }), at: { x: x - r.left, y: y - r.top }, box: { width: r.width, height: r.height }, end, clear,
      n: (spot?.n ?? 0) + 1 });
  };
  const onDoubleClick = (e: ReactMouseEvent) => {
    const t = e.target as Element;
    if (t.closest('.react-flow__pane') && !t.closest('.react-flow__node, .react-flow__edge, .react-flow__panel')) openAt(e.clientX, e.clientY);
  };
  const pick = (type: NodeType) => {
    if (!spot) return;
    // the pointer at the middle of the new card's header, on the grid
    const asked = { x: onGrid(spot.x - CARD_W / 2), y: onGrid(spot.y - 14) };
    const { x, y } = spot.clear ? freeSpot(store.get().project, type, asked.x, asked.y) : asked;
    if (spot.end) addFrom(type, x, y, spot.end); else add(type, x, y);
  };
  // a frame from the add menu: round the selected node, else at the middle of the view
  const addFrameHere = () => {
    const r = box.current!.getBoundingClientRect();
    addFrame(flow.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }));
  };
  const item = (word: string, act: () => void) => <ContextMenu.Item key={word} className="item" onSelect={act}>{word}</ContextMenu.Item>;

  // A right-click on a card or a wire opens its menu (the library says which was hit, before the menu opens); on empty
  // canvas it opens the add menu there, and neither the browser's menu nor this one shows.
  return (
    <ContextMenu.Root open={menu !== null} onOpenChange={(open) => { if (!open) setMenu(null); }}>
      <ContextMenu.Trigger asChild>
        <div className={fits ? 'canvas wiring' : 'canvas'} ref={box}>
          <Fits value={fits}>
            <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
              onConnect={(c) => { if (c.targetHandle && !escaped.current) wire(c.source, atOf(c.target, c.targetHandle)); }}
              isValidConnection={isValidConnection}
              onConnectStart={(e) => setNumberWire(!!(e.target as Element).closest('.port.number, .port.param:not(.map)'))}
              connectionLineStyle={numberWire ? NUMBER_WIRE : undefined}
              onConnectEnd={onConnectEnd} onNodeDragStop={onNodeDragStop} onDoubleClick={onDoubleClick}
              onNodeContextMenu={(_, card) => setMenu({ node: card.id })} onEdgeContextMenu={(_, w) => setMenu({ at: w.data!.at })}
              onPaneContextMenu={(e) => { e.preventDefault(); openAt(e.clientX, e.clientY); }}
              deleteKeyCode={null} selectionKeyCode={null} multiSelectionKeyCode={null} zoomOnDoubleClick={false}
              elevateEdgesOnSelect fitView fitViewOptions={FIT} minZoom={0.2} maxZoom={2} snapToGrid snapGrid={SNAP}
              forceColorMode="dark">
              {/* a dot on every grid point, on the canvas's black (the library draws its dots half a gap off; offset puts
                  them back) */}
              <Background gap={GRID} offset={GRID / 2} color="var(--line)" bgColor="var(--bg)" />
              <Panel position="bottom-left" className="tools">
                <button aria-label="add" {...hinted('Add a node. You can also right-click the canvas.')} onClick={() => {
                  const r = box.current!.getBoundingClientRect();
                  // the middle of the view is where the graph usually is: the new card moves clear of the others
                  openAt(r.left + r.width / 2, r.top + r.height / 2, undefined, true);
                }}><Icon name="plus" /><span>Add</span></button>
                <button aria-label="Tidy up" {...hinted('Line the nodes up neatly.')}
                  onClick={() => { tidyUp(); requestAnimationFrame(() => void flow.fitView(FIT)); }}><Icon name="tidy" /><span>Tidy up</span></button>
                <Tip label="undo"><button aria-label="undo" disabled={!canUndo} onClick={undo}><Icon name="undo" /></button></Tip>
                <Tip label="redo"><button aria-label="redo" disabled={!canRedo} onClick={redo}><Icon name="redo" /></button></Tip>
                <Tip label="fit"><button aria-label="fit" onClick={() => void flow.fitView(FIT)}><Icon name="fit" /></button></Tip>
              </Panel>
              <HintLine />
            </ReactFlow>
          </Fits>
          {spot && <Picker key={spot.n} types={offerFor(spot.end)} from={pictureFrom(spot.end)} at={spot.at} box={spot.box}
            onPick={pick} onFrame={spot.end ? undefined : addFrameHere} onClose={() => setSpot(null)} />}
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="menu">
          {menu && 'at' in menu && item('remove', () => unwire(menu.at))}
          {menu && 'node' in menu && project.frames?.[menu.node] && item('remove', () => removeFrame(menu.node))}
          {menu && 'node' in menu && !project.frames?.[menu.node] && menu.node !== 'source' && menu.node !== 'out'
            && item('remove', () => remove(menu.node))}
          {menu && 'node' in menu && !project.frames?.[menu.node] && item('disconnect', () => disconnectNode(menu.node))}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

export function Canvas() {
  return <ReactFlowProvider><Flow /></ReactFlowProvider>;
}
