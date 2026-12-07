// The page side of tools/mcp (desin's MCP server), dev only: main.tsx loads it when the page's address holds
// ?agent=<port>.<token>. It long-polls the server's hub on 127.0.0.1 for one named command at a time, runs it against
// the app, and posts the result back. No command runs code it is sent: each is an operation below with its arguments.
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';
import { canExport, exportMp4, exportSize } from '../export/exportMp4';
import { compile, MAX_CODE, MAX_VARS, validVar, WORDS } from '../model/expr';
import { parseProject, serialise } from '../model/file';
import { MAX_FRAMES, MAX_NODES, pictureOrder, takesFormula, validId } from '../model/graph';
import { frameAround } from '../model/layout';
import { paramDefs, REGISTRY, type NodeDef, type ParamDef } from '../model/registry';
import { sourceTime } from '../model/time';
import type { GraphNode, NodeId, NodeType } from '../model/types';
import { Engine } from '../render/engine';
import type * as Actions from '../ui/actions';
import * as actions from '../ui/actions';
import { kindOf, typeOf } from '../ui/library';
import { media, timing } from '../ui/media';
import { history, store } from '../ui/store';
import { GROUP, HINT } from '../ui/words';

class Refused extends Error {}
const fail = (why: string): never => { throw new Refused(why); };
const now = () => store.get().project;
const isPicture = (n: GraphNode) => REGISTRY[n.type].family === 'picture';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const said = (n: GraphNode) => `${n.type} ${n.id}`;

// One op of desin_build; the server has checked each op's fields against its kind.
export interface Op {
  op: 'add' | 'wire' | 'drive' | 'set' | 'remove' | 'tidy' | 'frame';
  as?: string; type?: string; sliders?: Record<string, number>; text?: string; formula?: string; vars?: Record<string, string>;
  from?: string; to?: string; input?: number; node?: string; slider?: string; start?: number; end?: number; name?: string; around?: string[];
}

// a slider (or, with maps, a picture-only input) of these params by name; refused with the ones there are
function findParam(defs: ParamDef[], of: string, name: string | undefined, maps = false): ParamDef {
  const d = defs.find((x) => x.name === name);
  if (d && (maps || !d.map)) return d;
  if (d) return fail(`'${name}' on ${of} takes only a picture: wire one into it with drive`);
  const sliders = defs.filter((x) => !x.map).map((x) => `${x.name} ${x.min}..${x.max}`).join(', ') || 'none';
  const only = defs.filter((x) => x.map).map((x) => x.name);
  return fail(`${of} has no slider '${name}'; its sliders: ${sliders}${only.length ? `; picture-only inputs: ${only.join(', ')}` : ''}`);
}
const inRange = (d: ParamDef, v: unknown, what: string): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= d.min && v <= d.max ? v : fail(`${what} must be from ${d.min} to ${d.max}, not ${String(v)}`);
function checkFormula(code: string, vars: readonly string[]): void {
  const c = compile(code, vars);
  if (!c.ok) fail(`formula: ${c.error} (line ${c.line}, character ${c.at + 1})`);
}
// each hole as src/model/text.ts reads it: up to the first } on its line, a trailing :0 to :4 its decimals
function checkText(text: string, vars: readonly string[]): void {
  if (text.length > MAX_CODE) fail(`text: at most ${MAX_CODE} characters`);
  for (const m of text.matchAll(/\{([^{}\n]*)\}/g)) {
    const c = compile(m[1].replace(/:[0-4]$/, ''), vars);
    if (!c.ok) fail(`text hole {${m[1]}}: ${c.error}`);
  }
}
const badVar = (name: string, def: NodeDef) => `'${name}' can't name a variable: use a lowercase word of up to 12 letters, digits and _, `
  + `not a function's name (sin, mix, ...), pi, tau or a keyword (if, and, or, not, for, in)`
  + (def.params.length ? `, nor one of the node's sliders (${def.params.map((d) => d.name).join(', ')})` : '');

