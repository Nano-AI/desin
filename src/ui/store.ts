import { useSyncExternalStore } from 'react';
import type { Input } from '../audio/capture';
import { createProject } from '../model/graph';
import type { NodeId, Project } from '../model/types';
import type { FolderProject } from './folders';
import type { Item } from './library';
import { media, noSong } from './media';

export interface AppState {
  project: Project; selected: NodeId | null; playing: boolean;
  message: string | null; exporting: { done: number; total: number } | null;
  mediaVersion: number;   // bumped whenever media.ts changes, so components re-read it
  projectVersion: number; // bumped when the project is replaced as a whole (not by undo), so the canvas fits it to the view
  hint: string | null;    // the hint line's sentence about what is pointed at or focused; null: the default
  library: Item[];        // the media library as last read, the demo pair first (see refreshLibrary)
  libraryOpen: boolean;   // the library drawer is open
  recent: string[];       // the desktop app's recent projects, newest first; none on the web
  projectsFolder: string | null;   // the desktop app's projects folder; null until one is chosen, and on the web
  projects: FolderProject[];       // its projects as last listed, newest first (see refreshProjects)
  // following live sound (see startLive), every how many bars the footage changes by itself (see shuffle.ts; 0 off), and
  // the library set it draws from (null: every video); not part of the project, never saved or undone
  live: null | { input: Input; shuffle: Shuffle; shuffleSet: string | null };
}
export type Shuffle = 0 | 4 | 8 | 16 | 32;

const initial = (): AppState => ({
  project: createProject(), selected: null, playing: false, message: null, exporting: null, mediaVersion: 0, projectVersion: 0,
  hint: null, library: [], libraryOpen: false, recent: [],
  projectsFolder: null, projects: [], live: null,
});

let state = initial();
const subs = new Set<() => void>();
const emit = () => subs.forEach((fn) => fn());

export const clock = { t: 0 };   // playhead in seconds; read it inside requestAnimationFrame

// Undo and redo: the projects before and after the current one (immutable, so these are references), and the key and
// time of the last recorded edit, which a burst of the same edit is folded into. Changed only next to a store.set.
export const history = { undo: [] as Project[], redo: [] as Project[], key: '', at: 0 };
export const forget = () => Object.assign(history, { undo: [], redo: [], key: '' });

export const store = {
  get: () => state,
  set(patch: Partial<AppState>) { state = { ...state, ...patch }; emit(); },
  subscribe(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; },
  reset() { state = initial(); clock.t = 0; media.audio?.pause(); Object.assign(media, noSong()); forget(); emit(); },
};

// the same snapshot on a server render (a test's), so a component that reads the store renders there too
export function useApp<T>(pick: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => pick(state), () => pick(state));
}
