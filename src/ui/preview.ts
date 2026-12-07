import { addNode, allPictures, connectPicture, pictureOrder } from '../model/graph';
import { drivesOf, valuesAt } from '../model/params';
import { REGISTRY } from '../model/registry';
import { sourceTime } from '../model/time';
import type { NodeId, NodeType, Project, Timing } from '../model/types';
import { Engine } from '../render/engine';
import { followLive, media, timing } from './media';
import { followShuffle } from './shuffle';
import { clock, store } from './store';

// Each thumbnail canvas and what it shows: a node's id, or '+' and a type for a picker item showing a new node of that
// type. Several canvases may show the same thing. Returns the cleanup for a React ref callback.
const thumbs = new Map<HTMLCanvasElement, string>();
export function registerThumb(key: string, canvas: HTMLCanvasElement | null): (() => void) | undefined {
  if (!canvas) return;
  thumbs.set(canvas, key);
  return () => { thumbs.delete(canvas); };
}
// the open picker: the picture its effect tiles are wired from, and the tile under the pointer or keyboard
export const picking: { from: NodeId; hover: NodeType | null } = { from: 'source', hover: null };

const N = 48;
// Several number nodes, each at N + 1 times from `from` over `span` seconds. Each time point works out every node once
// for all of them, so the cost grows with the graph, not with the graph times the cards.
function sampleAll(p: Project, ids: NodeId[], from: number, span: number, tm: Timing): number[][] {
  const out = ids.map((): number[] => []);
  for (let i = 0; i <= N; i++) valuesAt(p, ids, from + (span * i) / N, tm).forEach((v, k) => out[k].push(v));
  return out;
}
// A trace: values as one accent line across c, lowest at the bottom, highest at the top. The canvases are drawn at
// twice their size on screen, so the line shows 1.5 px wide.
function trace(c: HTMLCanvasElement, vs: number[]): CanvasRenderingContext2D | null {
  const g = c.getContext('2d');
  if (!g) return null;
  const pad = 3, lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo;
  g.clearRect(0, 0, c.width, c.height);
  g.beginPath();
  vs.forEach((v, i) => g.lineTo((i / N) * c.width, span > 0 && Number.isFinite(span) ? pad + ((hi - v) / span) * (c.height - 2 * pad) : c.height / 2));
  g.strokeStyle = '#ff3ea5';
  g.lineWidth = 3;
  g.stroke();
  return g;
}
// a number tile: a new node of its type over the next two beats
function tileTrace(c: HTMLCanvasElement, p: Project, type: NodeType, t: number, tm: Timing): void {
  const { project, id } = addNode(p, type, 0, 0);
  if (id) trace(c, sampleAll(project, [id], t, 120 / tm.bpm, tm)[0]);
}
// the number cards on screen: each node from two beats before the playhead to two after, the playhead a white line in
// the middle
function cardTraces(p: Project, t: number, tm: Timing): void {
  const shown = [...traces].filter(([c, id]) => onScreen.has(c) && p.nodes[id]);
  const vs = sampleAll(p, shown.map(([, id]) => id), t - 120 / tm.bpm, 240 / tm.bpm, tm);
  shown.forEach(([c], k) => {
    const g = trace(c, vs[k]);
    if (!g) return;
    g.beginPath();
    g.moveTo(c.width / 2, 0);
    g.lineTo(c.width / 2, c.height);
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.stroke();
  });
}
// each number card's trace and its node; only those on screen are drawn
const traces = new Map<HTMLCanvasElement, NodeId>();
const onScreen = new WeakSet<Element>();
let watch: IntersectionObserver | null = null;
export function registerTrace(node: NodeId, canvas: HTMLCanvasElement | null): (() => void) | undefined {
  if (!canvas) return;
  watch ??= new IntersectionObserver((seen) => {
    for (const e of seen) {
      if (e.isIntersecting) onScreen.add(e.target); else onScreen.delete(e.target);
    }
  });
  traces.set(canvas, node);
  watch.observe(canvas);
  return () => { traces.delete(canvas); watch?.unobserve(canvas); };
}
// where a number node shows its current value
const values = new Map<NodeId, HTMLElement>();
export function registerValue(node: NodeId, el: HTMLElement | null): void {
  if (el) values.set(node, el); else values.delete(node);
}
const valueText = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2));

let snapshot: (() => Promise<Blob | null>) | null = null;
// the result as a PNG; toBlob copies the canvas at once, while present()'s drawing is still there
export function resultPng(): Promise<Blob | null> {
  return snapshot ? snapshot() : Promise.resolve(null);
}