// Runs desin_build's ops in order through the app's actions, as one undo step, and stops at the first it refuses. A
// ref is an alias (an earlier op's `as`, here or in an earlier call), a node id, 'source' or 'out'. Returns the aliases
// after, how many ops were applied, and why the next one was refused (null when all were).
export function runOps(a: typeof Actions, ops: Op[], given: Record<string, NodeId>): { aliases: Record<string, NodeId>; applied: number; error: string | null } {
  const aliases = { ...given };
  const node = (ref: string | undefined): GraphNode => {
    const named = ref !== undefined && Object.hasOwn(aliases, ref), id = named ? aliases[ref] : ref ?? '';
    const n = Object.hasOwn(now().nodes, id) ? now().nodes[id] : undefined;
    if (n) return n;
    if (named) return fail(`'${ref}' named ${id}, which has been removed`);
    return fail(`unknown ref '${ref}': not an alias (${Object.keys(aliases).join(', ') || 'none yet'}) nor a node id`);
  };
  const held = (id: NodeId, type: NodeType, s: string) => (type === 'code' ? a.setCodeText(id, s) : a.setTemplate(id, s));

  function step(op: Op): void {
    switch (op.op) {
      case 'add': {
        const type = op.type as NodeType;
        if (!a.OFFER.includes(type)) fail(`unknown node type '${op.type}'; valid: ${a.OFFER.join(', ')}`);
        if (op.as !== undefined) {
          if (!/^[A-Za-z_][\w-]{0,39}$/.test(op.as) || validId(op.as)) {
            fail(`'${op.as}' can't be an alias: up to 40 letters, digits, _ and -, starting with a letter, and not source, out or n<number>`);
          }
          const had = Object.hasOwn(aliases, op.as) ? aliases[op.as] : null;
          if (had && now().nodes[had]) fail(`the alias '${op.as}' already names ${had}; pick another`);
        }
        const def = REGISTRY[type], holds = type === 'code' || type === 'text';
        if (op.formula !== undefined && type !== 'code') fail(`formula is for code nodes, not ${type}`);
        if (op.text !== undefined && type !== 'text') fail(`text is for text nodes, not ${type}`);
        const vars = Object.entries(op.vars ?? {});
        if (vars.length && !holds) fail(`vars are for code and text nodes, not ${type}`);
        if (vars.length > MAX_VARS) fail(`at most ${MAX_VARS} vars`);
        const wired = vars.map(([name, ref]) => {
          if (!validVar(name) || def.params.some((d) => d.name === name)) fail(badVar(name, def));
          const src = node(ref);
          if (isPicture(src)) fail(`var '${name}': ${said(src)} is a picture; a variable takes a number node`);
          return [name, src.id] as const;
        });
        const names = vars.map(([name]) => name);
        if (op.formula !== undefined) checkFormula(op.formula, names);
        if (op.text !== undefined) checkText(op.text, names);
        const set = Object.entries(op.sliders ?? {}).map(([s, v]) => [s, inRange(findParam(def.params, `a ${type}`, s), v, s)] as const);
        // everything is checked: from here on the op is applied whole
        const id = a.add(type, 0, 0) || fail(`the project is full (${MAX_NODES} nodes)`);
        if (op.as !== undefined) aliases[op.as] = id;
        if (wired.length) {
          // A variable is wired into the + pin, which names it after its source, then renamed; with the formula empty
          // meanwhile, as a name the formula already reads can't be taken (the default text reads bpm and bar).
          const keep = op.formula ?? op.text ?? (type === 'code' ? now().nodes[id].code : now().nodes[id].text) ?? '';
          held(id, type, '');
          for (const [name, src] of wired) {
            a.wire(src, { node: id, param: '+' });
            const vs = now().nodes[id].vars ?? [], got = vs[vs.length - 1];
            if (got === undefined || (got !== name && !a.renameVariable(id, got, name))) fail(`couldn't make the variable '${name}'`);
          }
          held(id, type, keep);
        } else if (op.formula !== undefined) a.setCodeText(id, op.formula);
        else if (op.text !== undefined) a.setTemplate(id, op.text);
        for (const [s, v] of set) a.setSlider(id, s, { start: v });
        return;
      }
      case 'wire': {
        const from = node(op.from), to = node(op.to), i = op.input ?? 0, n = to.inputs.length;
        if (!isPicture(from) || from.id === 'out') fail(`${said(from)} gives no picture to wire; drive puts a number into a slider`);
        if (!n) fail(`${said(to)} takes no picture input${isPicture(to) ? '' : ' (it is a number node)'}`);
        if (!Number.isInteger(i) || i < 0 || i >= n) fail(`${said(to)} has picture input${n > 1 ? 's 0 and 1' : ' 0'}, not ${i}`);
        if (to.inputs[i] === from.id) return;
        if (!a.canWire(from.id, { to: to.id, index: i })) fail(`wiring ${said(from)} into ${said(to)} would make a loop`);
        a.wire(from.id, { to: to.id, index: i });
        return;
      }
      case 'drive': {
        // from a node, or (the server lets through exactly one of the two) by a formula of the slider's own
        const from = op.formula === undefined ? node(op.from) : null, n = node(op.node);
        if (from?.id === 'out') fail('out gives nothing to wire');
        const d = findParam(paramDefs(n), said(n), op.slider, from !== null);
        if (from === null) {
          if (!takesFormula(n, d)) fail(`'${d.name}' is a variable of ${said(n)}: it takes a number node, not a formula; put the formula in the node's own`);
          checkFormula(op.formula!, []);
          const c = compile(op.formula!);
          if (c.ok && c.loops) fail('Loops need a code node: add one with this formula and drive from it');
        } else {
          if (d.map && !isPicture(from)) fail(`'${d.name}' on ${said(n)} takes only a picture; ${said(from)} is a number`);
          if (isPicture(from) && (!isPicture(n) || n.vars?.includes(d.name))) fail(`a picture drives only a picture node's slider; '${d.name}' on ${said(n)} takes a number`);
          if (d.map && (op.start !== undefined || op.end !== undefined)) fail(`'${d.name}' takes only a picture: it has no start or end`);
          if (n.params[d.name].from !== from.id && !a.canWire(from.id, { node: n.id, param: d.name })) fail(`driving ${said(n)} from ${said(from)} would make a loop`);
        }
        const patch = {
          ...(op.start !== undefined ? { start: inRange(d, op.start, 'start') } : {}),
          ...(op.end !== undefined ? { end: inRange(d, op.end, 'end') } : {}),
        };
        // the marks first: a wire or a formula gives a slider with no end its own second mark
        if (Object.keys(patch).length) a.setSlider(n.id, d.name, patch);
        if (from === null) a.setSliderFormula(n.id, d.name, op.formula!);
        else a.wire(from.id, { node: n.id, param: d.name });
        return;
      }
      case 'set': {
        const n = node(op.node);
        const set = Object.entries(op.sliders ?? {}).map(([s, v]) => [s, inRange(findParam(paramDefs(n), said(n), s), v, s)] as const);
        if (op.formula !== undefined) { if (n.type !== 'code') fail(`formula is for code nodes; ${said(n)} is not one`); checkFormula(op.formula, n.vars ?? []); }
        if (op.text !== undefined) { if (n.type !== 'text') fail(`text is for text nodes; ${said(n)} is not one`); checkText(op.text, n.vars ?? []); }
        for (const [s, v] of set) a.setSlider(n.id, s, { start: v });
        if (op.formula !== undefined) a.setCodeText(n.id, op.formula);
        if (op.text !== undefined) a.setTemplate(n.id, op.text);
        return;
      }
      case 'remove': {
        const n = node(op.node);
        if (n.id === 'source' || n.id === 'out') fail(`${n.id} can't be removed`);
        a.remove(n.id);
        for (const [k, v] of Object.entries(aliases)) if (v === n.id) delete aliases[k];
        return;
      }
      case 'tidy': a.tidyUp(); return;
      case 'frame': {
        // as a person adds one, round a node selected, then fitted round them all and named
        const ids = op.around!.map((ref) => node(ref).id);
        a.select(ids[0]);
        a.addFrame();
        const id = store.get().selected!;
        if (!now().frames?.[id]) fail(`the project holds ${MAX_FRAMES} frames, the most it can`);
        a.resizeFrame(id, frameAround(now(), ids));
        if (op.name) a.renameFrame(id, op.name);
        return;
      }
      default: fail(`unknown op '${String((op as { op: unknown }).op)}'`);
    }
  }

  const undo0 = history.undo, p0 = now();
  let applied = 0, error: string | null = null;
  try {
    for (const op of ops) { step(op); applied++; }
  } catch (e) { error = e instanceof Error ? e.message : String(e); }
  // the whole call is one step back
  if (now() !== p0) Object.assign(history, { undo: [...undo0, p0].slice(-100), redo: [], key: '' });
  a.select(null);
  return { aliases, applied, error };
}

