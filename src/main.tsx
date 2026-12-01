/// <reference types="vite/client" />
import { createRoot } from 'react-dom/client';
import { serialise } from './model/file';
import { App } from './ui/App';
import * as actions from './ui/actions';
import { media } from './ui/media';
import { clock, store } from './ui/store';

if (import.meta.env.DEV) Object.assign(window, { __desin: { store, clock, media, actions } });

const KEY = 'desin.project';
try { actions.restore(localStorage.getItem(KEY)); } catch { /* storage blocked */ }
let saved = store.get().project, timer: number | undefined;
store.subscribe(() => {
  const { project } = store.get();
  if (project === saved) return;   // selection and playback do not count
  saved = project;
  clearTimeout(timer);
  timer = window.setTimeout(() => { try { localStorage.setItem(KEY, serialise(project)); } catch { /* full or blocked */ } }, 500);
});

createRoot(document.getElementById('root')!).render(<App />);
