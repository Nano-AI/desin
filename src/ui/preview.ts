import { sourceTime } from '../model/time';
import type { NodeId } from '../model/types';
import { Engine } from '../render/engine';
import { media, timing } from './media';
import { clock, store } from './store';

const thumbs = new Map<NodeId, HTMLCanvasElement>();
export function registerThumb(node: NodeId, canvas: HTMLCanvasElement | null): void {
  if (canvas) thumbs.set(node, canvas); else thumbs.delete(node);
}

let snapshot: (() => Promise<Blob | null>) | null = null;
// the result as a PNG; toBlob copies the canvas at once, while present()'s drawing is still there
export function resultPng(): Promise<Blob | null> {
  return snapshot ? snapshot() : Promise.resolve(null);
}

export function startPreview(canvas: HTMLCanvasElement): () => void {
  const engine = new Engine(canvas);
  snapshot = () => { engine.present('out'); return new Promise((resolve) => canvas.toBlob(resolve, 'image/png')); };
  let raf = 0, last = 0, frame = 0, w = 0, h = 0;
  let lastT = 0, lastOffset = 0, wasPlaying = false, blocked = false;
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const { project, playing, selected } = store.get();
    const dt = last ? (now - last) / 1000 : 0;
    last = now;

    const a = media.audio, off = project.songOffset;
    if (playing && !wasPlaying) blocked = false;   // a play press: let the song try again
    wasPlaying = playing;
    if (playing) {
      // a playing song is the clock, unless a seek or a song drag moved things since the last frame
      if (a && !a.paused && clock.t === lastT && off === lastOffset) clock.t = Math.max(0, a.currentTime - off);
      else clock.t += dt;
      if (clock.t >= project.duration) clock.t = 0;
    }
    if (a) {
      const want = clock.t + off;
      // past the song's end (or not allowed to play yet) the wall clock runs on in silence
      if (!playing || blocked || !(want < Math.min(a.duration, media.songDuration))) { if (!a.paused) a.pause(); }
      else if (a.paused || Math.abs(a.currentTime - want) > 0.05) {
        a.currentTime = want;
        a.play().catch((e: DOMException) => { if (e.name === 'NotAllowedError') blocked = true; });
      }
    }
    lastT = clock.t; lastOffset = off;

    const v = media.video;
    if (v) {
      const want = sourceTime(clock.t, media.sourceDuration);
      const d = Math.abs(v.currentTime - want);
      // ponytail: the preview video free-runs and is nudged; exact frames are export's job.
      if (playing ? d > 0.15 && d < media.sourceDuration - 0.15 : d > 0.01) v.currentTime = want;
      if (playing && v.paused) v.play().catch(() => {});
      else if (!playing && !v.paused) v.pause();
    }

    // setSize reallocates the canvas: only when the size changes
    const s = media.sourceWidth ? Math.min(1280 / media.sourceWidth, 720 / media.sourceHeight) : 0;
    const nw = s ? Math.max(1, Math.round(media.sourceWidth * s)) : 1280;
    const nh = s ? Math.max(1, Math.round(media.sourceHeight * s)) : 720;
    if (nw !== w || nh !== h) { w = nw; h = nh; engine.setSize(w, h); }

    const el = v ?? media.image;
    const ready = el && (!v || v.readyState >= 2);
    engine.renderGraph(project, clock.t, timing(), ready ? el : null, media.sourceWidth, media.sourceHeight);
    if (frame++ % 6 === 0) {
      for (const [id, c] of thumbs) {
        const g = c.getContext('2d');
        if (!g) continue;
        // fit inside the thumbnail; the cleared bars show the black behind it
        const k = Math.min(c.width / canvas.width, c.height / canvas.height), dw = canvas.width * k, dh = canvas.height * k;
        engine.present(id);
        g.clearRect(0, 0, c.width, c.height);
        g.drawImage(canvas, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
      }
    }
    engine.present(selected ?? 'out');
  };
  raf = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(raf); snapshot = null; engine.dispose(); };
}