type Hub = { url: string; token: string };
const at = (hub: Hub, route: string) => `${hub.url}/${route}?token=${encodeURIComponent(hub.token)}`;
// a file the server was asked to serve, as a File named as it was
interface Wanted { file: number; name: string }
async function fetchFile(hub: Hub, w: Wanted): Promise<File> {
  const res = await fetch(at(hub, `file/${w.file}`));
  if (!res.ok) fail(`couldn't read ${w.name} from the server (${res.status})`);
  return new File([await res.blob()], w.name, { type: typeOf(w.name) });
}
async function hasSound(file: File): Promise<boolean> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try { return !!(await input.getPrimaryAudioTrack()); } catch { return false; } finally { input.dispose(); }
}
const LOAD_MS = 90_000;   // under the server's 120 s for these commands
// resolves true once ready() holds, false at the deadline
async function until(ready: () => unknown, ms: number): Promise<boolean> {
  for (const end = Date.now() + ms; !ready(); await sleep(100)) if (Date.now() > end) return false;
  return true;
}

// The video and song loaded as if dropped, each waited for by identity, so an earlier file of the same name never
// counts: a song once decoded and analysed. With a video alone whose own sound will become the song (as the app
// decides: replacesSong), that is waited for too, so its tempo is in before any is set. Returns notes for the caller.
async function loadMedia(hub: Hub, want: { video?: Wanted; song?: Wanted }): Promise<string[]> {
  const notes: string[] = [];
  const vf = want.video && await fetchFile(hub, want.video), sf = want.song && await fetchFile(hub, want.song);
  if (vf && kindOf(vf) !== 'video' && kindOf(vf) !== 'picture') fail(`${vf.name} is not a video or picture the app opens (by its extension)`);
  const v0 = store.get().mediaVersion, p = now();
  const sound = !!vf && !sf && kindOf(vf) === 'video' && actions.replacesSong('video', media.songFrom, p.media.song, vf.name, p.media.source) && await hasSound(vf);
  if (vf) {
    await Promise.race([actions.openMedia(vf, 'source'), sleep(LOAD_MS)]);
    if (media.sourceFile !== vf) fail(`${vf.name} did not load: ${store.get().message ?? 'no answer in time'}`);
  }
  if (sf) {
    await Promise.race([actions.openMedia(sf, 'song'), sleep(LOAD_MS)]);
    if (media.songFile !== sf || !media.songBuffer) fail(`${sf.name} did not load: ${store.get().message ?? 'no answer in time'}`);
  }
  if (sound && !(await until(() => media.songFile === vf && media.songBuffer, LOAD_MS))) {
    notes.push("the video's own sound is still being analysed: bpm and first beat may still change");
  }
  if ((vf || sf) && store.get().mediaVersion === v0) fail('the media did not load');
  return notes;
}

