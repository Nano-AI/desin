/// <reference types="vite/client" />
import { createRoot } from 'react-dom/client';
import { serialise } from './model/file';
import { App } from './ui/App';
import * as actions from './ui/actions';
import { media } from './ui/media';
import { clock, store } from './ui/store';

if (import.meta.env.DEV) Object.assign(window, { __desin: { store, clock, media, actions } });

const KEY = 'desin.project';
let autosave: string | null = null;
try { autosave = localStorage.getItem(KEY); } catch { /* storage blocked */ }
actions.start(autosave);
let saved = store.get().project, pending = false, timer: number | undefined;
const write = () => {
  if (!pending) return;
  pending = false;
  try { localStorage.setItem(KEY, serialise(saved)); } catch { /* full or blocked */ }
};
store.subscribe(() => {
  const { project } = store.get();
  if (project === saved) return;   // selection and playback do not count
  saved = project; pending = true;
  clearTimeout(timer);
  timer = window.setTimeout(write, 500);
});
// a page closed, or put away, inside the half second still keeps its last change
addEventListener('pagehide', () => { clearTimeout(timer); write(); });

createRoot(document.getElementById('root')!).render(<App />);

// a page an agent drives through tools/mcp, in dev only, when its address holds ?agent=<port>.<token>; a build has none of it
const agent = import.meta.env.DEV && new URLSearchParams(location.search).get('agent');
if (agent) void import('./dev/bridge').then((b) => b.connect(agent));
