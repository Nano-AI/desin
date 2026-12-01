import { useEffect, useRef } from 'react';
import { EFFECTS, MAKERS, NUMBERS, REGISTRY } from '../model/registry';
import type { NodeType } from '../model/types';
import { registerThumb } from './preview';

// everything a person may add; video and out are never offered
export const OFFER: NodeType[] = [...EFFECTS, ...MAKERS, ...NUMBERS];
const GROUPS = ['picture', 'make', 'music', 'time', 'logic'] as const;

// ponytail: effect tiles show the label only; live previews of the user's own video come with the interface pass (Task 13).
export function Picker({ types, onPick, onClose }: { types: NodeType[]; onPick(type: NodeType): void; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  // a modal <dialog> closes itself on Escape; a click on the backdrop lands on the dialog itself
  return (
    <dialog ref={dialog} className="picker" aria-label="add" onClose={onClose}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      {GROUPS.map((group) => {
        const tiles = types.filter((t) => REGISTRY[t].group === group);
        return tiles.length > 0 && (
          <section key={group} aria-label={group}>
            <h2>{group}</h2>
            <div className="tiles">
              {tiles.map((type) => (
                <button key={type} className={REGISTRY[type].family} onClick={() => { onPick(type); dialog.current!.close(); }}>
                  {group === 'make' && <canvas ref={(c) => registerThumb(`+${type}`, c)} width={288} height={162} />}
                  {REGISTRY[type].label}
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </dialog>
  );
}