function summary() {
  const p = now();
  return {
    video: media.sourceFile?.name ?? null, song: media.songFile?.name ?? null, named: { video: p.media.source, song: p.media.song },
    duration: p.duration, bpm: p.bpm, firstBeat: p.firstBeat, songOffset: p.songOffset,
    frame: media.sourceWidth ? [media.sourceWidth, media.sourceHeight] : null, exportSize: exportSize(media.sourceWidth, media.sourceHeight),
    nodes: Object.keys(p.nodes).length, message: store.get().message,
  };
}
// the media the project names and has not loaded
function missing(): string[] {
  const { source, song } = now().media, out: string[] = [];
  if (source !== null && source !== media.sourceFile?.name) out.push(`the project names the video ${source}, which is not loaded: pass video`);
  if (song !== null && song !== media.songFile?.name) out.push(`the project names the song ${song}, which is not loaded: pass song`);
  return out;
}

async function blobBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).slice(String(r.result).indexOf(',') + 1));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

// The result at each time, drawn as the exporter draws it: its engine on a canvas of the preview's size (long side within
// 1280 x 720), the source frame decoded at each time by Mediabunny as the export decodes it, tiled four across.
async function frames({ times, width = 320, node = 'out' }: { times: number[]; width?: number; node?: string }) {
  const p = now(), tm = timing();
  const n = Object.hasOwn(p.nodes, node) ? p.nodes[node] : fail(`no node '${node}' in the project`);
  if (!isPicture(n)) fail(`${said(n)} is a number node; frames shows pictures`);
  const off = times.find((t) => !(t >= 0 && t <= p.duration));
  if (off !== undefined) fail(`${off} is outside the project: times run from 0 to ${p.duration} s`);
  const input = media.sourceFile && media.video ? new Input({ source: new BlobSource(media.sourceFile), formats: ALL_FORMATS }) : null;
  let engine: Engine | null = null, canvas: OffscreenCanvas | null = null;
  try {
    const track = input && await input.getPrimaryVideoTrack();
    if (input && !track) fail('the video has no picture track');
    const [fw, fh] = track ? [await track.getDisplayWidth(), await track.getDisplayHeight()] : [media.image?.width ?? 0, media.image?.height ?? 0];
    const first = track ? await track.getFirstTimestamp() : 0, length = track ? (await track.computeDuration()) - first : 0;
    const k = fw ? Math.min(1280 / fw, 720 / fh) : 0;
    const rw = k ? Math.max(1, Math.round(fw * k)) : 1280, rh = k ? Math.max(1, Math.round(fh * k)) : 720;
    canvas = new OffscreenCanvas(rw, rh);
    engine = new Engine(canvas);
    engine.setSize(rw, rh);
    const tw = width, th = Math.max(1, Math.round((width * rh) / rw)), cols = Math.min(times.length, 4);
    const sheet = new OffscreenCanvas(tw * cols, th * Math.ceil(times.length / cols)), g = sheet.getContext('2d')!;
    g.font = '12px ui-monospace, Menlo, monospace';
    g.textBaseline = 'top';
    const decoded = track && new CanvasSink(track, { poolSize: 1 }).canvasesAtTimestamps(times.map((t) => first + sourceTime(t, length)));
    const extra = pictureOrder(p).includes(n.id) ? [] : [n.id];
    const lines: string[] = [];
    for (let i = 0; i < times.length; i++) {
      const frame = decoded ? (await decoded.next()).value?.canvas ?? null : media.image;
      engine.renderGraph(p, times[i], tm, frame, fw, fh, extra, !decoded);
      engine.present(n.id);
      const x = (i % cols) * tw, y = Math.floor(i / cols) * th;
      g.drawImage(canvas, x, y, tw, th);
      const px = g.getImageData(x, y, tw, th).data;
      let sum = 0, white = 0;
      for (let j = 0; j < px.length; j += 4) {
        sum += px[j] + px[j + 1] + px[j + 2];
        if (px[j] >= 235 && px[j + 1] >= 235 && px[j + 2] >= 235) white++;
      }
      const count = px.length / 4, label = times[i].toFixed(2);
      lines.push(`${label} s: mean brightness ${(sum / (count * 765)).toFixed(3)}, near-white ${((100 * white) / count).toFixed(1)}%`);
      g.fillStyle = '#000'; g.fillRect(x, y, g.measureText(label).width + 6, 16);
      g.fillStyle = '#ff0'; g.fillText(label, x + 3, y + 2);
    }
    await decoded?.return(undefined);
    return { png: await blobBase64(await sheet.convertToBlob({ type: 'image/png' })), lines };
  } finally {
    // as the exporter does: a page holds few WebGL contexts, so this one goes now, not when collected
    engine?.dispose();
    canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    input?.dispose();
  }
}

