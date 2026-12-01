import type { Hits, Timing } from '../model/types';
import { store } from './store';

export interface Media {
  sourceFile: File | null; video: HTMLVideoElement | null; image: HTMLImageElement | null;
  sourceWidth: number; sourceHeight: number; sourceDuration: number;   // 0 for an image
  songFile: File | null; songBuffer: AudioBuffer | null; audio: HTMLAudioElement | null; hits: Hits;
  songDuration: number;   // 0 with no song
}

export const noSong = () => ({ songFile: null, songBuffer: null, audio: null, hits: { kick: [], snare: [], hat: [] }, songDuration: 0 });

export const media: Media = {
  sourceFile: null, video: null, image: null, sourceWidth: 0, sourceHeight: 0, sourceDuration: 0, ...noSong(),
};

export function timing(): Timing {
  const { bpm, firstBeat, songOffset } = store.get().project;
  return { bpm, firstBeat, songOffset, hits: media.hits };
}
