import { useSyncExternalStore } from 'react';
import { createProject } from '../model/graph';
import type { NodeId, Project } from '../model/types';
import { media, noSong } from './media';

export interface AppState {
  project: Project; selected: NodeId | null; playing: boolean;
  message: string | null; exporting: { done: number; total: number } | null;
  mediaVersion: number;   // bumped whenever media.ts changes, so components re-read it
}

const initial = (): AppState => ({
  project: createProject(), selected: null, playing: false, message: null, exporting: null, mediaVersion: 0,
});

let state = initial();
const subs = new Set<() => void>();
const emit = () => subs.forEach((fn) => fn());

export const clock = { t: 0 };   // playhead in seconds; read it inside requestAnimationFrame

export const store = {
  get: () => state,
  set(patch: Partial<AppState>) { state = { ...state, ...patch }; emit(); },
  subscribe(fn: () => void) { subs.add(fn); return () => { subs.delete(fn); }; },
  reset() { state = initial(); clock.t = 0; media.audio?.pause(); Object.assign(media, noSong()); emit(); },
};

export function useApp<T>(pick: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => pick(state));
}
