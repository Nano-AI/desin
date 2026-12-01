import { useEffect, useRef, useState } from 'react';
import { REGISTRY, SIGNALS } from '../model/registry';
import type { NodeId } from '../model/types';
import { plug } from './actions';
import { SignalChip } from './SignalChip';
import { Slider } from './Slider';
import { useApp } from './store';

export function Knobs() {
  const project = useApp((s) => s.project);
  const selected = useApp((s) => s.selected);
  const [follow, setFollow] = useState<string | null>(null);
  const node = selected ? project.nodes[selected] : null;
  const defs = node ? REGISTRY[node.type].params : [];
  if (!node || !defs.length) return null;
  return (
    <div className="knobs">
      {defs.map((d) => {
        const param = node.params[d.name];
        return (
          <div key={d.name} className="param">
            <Slider node={node.id} def={d} param={param}>
              <button aria-label="follow the music" className={param.signals.length ? 'plugged' : undefined}
                onClick={() => setFollow(d.name)}>♪</button>
            </Slider>
            {param.signals.map((id) => <SignalChip key={id} signal={project.nodes[id]} duration={project.duration} />)}
          </div>
        );
      })}
      {follow && <SignalPicker node={node.id} name={follow} onClose={() => setFollow(null)} />}
    </div>
  );
}

// the same modal tiles as the effect picker, offering the five signals
function SignalPicker({ node, name, onClose }: { node: NodeId; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  return (
    <dialog ref={dialog} className="picker" aria-label="follow the music" onClose={onClose}
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div className="tiles">
        {SIGNALS.map((type) => (
          <button key={type} onClick={() => { plug(type, node, name); dialog.current!.close(); }}>{REGISTRY[type].label}</button>
        ))}
      </div>
    </dialog>
  );
}