export function startPreview(canvas: HTMLCanvasElement): () => void {
  let engine: Engine;
  // no WebGL2: the page stays, and says why the result is empty
  try { engine = new Engine(canvas); } catch { store.set({ message: 'desin needs a newer browser' }); return () => {}; }
  snapshot = () => { engine.present('out'); return new Promise((resolve) => canvas.toBlob(resolve, 'image/png')); };
  let raf = 0, last = 0, frame = 0, w = 0, h = 0;
  let lastT = 0, lastOffset = 0, wasPlaying = false, blocked = false;
  // Loading starts playback with no gesture (the demo, the library's files on reload), which the browser refuses the song
  // and the video's own sound: the next press or key lets them try again, and a refusal blocks them again.
  const unblock = () => { blocked = false; };
  addEventListener('pointerdown', unblock, true);
  addEventListener('keydown', unblock, true);
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const { project, playing, selected } = store.get();
    const dt = last ? (now - last) / 1000 : 0;
    last = now;

    const a = media.audio, off = project.songOffset;
    if (playing && !wasPlaying) blocked = false;   // a play press: let the song try again
    wasPlaying = playing;
    // live, the sound heard so far is the clock, so hits, beat and picture keep together
    if (media.live) followLive();
    else if (playing) {
      // a playing song is the clock, unless a seek or a song drag moved things since the last frame
      if (a && !a.paused && clock.t === lastT && off === lastOffset) clock.t = Math.max(0, a.currentTime - off);
      else clock.t += dt;
      if (clock.t >= project.duration) clock.t = 0;
    }
    followShuffle();   // live, the footage may change on a bar line
    if (a) {
      const want = clock.t + off;
      // past the song's end (or not allowed to play yet) the wall clock runs on in silence; live, the song is silent
      if (!playing || blocked || media.live || !(want < Math.min(a.duration, media.songDuration))) { if (!a.paused) a.pause(); }
      else if (a.paused || Math.abs(a.currentTime - want) > 0.05) {
        a.currentTime = want;
        a.play().catch((e: DOMException) => { if (e.name === 'NotAllowedError') blocked = true; });
      }
    }
    lastT = clock.t; lastOffset = off;

    const v = media.video, tm = timing();
    if (v) {
      // live, a shuffled clip plays on through the project's loops from where it began, looping only at its own end;
      // otherwise the video keeps to the playhead
      const want = sourceTime(media.live && media.clip ? clock.t + tm.songOffset + media.clip.shift : clock.t, media.sourceDuration);
      const d = Math.abs(v.currentTime - want);
      // ponytail: the preview video free-runs and is nudged; exact frames are export's job.
      if (playing ? d > 0.15 && d < media.sourceDuration - 0.15 : d > 0.01) v.currentTime = want;
      // Its own sound at the sound slider's level (drivesOf keeps it within 0..1). Silent while paused, while the song is
      // that sound already, while live, and while the browser refuses sound without a press: then the picture plays on,
      // muted.
      const level = drivesOf(project, 'source', clock.t, tm).sound.value;
      v.volume = level;
      v.muted = !playing || blocked || !!media.live || media.songFrom === 'video' || level <= 0;
      if (playing && v.paused) v.play().catch((e: DOMException) => { if (e.name === 'NotAllowedError') blocked = true; });
      else if (!playing && !v.paused) v.pause();
    }

    // setSize reallocates the canvas: only when the size changes
    const s = media.sourceWidth ? Math.min(1280 / media.sourceWidth, 720 / media.sourceHeight) : 0;
    const nw = s ? Math.max(1, Math.round(media.sourceWidth * s)) : 1280;
    const nh = s ? Math.max(1, Math.round(media.sourceHeight * s)) : 720;
    if (nw !== w || nh !== h) { w = nw; h = nh; engine.setSize(w, h); }

    // Picker tiles are drawn as scratch nodes added to a copy of the project, which never reaches the store: one picture
    // tile a frame in turn, and the hovered one every frame, since it fills the result. An effect is wired from
    // picking.from. A scratch node the model refuses (the project is full) is skipped.
    const n = frame++;
    const pictures = [...new Set(thumbs.values())].filter((k) => k.startsWith('+') && REGISTRY[k.slice(1) as NodeType].family === 'picture');
    const turn = pictures[n % pictures.length];
    const hover = picking.hover && REGISTRY[picking.hover].family === 'picture' ? `+${picking.hover}` : undefined;
    let shown = project;
    const tile = new Map<string, NodeId>();
    for (const key of new Set([turn, hover])) {
      if (!key) continue;
      const type = key.slice(1) as NodeType;
      const r = addNode(shown, type, 0, 0);
      if (r.project === shown) continue;
      shown = REGISTRY[type].inputs ? connectPicture(r.project, picking.from, { to: r.id, index: 0 }) : r.project;
      tile.set(key, r.id);
    }
    // unconnected pictures are drawn too, so every node shows its picture
    const reachable = new Set(pictureOrder(shown));
    const extra = allPictures(shown).filter((id) => !reachable.has(id));
    const el = v ?? media.image;
    const ready = el && (!v || v.readyState >= 2);
    engine.renderGraph(shown, clock.t, tm, ready ? el : null, media.sourceWidth, media.sourceHeight, extra, !v, project);
    // fit inside the thumbnail; the cleared bars show the black behind it
    const copy = (node: NodeId, c: HTMLCanvasElement) => {
      const g = c.getContext('2d');
      if (!g) return;
      const k = Math.min(c.width / canvas.width, c.height / canvas.height), dw = canvas.width * k, dh = canvas.height * k;
      engine.present(node);
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(canvas, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
    };
    const mine = turn && tile.get(turn);
    if (mine) for (const [c, key] of thumbs) if (key === turn) copy(mine, c);
    if (n % 15 === 0) {
      const ids = [...values.keys()].filter((id) => project.nodes[id]);
      valuesAt(project, ids, clock.t, tm).forEach((v, k) => { values.get(ids[k])!.textContent = valueText(v); });
    }
    if (n % 6 === 0) {
      for (const [c, key] of thumbs) {
        if (!key.startsWith('+')) copy(key, c);
        else if (REGISTRY[key.slice(1) as NodeType].family === 'number') tileTrace(c, project, key.slice(1) as NodeType, clock.t, tm);
      }
      cardTraces(project, clock.t, tm);
    }
    engine.present((hover && tile.get(hover)) || (selected ?? 'out'));
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf); snapshot = null; engine.dispose();
    removeEventListener('pointerdown', unblock, true);
    removeEventListener('keydown', unblock, true);
  };
}