// a command's answer sent as bytes (the export), with what the server needs to know of it
class Bytes {
  blob: Blob; meta: object;
  constructor(blob: Blob, meta: object) { this.blob = blob; this.meta = meta; }
}
const COMMANDS: Record<string, (args: never, hub: Hub) => unknown> = {
  guide: () => ({ words: WORDS }),
  types({ group }: { group?: string }) {
    const groups = Object.keys(GROUP) as NodeDef['group'][], g = group?.toLowerCase();
    const want = g === undefined ? null : groups.find((k) => k === g || GROUP[k].label.toLowerCase() === g)
      ?? fail(`unknown group '${group}'; groups: ${groups.map((k) => `${k} (${GROUP[k].label})`).join(', ')}`);
    const lines = ['Each line: type ("label" when it differs): hint | picture inputs | sliders as name low..high step =default | picture-only inputs'];
    for (const k of groups) {
      const types = actions.OFFER.filter((t) => REGISTRY[t].group === k);
      if ((want && k !== want) || !types.length) continue;
      lines.push('', `## ${k} (${GROUP[k].label}): ${GROUP[k].hint}`);
      for (const t of types) {
        const d = REGISTRY[t], maps = d.params.filter((x) => x.map).map((x) => x.name);
        const sliders = d.params.filter((x) => !x.map).map((x) => `${x.name} ${x.min}..${x.max} ${x.step} =${x.default}`).join(', ') || 'no sliders';
        const ins = d.family === 'number' ? 'number' : `${d.inputs} in`;
        lines.push(`${t}${d.label !== t ? ` ("${d.label}")` : ''}: ${HINT[t]} | ${ins} | ${sliders}${maps.length ? ` | maps: ${maps.join(', ')}` : ''}`
          + (t === 'code' ? ' | vars: its own named inputs' : t === 'text' ? ' | template with {formula} holes; vars: its own named inputs' : ''));
      }
    }
    return lines.join('\n');
  },
  async newProject(args: { video?: Wanted; song?: Wanted; bpm?: number; firstBeat?: number; duration?: number }, hub) {
    actions.newProject('empty');
    await sleep(0);   // newProject's follow looks for its media first
    const notes = await loadMedia(hub, args);
    if (args.duration !== undefined) actions.setDuration(args.duration);
    if (args.bpm !== undefined) actions.setBpm(args.bpm);
    if (args.firstBeat !== undefined) actions.setFirstBeat(args.firstBeat);
    actions.pause();
    return { ...summary(), notes };
  },
  build: ({ ops, aliases }: { ops: Op[]; aliases: Record<string, NodeId> }) => ({ ...runOps(actions, ops, aliases), nodes: Object.keys(now().nodes).length }),
  project: () => now(),
  async open({ text, name, video, song }: { text: string; name: string; video?: Wanted; song?: Wanted }, hub) {
    try { parseProject(text); } catch { fail(`${name} isn't a desin project`); }
    await Promise.race([actions.openProject(new File([text], name, { type: 'application/json' })), sleep(LOAD_MS)]);
    const notes = await loadMedia(hub, { video, song });
    actions.pause();
    return { ...summary(), notes: [...notes, ...missing()] };
  },
  save: () => serialise(now()),
  frames,
  async export(_: unknown, hub) {
    if (!canExport()) fail('this browser has no WebCodecs video encoder (VideoEncoder), so it cannot export');
    actions.stopLive();   // an export is the song's, never the live sound's (timing() is that while live)
    const p = now(), soundBuffer = await actions.videoSound();
    let last = 0;
    const { blob, frames: count } = await exportMp4({
      project: p, timing: timing(), sourceFile: media.sourceFile, image: media.image, songBuffer: media.songBuffer, soundBuffer,
      signal: new AbortController().signal,
      onProgress: (done, total) => {
        if (done < total && Date.now() - last < 2000) return;
        last = Date.now();
        void fetch(at(hub, 'progress'), { method: 'POST', body: JSON.stringify({ done, total }), headers: { 'content-type': 'application/json' } }).catch(() => {});
      },
    });
    return new Bytes(blob, { frames: count, duration: p.duration, song: media.songFile?.name ?? null });
  },
  status: () => ({ ...summary(), missing: missing() }),
};

