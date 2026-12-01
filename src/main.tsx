/// <reference types="vite/client" />
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import * as actions from './ui/actions';
import { media } from './ui/media';
import { clock, store } from './ui/store';

if (import.meta.env.DEV) Object.assign(window, { __desin: { store, clock, media, actions } });
createRoot(document.getElementById('root')!).render(<App />);
