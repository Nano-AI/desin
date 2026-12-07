import { Provider as TipProvider } from '@radix-ui/react-tooltip';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { needsVideo } from '../model/graph';
import {
  cancelExport, choose, DEMO, demoWanted, dropItem, exportVideo, fullScreen, hasOwnUndo, hint, hinted, loadDemo, openDropped, openMedia, openProject,
  fFills, pause, play, redo, refreshProjects, saveProject, savePng, showLibrary, spacePlays, undo, windowDrag,
} from './actions';
import { Canvas } from './Canvas';
import { isDesktop, listenDrops } from './desktop';
import { Icon } from './icons';
import { Knobs } from './Knobs';
import { LibraryDrawer } from './LibraryDrawer';
import { LiveButton } from './LiveButton';
import { MEDIA } from './library';
import { media } from './media';
import { startPreview } from './preview';
import { StartDialog } from './StartDialog';
import { Timeline } from './Timeline';
import { Tip } from './Tip';
import { store, useApp } from './store';
import { LIVE } from './words';
import './app.css';

// files from outside, or an item dragged out of the library drawer
const carries = (e: DragEvent) => e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes(MEDIA);

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null), picker = useRef<HTMLInputElement>(null), projectPicker = useRef<HTMLInputElement>(null), songPicker = useRef<HTMLInputElement>(null);
  const startDialog = useRef<HTMLDialogElement>(null), newButton = useRef<HTMLButtonElement>(null), libraryButton = useRef<HTMLButtonElement>(null);
  const libraryOpen = useApp((s) => s.libraryOpen);
  const message = useApp((s) => s.message);
  const hasSource = useApp(() => media.sourceFile !== null);
  const wanted = useApp((s) => s.project.media.source);
  // the result is drawn without a video unless it shows the video
  const needs = useApp((s) => needsVideo(s.project)), ready = hasSource || !needs;
  const exporting = useApp((s) => s.exporting), busy = exporting !== null;
  const live = useApp((s) => s.live !== null);
  // the result is on the whole screen (see fullScreen)
  const [full, setFull] = useState(false);
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  // a file dragged over the window: enter and leave fire for every element crossed, so count them
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  useEffect(() => startPreview(canvas.current!), []);
  // the start dialog, the desktop app's projects in it read again each time; the desktop app starts on it
  const showStart = () => { if (isDesktop) void refreshProjects(); startDialog.current?.showModal(); };
  useEffect(() => { if (isDesktop) showStart(); }, []);
  // the desktop app's window hears of drags in place of the page: files from outside, with their paths, and library items
  useEffect(() => (isDesktop ? listenDrops((type, paths) => setOver(windowDrag(type, paths))) : undefined), []);
  // Fields you type in keep the browser's own undo, except the formula box (see hasOwnUndo). Nothing is undone under an open menu, list or dialog: the add
  // menu, or a list or right-click menu drawn over the page, may name a node the undo would take away, and the start dialog stands over the editor.
  // Space plays and pauses unless it is meant for what has focus (see spacePlays), a modifier key is held, or the add
  // menu or a dialog is open, or live (the sound is the clock); held down, it toggles once. F puts the result on the whole
  // screen and back, unless typed into a field or a list or menu (see fFills), held with a modifier key, taken already,
  // or the add menu, the Live menu or a dialog is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (e.key === ' ' && !(e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) && t && !store.get().exporting && !store.get().live
        && !document.querySelector('.radial:not([inert]), dialog[open]') && spacePlays(t.localName, (t as HTMLInputElement).type, (s) => t.closest(s))) {
        e.preventDefault();
        if (!e.repeat) (store.get().playing ? pause : play)();
      }
      if (e.key.toLowerCase() === 'f' && !(e.ctrlKey || e.altKey || e.metaKey) && !e.defaultPrevented && !e.repeat
        && (!t || fFills(t.localName, (t as HTMLInputElement).type, (s) => t.closest(s)))
        && !document.querySelector('.radial:not([inert]), dialog[open], .live-menu[data-open]')) {
        fullScreen();
        return;
      }
      // the desktop app saves with Cmd+S, and saves as with Cmd+Shift+S
      if (isDesktop && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && !store.get().exporting) {
        e.preventDefault();
        if (!e.repeat) void saveProject(e.shiftKey);
        return;
      }
      if (!(e.metaKey || e.ctrlKey) || (t && hasOwnUndo(t.localName, (t as HTMLInputElement).type, t.getAttribute('aria-label')))
        || t?.closest('[data-radix-popper-content-wrapper]') || document.querySelector('.radial:not([inert]), dialog[open]')) return;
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
      onDragEnter={(e) => { if (carries(e)) setOver(++depth.current > 0); }}
      onDragLeave={(e) => { if (carries(e)) setOver(--depth.current > 0); }}
      onDragOver={(e) => e.preventDefault()}
      onDragEnd={() => { depth.current = 0; setOver(false); }}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0; setOver(false);
        const id = e.dataTransfer.getData(MEDIA);
        if (id) dropItem(id); else openDropped([...e.dataTransfer.files]);
      }}>
      <div className="top">
        {/* each button's word hides on a narrow window, and only then does its tooltip show; its label stays */}
        <Tip label="New" narrow><button ref={newButton} aria-label="new" inert={busy} onClick={showStart}
          {...hinted('Start a new project from a template.')}><Icon name="new" /><span>New</span></button></Tip>
        <Tip label="Open" narrow><button aria-label="open" inert={busy} onClick={() => (isDesktop ? choose('project') : projectPicker.current?.click())}
          {...hinted('Open a saved project file.')}><Icon name="open" /><span>Open</span></button></Tip>
        <input ref={projectPicker} type="file" accept=".json,.desin,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) openProject(f); e.target.value = ''; }} />
        <Tip label="Save" narrow><button aria-label="save" inert={busy} onClick={() => saveProject()}
          {...hinted(isDesktop ? 'Save the project. Shift-Command-S saves it under a new name.' : 'Save this project as a file.')}>
          <Icon name="save" /><span>Save</span></button></Tip>
        <Tip label="Library" narrow><button ref={libraryButton} aria-label="Library" aria-expanded={libraryOpen} aria-controls={libraryOpen ? 'library' : undefined} inert={busy}
          onClick={() => showLibrary(!libraryOpen)}
          {...hinted('Your videos, pictures and songs.')}><Icon name="library" /><span>Library</span></button></Tip>
        <span className="message" role="status">{message}</span>
        <Tip label="Add song" narrow><button aria-label="Add song" inert={busy} onClick={() => (isDesktop ? choose('song') : songPicker.current?.click())}
          {...hinted('Choose the music the visuals follow.')}><Icon name="song" /><span>Add song</span></button></Tip>
        <input ref={songPicker} type="file" accept="audio/*" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) openMedia(f, 'song'); e.target.value = ''; }} />
        <LiveButton busy={busy} />
        <Tip label="Snapshot" narrow><button aria-label="Snapshot" inert={busy} disabled={!ready} onClick={savePng}
          {...hinted('Save the current frame as a picture.')}><Icon name="camera" /><span>Snapshot</span></button></Tip>
        {/* Export goes while exporting, with no leave or blur to clear its sentence: its press clears it */}
        {exporting ? <>
          <progress aria-label="export" value={exporting.done} max={exporting.total} />
          <Tip label="Cancel" narrow><button aria-label="cancel" autoFocus onClick={cancelExport}><Icon name="close" /><span>Cancel</span></button></Tip>
        </> : <Tip label="Export" narrow><button className="primary" aria-label="export" disabled={!ready || live} onClick={() => { hint(null); exportVideo(); }}
          {...hinted('Make the finished video file.')}><Icon name="export" /><span>Export</span></button></Tip>}
      </div>
      {/* display: contents, so its children are the app grid's own cells */}
      <div className="body" inert={busy}>
        <div className="result">
          <canvas ref={canvas} />
          {ready && <Tip label="full screen"><button className="full" aria-label="full screen" aria-pressed={full} onClick={fullScreen}
            {...hinted(LIVE.full)}><Icon name="full" /></button></Tip>}
          {!ready && <>
            <button className="drop" onClick={() => (isDesktop ? choose('source') : picker.current?.click())}>
              <Icon name="plus" size={48} />
              {wanted ? `drop ${wanted} again` : 'drop a video'}
            </button>
            {/* the demo video always; its beat worked out as if the project named the demo video already */}
            <button className="demo" onClick={() => loadDemo(
              demoWanted({ ...store.get().project.media, source: DEMO.source }, { source: false, song: media.songFile !== null }),
            )}>Use the demo clip</button>
          </>}
          <input ref={picker} type="file" accept="video/*,image/*" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) openMedia(f, 'source'); e.target.value = ''; }} />
        </div>
        <Knobs />
        <Canvas />
        {libraryOpen && <LibraryDrawer onClose={() => { showLibrary(false); libraryButton.current?.focus(); }} />}
        <Timeline />
      </div>
      <StartDialog ref={startDialog} onClose={() => newButton.current?.focus()} />
      {over && <div className="dropframe" />}
    </div>
    </TipProvider>
  );
}
