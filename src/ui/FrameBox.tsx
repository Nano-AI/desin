import { NodeResizer, type NodeProps } from '@xyflow/react';
import { useEffect, useRef, useState } from 'react';
import { FRAME_MAX, FRAME_MIN, MAX_FRAME_NAME } from '../model/graph';
import { hint, removeFrame, renameFrame, resizeFrame } from './actions';
import { Icon } from './icons';
import { store, useApp } from './store';
import { Tip } from './Tip';
import { FRAME_BAR_HINT } from './words';

// the name bar's sentence, while it is pointed at (the frame takes focus itself, and the name field sits in the bar)
const BAR = { onPointerEnter: () => hint(FRAME_BAR_HINT), onPointerLeave: () => hint(null) };

// A frame on the canvas: a box behind the cards and wires, its name at the top left. Only its name bar and its edge take
// the pointer (app.css), so what is inside is clicked, dragged and panned as if the box were not there. The library drags
// it by them (the canvas takes what it holds along) and, while it is selected, resizes it by its edges and corners. The
// name is changed in place: double-click it, or press Enter with the frame focused; Enter keeps what is typed, Escape
// the name it had, and either hands focus back to the frame.
export function FrameBox({ id, selected }: NodeProps) {
  const frame = useApp((s) => s.project.frames?.[id]);
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // the library's node holds the focus and keeps Enter for selecting: its key is heard here too
    const node = box.current?.parentElement;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' && e.target === node) setEditing(true); };
    node?.addEventListener('keydown', onKey);
    // a frame taken away under the pointer (undo, redo, Open) hears no pointer leave: its sentence goes with it
    return () => { node?.removeEventListener('keydown', onKey); if (store.get().hint === FRAME_BAR_HINT) hint(null); };
  }, []);
  if (!frame) return null;   // removed; the canvas drops it on its next render
  return (
    <div ref={box} className="frame">
      <div className="edge" />
      <div className="bar" {...BAR} onDoubleClick={() => setEditing(true)}>
        {editing
          ? <input className="nodrag nopan" aria-label="frame name" defaultValue={frame.name} maxLength={MAX_FRAME_NAME} spellCheck={false}
              autoFocus onFocus={(e) => e.currentTarget.select()} onBlur={(e) => { renameFrame(id, e.currentTarget.value); setEditing(false); }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.value = frame.name;
                if (e.key === 'Enter' || e.key === 'Escape') box.current?.parentElement?.focus();
              }} />
          : <span>{frame.name || 'frame'}</span>}
      </div>
      <NodeResizer isVisible={selected} minWidth={FRAME_MIN} minHeight={FRAME_MIN} maxWidth={FRAME_MAX} maxHeight={FRAME_MAX}
        onResizeEnd={(_, r) => resizeFrame(id, { x: r.x, y: r.y, w: r.width, h: r.height })} />
      {selected && <Tip label="remove">
        <button className="remove nodrag nopan" aria-label="remove" onClick={(e) => { e.stopPropagation(); removeFrame(id); }}>
          <Icon name="close" size={14} />
        </button>
      </Tip>}
    </div>
  );
}
