import { useEffect, useRef } from 'react';
import { loadSong, loadSource } from './actions';
import { Graph } from './Graph';
import { Knobs } from './Knobs';
import { media } from './media';
import { startPreview } from './preview';
import { Timeline } from './Timeline';
import { useApp } from './store';
import './app.css';

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null), picker = useRef<HTMLInputElement>(null), songPicker = useRef<HTMLInputElement>(null);
  const message = useApp((s) => s.message);
  const hasSource = useApp(() => media.sourceFile !== null);
  useEffect(() => startPreview(canvas.current!), []);
  return (
    <div className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) (f.type.startsWith('audio/') ? loadSong : loadSource)(f); }}>
      <div className="top">
        <button aria-label="song" onClick={() => songPicker.current?.click()}>♪</button>
        <input ref={songPicker} type="file" accept="audio/*" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSong(f); e.target.value = ''; }} />
      </div>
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
