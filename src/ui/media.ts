import type { Hits, Timing } from '../model/types';
import { store } from './store';

// a song is a video's own sound, one the user chose, or the demo beat standing in where the user has none
export type SongFrom = 'video' | 'user' | 'demo';

export interface Media {
  sourceFile: File | null; video: HTMLVideoElement | null;
  image: HTMLCanvasElement | null;   // a picture, drawn once at load with its long side no longer than 1920
  sourceWidth: number; sourceHeight: number; sourceDuration: number;   // 0 for an image
  songFile: File | null; songBuffer: AudioBuffer | null; audio: HTMLAudioElement | null; hits: Hits;
  songDuration: number;   // 0 with no song
  songFrom: SongFrom | null;
}

export const noSong = (): Pick<Media, 'songFile' | 'songBuffer' | 'audio' | 'hits' | 'songDuration' | 'songFrom'> =>
  ({ songFile: null, songBuffer: null, audio: null, hits: { kick: [], snare: [], hat: [] }, songDuration: 0, songFrom: null });

export const media: Media = {
  sourceFile: null, video: null, image: null, sourceWidth: 0, sourceHeight: 0, sourceDuration: 0, ...noSong(),
};

export function timing(): Timing {
  const { bpm, firstBeat, songOffset } = store.get().project;
  return { bpm, firstBeat, songOffset, hits: media.hits };
}
