import type { Listening } from '../audio/capture';
import type { Hits, Timing } from '../model/types';
import { clock, store } from './store';

// a song is a video's own sound, one the user chose, or the demo beat standing in where the user has none
export type SongFrom = 'video' | 'user' | 'demo';

export interface Media {
  sourceFile: File | null; video: HTMLVideoElement | null;
  image: HTMLCanvasElement | null;   // a picture, drawn once at load with its long side no longer than 1920
  sourceWidth: number; sourceHeight: number; sourceDuration: number;   // 0 for an image
  songFile: File | null; songBuffer: AudioBuffer | null; audio: HTMLAudioElement | null; hits: Hits;
  songDuration: number;   // 0 with no song
  songFrom: SongFrom | null;
  live: Listening | null;   // the live input heard while live (see startLive); not loaded media, and never saved
  // The library clip shuffle put in place of the project's own video while live (see shuffle.ts): its file, the seconds
  // added to the live time heard to place it, and the project's own video and its size and length, kept aside to be put
  // back. null while the project's own shows. video and its size and length are the clip's; sourceFile stays the
  // project's, which Save and export use.
  clip: { file: File; shift: number; own: Pick<Media, 'video' | 'sourceWidth' | 'sourceHeight' | 'sourceDuration'> } | null;
}

export const noSong = (): Pick<Media, 'songFile' | 'songBuffer' | 'audio' | 'hits' | 'songDuration' | 'songFrom'> =>
  ({ songFile: null, songBuffer: null, audio: null, hits: { kick: [], snare: [], hat: [] }, songDuration: 0, songFrom: null });

export const media: Media = {
  sourceFile: null, video: null, image: null, sourceWidth: 0, sourceHeight: 0, sourceDuration: 0, ...noSong(), live: null, clip: null,
};

// a picture track (or image) with size, and for video a finite length
export const usable = (w: number, h: number, duration = 1) => w > 0 && h > 0 && duration > 0 && Number.isFinite(duration);
// a video let go: stopped, and its file's address freed
export function release(v: HTMLVideoElement | null): void {
  if (!v) return;
  if (v.src) URL.revokeObjectURL(v.src);
  v.pause(); v.removeAttribute('src'); v.load();
}

// Live, the playhead is the sound heard so far wrapped by the project's length (the whole of it for a length of 0), so
// the project loops as it does when played; what was wrapped off is the timing's song offset, so the music numbers, read
// at t + songOffset, follow the unwrapped time and the beat number never wraps. Both come from one reading, here only,
// so they always add up to it. The preview's tick calls this once a frame, and startLive as live begins.
let wrapped = 0;
export function followLive(): void {
  if (!media.live) return;
  const s = media.live.analysis.seconds, d = store.get().project.duration;
  clock.t = d > 0 ? s % d : s;
  wrapped = s - clock.t;
}

// Live hits grow in place. count, total and normalize keep what they worked out for a timing while its hits are the same
// object (see same in history.ts), so a new object holding the same arrays is handed out whenever a band has gained a
// hit, and the same one otherwise: they are worked out again when a hit arrives, not every frame.
let handed: { from: Hits; n: number; hits: Hits } | null = null;
function liveHits(from: Hits): Hits {
  const n = from.kick.length + from.snare.length + from.hat.length;
  if (handed?.from !== from || handed.n !== n) handed = { from, n, hits: { ...from } };
  return handed.hits;
}

// live, the sound's own: its tempo, first beat and hits, and as song offset what the playhead has wrapped off (see
// followLive)
export function timing(): Timing {
  if (media.live) {
    const { bpm, firstBeat, hits } = media.live.analysis.timing();
    return { bpm, firstBeat, songOffset: wrapped, hits: liveHits(hits) };
  }
  const { bpm, firstBeat, songOffset } = store.get().project;
  return { bpm, firstBeat, songOffset, hits: media.hits };
}

// A lamp beside the live meter (see LiveButton) is lit while its band's newest hit is under 0.12 s old, `heard` being
// the seconds of sound taken in so far.
export function lampLit(hits: number[], heard: number): boolean {
  const age = heard - (hits.at(-1) ?? -Infinity);
  return age >= 0 && age < 0.12;
}

// What live hears, watched once a frame: `t` seconds on the page's clock, `level` the sound's peak, `heard` the seconds
// of sound taken in. Sound under QUIET, or none coming in at all (heard standing still for half a second, when the
// level is not let fall), for 5 s on end from live's start on is said once ('quiet'); sound coming back clears it
// ('back'). since: when it was last loud, or live began.
export const QUIET = 0.005;
export interface Quiet { since: number; said: boolean; heard: number; at: number }
export const quietFrom = (t: number): Quiet => ({ since: t, said: false, heard: 0, at: t });
export function watchQuiet(q: Quiet, t: number, level: number, heard: number): { q: Quiet; say: 'quiet' | 'back' | null } {
  const at = heard > q.heard ? t : q.at;
  if (level >= QUIET && t - at < 0.5) return { q: { since: t, said: false, heard, at }, say: q.said ? 'back' : null };
  const now = !q.said && t - q.since >= 5;
  return { q: { ...q, said: q.said || now, heard, at }, say: now ? 'quiet' : null };
}
