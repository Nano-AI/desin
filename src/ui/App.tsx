import { useEffect, useRef } from 'react';
import { cancelExport, exportVideo, loadSong, loadSource, openProject, saveProject, savePng } from './actions';
import { Canvas } from './Canvas';
import { Knobs } from './Knobs';
import { media } from './media';
import { startPreview } from './preview';
import { Timeline } from './Timeline';
import { store, useApp } from './store';
import './app.css';

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null), picker = useRef<HTMLInputElement>(null), projectPicker = useRef<HTMLInputElement>(null), songPicker = useRef<HTMLInputElement>(null);
  const message = useApp((s) => s.message);
  const hasSource = useApp(() => media.sourceFile !== null);
  const wanted = useApp((s) => s.project.media.source);
  const exporting = useApp((s) => s.exporting), busy = exporting !== null;
  useEffect(() => startPreview(canvas.current!), []);
  return (
    <div className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (!f || store.get().exporting) return;
        const isProject = f.name.endsWith('.json') || f.type === 'application/json';
        (isProject ? openProject : f.type.startsWith('audio/') ? loadSong : loadSource)(f);
      }}>
      <div className="top left">
        <button aria-label="open" inert={busy} onClick={() => projectPicker.current?.click()}>⌂</button>
        <input ref={projectPicker} type="file" accept=".json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) openProject(f); e.target.value = ''; }} />
        <button aria-label="save" inert={busy} onClick={saveProject}>⇩</button>
      </div>
      <div className="top">
        <button aria-label="song" inert={busy} onClick={() => songPicker.current?.click()}>♪</button>
        <input ref={songPicker} type="file" accept="audio/*" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSong(f); e.target.value = ''; }} />
        <button aria-label="save picture" inert={busy} onClick={savePng}>▣</button>
        {exporting ? <>
          <progress aria-label="export" value={exporting.done} max={exporting.total} />
          <button aria-label="cancel" autoFocus onClick={cancelExport}>×</button>
        </> : <button aria-label="export" disabled={!hasSource} onClick={() => exportVideo()}>↓</button>}
      </div>
      {/* display: contents, so its children stay in the app's column */}
      <div className="body" inert={busy}>
        <div className="stage">
          <div className="result">
            <canvas ref={canvas} />
            {!hasSource && <button className="drop" onClick={() => picker.current?.click()}>{wanted ? `drop ${wanted} again` : 'drop a video'}</button>}
            <input ref={picker} type="file" accept="video/*,image/*" hidden
              onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSource(f); e.target.value = ''; }} />
          </div>
          <Knobs />
        </div>
        {message && <div className="message">{message}</div>}
        <Timeline />
        <Canvas />
      </div>
    </div>
  );
}
