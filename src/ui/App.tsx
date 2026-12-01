import { useEffect, useRef, useState, type DragEvent } from 'react';
import { needsVideo } from '../model/graph';
import { cancelExport, exportVideo, loadSong, loadSource, newProject, openDropped, openProject, redo, saveProject, savePng, undo } from './actions';
import { Canvas } from './Canvas';
import { Icon } from './icons';
import { Knobs } from './Knobs';
import { media } from './media';
import { startPreview } from './preview';
import { Timeline } from './Timeline';
import { useApp } from './store';
import './app.css';

const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null), picker = useRef<HTMLInputElement>(null), projectPicker = useRef<HTMLInputElement>(null), songPicker = useRef<HTMLInputElement>(null);
  const message = useApp((s) => s.message);
  const hasSource = useApp(() => media.sourceFile !== null);
  const wanted = useApp((s) => s.project.media.source);
  // the result is drawn without a video unless it shows the video
  const needs = useApp((s) => needsVideo(s.project)), ready = hasSource || !needs;
  const exporting = useApp((s) => s.exporting), busy = exporting !== null;
  // a file dragged over the window: enter and leave fire for every element crossed, so count them
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  useEffect(() => startPreview(canvas.current!), []);
  // fields keep the browser's own undo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || (e.target instanceof Element && e.target.closest('input, textarea'))) return;
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)(); }
      else if (k === 'y' && e.ctrlKey) { e.preventDefault(); redo(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="app"
      onDragEnter={(e) => { if (hasFiles(e)) setOver(++depth.current > 0); }}
      onDragLeave={(e) => { if (hasFiles(e)) setOver(--depth.current > 0); }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0; setOver(false);
        openDropped([...e.dataTransfer.files]);
      }}>
      <div className="top">
        <button aria-label="new" inert={busy} onClick={newProject}><Icon name="new" /></button>
        <button aria-label="open" inert={busy} onClick={() => projectPicker.current?.click()}><Icon name="open" /></button>
        <input ref={projectPicker} type="file" accept=".json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) openProject(f); e.target.value = ''; }} />
        <button aria-label="save" inert={busy} onClick={saveProject}><Icon name="save" /></button>
        <span className="message" role="status">{message}</span>
        <button aria-label="song" inert={busy} onClick={() => songPicker.current?.click()}><Icon name="song" /></button>
        <input ref={songPicker} type="file" accept="audio/*" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSong(f); e.target.value = ''; }} />
        <button aria-label="save picture" inert={busy} disabled={!ready} onClick={savePng}><Icon name="camera" /></button>
        {exporting ? <>
          <progress aria-label="export" value={exporting.done} max={exporting.total} />
          <button aria-label="cancel" autoFocus onClick={cancelExport}><Icon name="close" /></button>
        </> : <button aria-label="export" disabled={!ready} onClick={() => exportVideo()}><Icon name="export" /></button>}
      </div>
      {/* display: contents, so its children are the app grid's own cells */}
      <div className="body" inert={busy}>
        <div className="result">
          <canvas ref={canvas} />
          {!ready && <button className="drop" onClick={() => picker.current?.click()}>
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