// The command loop: one command at a time, until the hub refuses this page (another server, or a new token).
export async function connect(agent: string): Promise<void> {
  const dot = agent.indexOf('.'), hub: Hub = { url: `http://127.0.0.1:${Number(agent.slice(0, dot))}`, token: agent.slice(dot + 1) };
  console.info('[desin agent] polling', hub.url);
  for (;;) {
    let res: Response;
    try { res = await fetch(at(hub, 'next')); } catch { await sleep(2000); continue; }
    if (res.status === 403) return console.warn('[desin agent] the hub refused this page; open the address the server gives');
    if (res.status !== 200) { if (res.status !== 204) await sleep(1000); continue; }
    const { id, op, args } = await res.json() as { id: number; op: string; args: never };
    let body: BodyInit, headers: Record<string, string>;
    try {
      const out = await (Object.hasOwn(COMMANDS, op) ? COMMANDS[op] : fail(`unknown command '${op}'`))(args, hub);
      if (out instanceof Bytes) {
        body = out.blob;
        headers = { 'content-type': 'application/octet-stream', 'x-desin-meta': JSON.stringify(out.meta) };
      } else {
        body = JSON.stringify({ ok: true, value: out });
        headers = { 'content-type': 'application/json' };
      }
    } catch (e) {
      body = JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) });
      headers = { 'content-type': 'application/json' };
    }
    await fetch(at(hub, `result/${id}`), { method: 'POST', body, headers }).catch(() => {});
  }
}
