import { useEffect, useRef } from 'react';
import { loadSource } from './actions';
import { Graph } from './Graph';
import { Knobs } from './Knobs';
import { startPreview } from './preview';
import { Timeline } from './Timeline';
import { useApp } from './store';
import './app.css';

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null), picker = useRef<HTMLInputElement>(null);
  const message = useApp((s) => s.message);
  const hasSource = useApp((s) => s.mediaVersion > 0);
  useEffect(() => startPreview(canvas.current!), []);
  return (
    <div className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) loadSource(f); }}>
      <div className="stage">
        <div className="result">
          <canvas ref={canvas} />
          {!hasSource && <button className="drop" onClick={() => picker.current?.click()}>drop a video</button>}
          <input ref={picker} type="file" accept="video/*,image/*" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSource(f); e.target.value = ''; }} />
        </div>
        <Knobs />
      </div>
      {message && <div className="message">{message}</div>}
      <Timeline />
      <Graph />
    </div>
  );
}
