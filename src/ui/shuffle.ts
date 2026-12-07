// Shuffle: while live, every few bars of the live beat the footage changes by itself to another video from the library,
// picked at random and started at a random point of it. The project is not touched: no undo step, no new length or
// names, no sound analysed, the graph as it was. What shows is media.video, and media.clip says which clip it is;
// media.sourceFile stays the project's own, which Save and export use. Leaving live puts the project's own video back
// (see unshuffle), so the preview shows what an export would.
import { backend, idOf, once, type Item } from './library';
import { media, release, timing, usable } from './media';
import { clock, store } from './store';

// Of the library's items, the one to change to, by r in [0, 1): any video of the set (every one when `set` is null, or
// names a set with no video left) but the demo's and the one showing (its id), each as likely; null when there is none.
export function pickOther(items: Item[], showing: string | null, r: number, set: string | null = null): Item | null {
  const videos = items.filter((i) => i.kind === 'video' && !i.demo);
  const inSet = videos.filter((i) => i.set === set), others = (inSet.length ? inSet : videos).filter((i) => i.id !== showing);
  return others.length ? others[Math.min(others.length - 1, Math.floor(r * others.length))] : null;
}

// where a clip of `seconds` starts, by r in [0, 1): anywhere but its last tenth and its last 5 s (its start, when short)
export const startAt = (seconds: number, r: number): number => r * Math.max(0, Math.min(0.9 * seconds, seconds - 5));

// The lines shuffle changes on, every `bars` bars of the beat: the furthest block of them the beat has reached (null
// before the first look, which only takes note), and whether this beat has just passed into a new one. Once per line
// however many frames see it; a grid that steps back and on again does not pass the same line twice.
export function crossing(furthest: number | null, beat: number, bars: number): { furthest: number; passed: boolean } {
  const block = Math.floor(beat / (4 * bars));
  return furthest !== null && block > furthest ? { furthest: block, passed: true } : { furthest: furthest ?? block, passed: false };
}

// a clip ready to show: its file, and its video loaded and standing `at` seconds into it
export interface Clip { file: File; video: HTMLVideoElement; at: number }
// A library video loaded as loadSource loads one and put at its start (see startAt; r); rejects when it cannot be drawn.
async function openClip(file: File, r: number): Promise<Clip> {
  const v = document.createElement('video');
  v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
  try {
    await once(v, 'loadeddata', () => { v.src = URL.createObjectURL(file); });
    if (!usable(v.videoWidth, v.videoHeight, v.duration)) throw new Error('empty');
    const at = startAt(v.duration, r);
    if (at > 0) await once(v, 'seeked', () => { v.currentTime = at; });
    return { file, video: v, at };
  } catch (e) { release(v); throw e; }
}

// what is followed: the live input, bar count and set, and the furthest block the beat a bar ahead has reached
let following: { live: unknown; bars: number; set: string | null; furthest: number | null } | null = null;
// the change coming: the beat it is due on, and its clip once ready
let next: { line: number; clip: Clip | null } | null = null;
// clips that could not be drawn, not tried again this session
// ponytail: one that failed by chance (a load over 10 s on a busy machine) is passed over until the page reloads; clear
// this when the library changes if that ever bites
const failed = new Set<string>();

// Once a frame (the preview's tick, after followLive). A bar before each line the next clip is picked and loaded, so it
// can draw the moment it shows: on the line, or once it is ready if it is late. One change at a time: a line passed
// while one is still on its way brings no other. Off or not live, or the input or bar count changed, what was on its
// way is let go. Another set chosen lets it go too, and the next change comes from that set at the next bar line.
export function followShuffle(open = openClip): void {
  const bars = store.get().live?.shuffle ?? 0, set = store.get().live?.shuffleSet ?? null;
  if (!media.live || !bars) { drop(); following = null; return; }
  if (following?.live !== media.live || following.bars !== bars) { drop(); following = { live: media.live, bars, set, furthest: null }; }
  const { bpm, firstBeat, songOffset } = timing();
  const beat = ((clock.t + songOffset - firstBeat) * bpm) / 60;   // the live beat number, which never wraps
  if (following.set !== set) {
    following.set = set;
    drop();
    void prepare(next = { line: (Math.floor(beat / 4) + 1) * 4, clip: null }, open);
  }
  const c = crossing(following.furthest, beat + 4, bars);
  following.furthest = c.furthest;
  if (c.passed && !next) void prepare(next = { line: c.furthest * 4 * bars, clip: null }, open);
  if (next?.clip && beat >= next.line) { show(next.clip); next = null; }
}
function drop(): void {
  if (next?.clip) release(next.clip.video);
  next = null;
}

// The next clip: any other video of the set chosen, or of the library (read now, as useFromLibrary reads it), loaded. One
// that cannot be drawn is skipped, and the next line tries another; with none to change to, nothing happens.
async function prepare(mine: NonNullable<typeof next>, open: typeof openClip): Promise<void> {
  let clip: Clip | null = null;
  const showing = media.clip?.file ?? media.sourceFile, items = await backend.list().catch(() => []);
  const set = store.get().live?.shuffleSet ?? null;
  const item = pickOther(items.filter((i) => !failed.has(i.id)), showing && idOf(showing.name, showing.size), Math.random(), set);
  const file = item && await backend.file(item.id).catch(() => null);
  if (item && file) clip = await open(file, Math.random()).catch(() => { failed.add(item.id); return null; });
  if (next !== mine) { if (clip) release(clip.video); }   // let go meanwhile
  else if (clip) mine.clip = clip;
  else next = null;
}

// The clip in place of what was showing, from its start now and on through the project's loops (the preview places it
// by the live time heard plus its shift). The project's own video is kept aside, paused, for unshuffle; a clip it
// replaces is let go.
function show(c: Clip): void {
  const { video, sourceWidth, sourceHeight, sourceDuration } = media, d = c.video.duration, heard = clock.t + timing().songOffset;
  const own = media.clip?.own ?? { video, sourceWidth, sourceHeight, sourceDuration };
  if (media.clip) release(video); else video?.pause();
  Object.assign(media, {
    video: c.video, sourceWidth: c.video.videoWidth, sourceHeight: c.video.videoHeight, sourceDuration: d,
    clip: { file: c.file, shift: (((c.at - heard) % d) + d) % d, own },
  });
  store.set({ mediaVersion: store.get().mediaVersion + 1 });
}

// The project's own video back where a shuffled clip shows, and the clip let go: when live stops, and before a video
// is loaded or cleared (which then lets the project's own go too). Nothing when none shows.
export function unshuffle(): void {
  if (!media.clip) return;
  release(media.video);
  Object.assign(media, { ...media.clip.own, clip: null });
  store.set({ mediaVersion: store.get().mediaVersion + 1 });
}
