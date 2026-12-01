import { useEffect, useRef, useState, type DragEvent } from 'react';
import { cancelExport, exportVideo, loadSong, loadSource, openProject, saveProject, savePng } from './actions';
import { Canvas } from './Canvas';
import { Icon } from './icons';
import { Knobs } from './Knobs';
import { media } from './media';
import { startPreview } from './preview';
import { Timeline } from './Timeline';
import { store, useApp } from './store';
import './app.css';

const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null), picker = useRef<HTMLInputElement>(null), projectPicker = useRef<HTMLInputElement>(null), songPicker = useRef<HTMLInputElement>(null);
  const message = useApp((s) => s.message);
  const hasSource = useApp(() => media.sourceFile !== null);
  const wanted = useApp((s) => s.project.media.source);
  const exporting = useApp((s) => s.exporting), busy = exporting !== null;
  // a file dragged over the window: enter and leave fire for every element crossed, so count them
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  useEffect(() => startPreview(canvas.current!), []);
  return (
    <div className="app"
      onDragEnter={(e) => { if (hasFiles(e)) setOver(++depth.current > 0); }}
      onDragLeave={(e) => { if (hasFiles(e)) setOver(--depth.current > 0); }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0; setOver(false);
        const f = e.dataTransfer.files[0];
        if (!f || store.get().exporting) return;
        const isProject = f.name.endsWith('.json') || f.type === 'application/json';
        (isProject ? openProject : f.type.startsWith('audio/') ? loadSong : loadSource)(f);
      }}>
      <div className="top">
        <button aria-label="open" inert={busy} onClick={() => projectPicker.current?.click()}><Icon name="open" /></button>
        <input ref={projectPicker} type="file" accept=".json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) openProject(f); e.target.value = ''; }} />
        <button aria-label="save" inert={busy} onClick={saveProject}><Icon name="save" /></button>
        <span className="message" role="status">{message}</span>
        <button aria-label="song" inert={busy} onClick={() => songPicker.current?.click()}><Icon name="song" /></button>
        <input ref={songPicker} type="file" accept="audio/*" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSong(f); e.target.value = ''; }} />
        <button aria-label="save picture" inert={busy} disabled={!hasSource} onClick={savePng}><Icon name="camera" /></button>
        {exporting ? <>
          <progress aria-label="export" value={exporting.done} max={exporting.total} />
          <button aria-label="cancel" autoFocus onClick={cancelExport}><Icon name="close" /></button>
        </> : <button aria-label="export" disabled={!hasSource} onClick={() => exportVideo()}><Icon name="export" /></button>}
      </div>
      {/* display: contents, so its children are the app grid's own cells */}
      <div className="body" inert={busy}>
        <div className="result">
          <canvas ref={canvas} />
          {!hasSource && <button className="drop" onClick={() => picker.current?.click()}>
            <Icon name="plus" size={48} />
            {wanted ? `drop ${wanted} again` : 'drop a video'}
          </button>}
          <input ref={picker} type="file" accept="video/*,image/*" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSource(f); e.target.value = ''; }} />
        </div>
        <Knobs />
        <Canvas />
        <Timeline />
      </div>
      {over && <div className="dropframe" />}
    </div>
  );
}
