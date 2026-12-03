import { Provider as TipProvider } from '@radix-ui/react-tooltip';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { needsVideo } from '../model/graph';
import {
  cancelExport, demoWanted, exportVideo, hasOwnUndo, loadDemo, loadSong, loadSource, newProject, openDropped, openProject, redo, saveProject,
  savePng, undo,
} from './actions';
import { Canvas } from './Canvas';
import { Icon } from './icons';
import { Knobs } from './Knobs';
import { media } from './media';
import { startPreview } from './preview';
import { Timeline } from './Timeline';
import { Tip } from './Tip';
import { store, useApp } from './store';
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
  // Fields you type in keep the browser's own undo, except the formula box (see hasOwnUndo). Nothing is undone under an open menu or list: the add menu, or a
  // list or right-click menu drawn over the page, may name a node the undo would take away.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!(e.metaKey || e.ctrlKey) || (t && hasOwnUndo(t.localName, (t as HTMLInputElement).type, t.getAttribute('aria-label')))
        || t?.closest('[data-radix-popper-content-wrapper]') || document.querySelector('.radial')) return;
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)(); }
      else if (k === 'y' && e.ctrlKey) { e.preventDefault(); redo(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  return (
    <TipProvider delayDuration={500}>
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
        <Tip label="new"><button aria-label="new" inert={busy} onClick={() => newProject()}><Icon name="new" /></button></Tip>
        <Tip label="open"><button aria-label="open" inert={busy} onClick={() => projectPicker.current?.click()}><Icon name="open" /></button></Tip>
        <input ref={projectPicker} type="file" accept=".json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) openProject(f); e.target.value = ''; }} />
        <Tip label="save"><button aria-label="save" inert={busy} onClick={saveProject}><Icon name="save" /></button></Tip>
        <span className="message" role="status">{message}</span>
        <Tip label="song"><button aria-label="song" inert={busy} onClick={() => songPicker.current?.click()}><Icon name="song" /></button></Tip>
        <input ref={songPicker} type="file" accept="audio/*" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSong(f); e.target.value = ''; }} />
        <Tip label="save picture"><button aria-label="save picture" inert={busy} disabled={!ready} onClick={savePng}><Icon name="camera" /></button></Tip>
        {exporting ? <>
          <progress aria-label="export" value={exporting.done} max={exporting.total} />
          <Tip label="cancel"><button aria-label="cancel" autoFocus onClick={cancelExport}><Icon name="close" /></button></Tip>
        </> : <Tip label="export"><button aria-label="export" disabled={!ready} onClick={() => exportVideo()}><Icon name="export" /></button></Tip>}
      </div>
      {/* display: contents, so its children are the app grid's own cells */}
      <div className="body" inert={busy}>
        <div className="result">
          <canvas ref={canvas} />
          {!ready && <>
            <button className="drop" onClick={() => picker.current?.click()}>
              <Icon name="plus" size={48} />
              {wanted ? `drop ${wanted} again` : 'drop a video'}
            </button>
            {/* the demo video always; its beat only where the project names that beat or no song */}
            <button className="demo" onClick={() => loadDemo({
              ...demoWanted(store.get().project.media, { source: false, song: media.songFile !== null }), source: true,
            })}>Use the demo clip</button>
          </>}
          <input ref={picker} type="file" accept="video/*,image/*" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSource(f); e.target.value = ''; }} />
        </div>
        <Knobs />
        <Canvas />
        <Timeline />
      </div>
      {over && <div className="dropframe" />}
    </div>
    </TipProvider>
  );
}
