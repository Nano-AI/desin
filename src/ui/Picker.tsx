import { useEffect, useRef } from 'react';
import { EFFECTS, REGISTRY } from '../model/registry';
import type { Edge } from '../model/types';
import { insert } from './actions';

// ponytail: tiles show the label only; live per-effect previews of the user's video need one extra render per tile and come later.
export function Picker({ edge, onClose }: { edge: Edge; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  // a modal <dialog> closes itself on Escape; a click on the backdrop lands on the dialog itself
  return (
    <dialog ref={dialog} className="picker" aria-label="effects" onClose={onClose}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div className="tiles">
        {EFFECTS.map((type) => (
          <button key={type} onClick={() => { insert(edge, type); dialog.current!.close(); }}>{REGISTRY[type].label}</button>
        ))}
      </div>
    </dialog>
  );
}
