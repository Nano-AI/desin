#!/usr/bin/env node
// desin's MCP server: lets an agent (Claude Code, or any MCP client) drive the desin app itself, build its node
// graph, look at frames and export a video. JSON-RPC 2.0 over stdio, one JSON message a line; stdout carries only
// those, logs go to stderr. The app is a page of the dev server (src/dev/bridge.ts) that long-polls a small HTTP hub
// here on 127.0.0.1 for one named command at a time; the server starts headless Chrome on that page when a tool needs
// it. No dependencies: Node 20 or later.
import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const log = (...a) => console.error('[desin-mcp]', ...a);
export const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
export const negotiate = (asked) => (PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0]);
// how long the page has for a command: most, those that load media or draw frames, and an export
export const TIMEOUT = { ordinary: 30_000, slow: 120_000, export: 600_000 };
export const DEV_URL = 'http://agent.localhost:5173';
const DEV_COMMAND = 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort';

// ---- arguments ----------------------------------------------------------------------------------------------------

// The part of JSON Schema the tools' schemas use; the first thing wrong, as a sentence, or null.
export function validate(s, v, at = 'arguments') {
  const kind = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;
  const a = { object: 'an object', array: 'an array', string: 'a string', boolean: 'true or false', number: 'a number', integer: 'a whole number' };
  const typed = s.type === 'integer' ? Number.isInteger(v) : s.type === 'number' ? kind === 'number' && Number.isFinite(v) : !s.type || kind === s.type;
  if (!typed) return `${at} must be ${a[s.type]}`;
  if (s.enum && !s.enum.includes(v)) return `${at} must be one of ${s.enum.join(', ')}`;
  if (kind === 'number' && (v < (s.minimum ?? -Infinity) || v > (s.maximum ?? Infinity))) {
    return `${at} must be ${s.maximum === undefined ? `at least ${s.minimum}` : s.minimum === undefined ? `at most ${s.maximum}` : `from ${s.minimum} to ${s.maximum}`}`;
  }
  if (kind === 'string' && s.pattern && !new RegExp(s.pattern).test(v)) return `${at} is not valid: ${s.description}`;
  if (kind === 'array') {
    if (v.length < (s.minItems ?? 0) || v.length > (s.maxItems ?? Infinity)) return `${at} must hold ${s.minItems ?? 0} to ${s.maxItems} items`;
    for (let i = 0; i < v.length; i++) {
      const e = s.items && validate(s.items, v[i], `${at}[${i}]`);
      if (e) return e;
    }
  }
  if (kind === 'object') {
    for (const k of s.required ?? []) if (!Object.hasOwn(v, k)) return `${at}.${k} is missing`;
    for (const [k, x] of Object.entries(v)) {
      const sub = s.properties && Object.hasOwn(s.properties, k) ? s.properties[k] : s.additionalProperties;
      if (sub === false) return `${at}.${k} is not known here (known: ${Object.keys(s.properties ?? {}).join(', ')})`;
      const e = sub && validate(sub, x, `${at}.${k}`);
      if (e) return e;
    }
  }
  return null;
}

// what each desin_build op needs and may have, besides `op`
export const OPS = {
  add: { needs: ['type'], may: ['as', 'sliders', 'text', 'formula', 'vars'] },
  wire: { needs: ['from', 'to'], may: ['input'] },
  drive: { needs: ['node', 'slider'], may: ['from', 'formula', 'start', 'end'] },   // from or formula, one of the two
  set: { needs: ['node'], may: ['sliders', 'text', 'formula'] },
  remove: { needs: ['node'], may: [] },
  tidy: { needs: [], may: [] },
  frame: { needs: ['around'], may: ['name'] },
};
// each op's fields against its kind, before anything is sent; the schema has checked their types
export function checkOps(ops) {
  ops.forEach((o, i) => {
    const { needs, may } = OPS[o.op];
    for (const k of needs) if (o[k] === undefined) throw new Error(`ops[${i}] (${o.op}) needs ${k}. Nothing was applied.`);
    for (const k of Object.keys(o)) {
      if (k !== 'op' && !needs.includes(k) && !may.includes(k)) throw new Error(`ops[${i}] (${o.op}) takes ${[...needs, ...may].join(', ') || 'nothing else'}, not ${k}. Nothing was applied.`);
    }
    if (o.op === 'drive' && (o.from === undefined) === (o.formula === undefined)) throw new Error(`ops[${i}] (drive) needs exactly one of from and formula. Nothing was applied.`);
  });
}

// ---- paths --------------------------------------------------------------------------------------------------------

// a file a tool reads: an absolute path to a file that is there
export function readable(p) {
  if (!path.isAbsolute(p)) throw new Error(`${p}: give an absolute path`);
  let st;
  try { st = fs.statSync(p); } catch { throw new Error(`${p} does not exist`); }
  if (!st.isFile()) throw new Error(`${p} is not a file`);
  return p;
}
// a file a tool writes: an absolute path with the extension asked for, in a folder that is there, and not a file that
// is there unless overwrite
export function writable(p, overwrite = false, ext = '') {
  if (!path.isAbsolute(p)) throw new Error(`${p}: give an absolute path`);
  if (ext && path.extname(p).toLowerCase() !== ext) throw new Error(`${p}: the file name must end in ${ext}`);
  if (!fs.statSync(path.dirname(p), { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${path.dirname(p)} is not a folder that exists`);
  const st = fs.statSync(p, { throwIfNoEntry: false });
  if (st?.isDirectory()) throw new Error(`${p} is a folder`);
  if (st && !overwrite) throw new Error(`${p} exists; pass overwrite: true to replace it`);
  return p;
}
// 'wx' so a file that turned up since the check is still not overwritten
const write = (p, data, overwrite) => fs.writeFileSync(p, data, { flag: overwrite ? 'w' : 'wx' });

// ---- the hub ------------------------------------------------------------------------------------------------------

// The dev server's page only: localhost, 127.0.0.1 or a name under .localhost, on the dev server's port.
export function allowedOrigin(origin, devUrl = DEV_URL) {
  if (typeof origin !== 'string') return false;
  const port = new URL(devUrl).port || '80';
  const m = /^http:\/\/(localhost|127\.0\.0\.1|[a-z0-9-]+\.localhost):(\d+)$/.exec(origin);
  return !!m && m[2] === port;
}
export function tokenOk(given, token) {
  if (typeof given !== 'string' || given.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(token));
}
async function body(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

// The page's side of the link: it asks GET /next for a command (held up to 25 s, then 204), answers with
// POST /result/<id> (JSON, or the export's bytes with their facts in x-desin-meta), reports export progress with
// POST /progress, and reads a file a tool named with GET /file/<n>. Every request must come from the dev server's
// origin and carry the token. One command at a time: call() queues them.
export function createHub({ token, devUrl = DEV_URL, hold = 25_000 }) {
  let poller = null, pending = null, lastSeen = 0, nextId = 1, queue = Promise.resolve();
  const files = [], waiters = new Set();
  const answer = (res, status, text = '', type = 'application/json') => { res.writeHead(status, text ? { 'content-type': type } : {}); res.end(text); };
  function send() {
    if (!pending || pending.sent || !poller) return;
    const res = poller;
    poller = null;
    clearTimeout(res.idle);
    pending.sent = true;
    answer(res, 200, JSON.stringify({ id: pending.id, op: pending.op, args: pending.args }));
  }

  async function handle(req, res) {
    const origin = req.headers.origin;
    if (!allowedOrigin(origin, devUrl)) return answer(res, 403);
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'origin');
    const url = new URL(req.url, 'http://hub');
    if (!tokenOk(url.searchParams.get('token'), token)) return answer(res, 403);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type, x-desin-meta', 'access-control-max-age': '600',
        ...(req.headers['access-control-request-private-network'] ? { 'access-control-allow-private-network': 'true' } : {}),
      });
      return res.end();
    }
    lastSeen = Date.now();
    const [, route, arg] = url.pathname.split('/');
    if (req.method === 'GET' && route === 'next') {
      if (poller) answer(poller, 204);   // a newer poll (a reload) takes over
      poller = res;
      res.idle = setTimeout(() => { if (poller === res) { poller = null; answer(res, 204); } }, hold);
      res.on('close', () => { clearTimeout(res.idle); if (poller === res) poller = null; });
      for (const w of waiters) w(true);
      return send();
    }
    if (req.method === 'POST' && route === 'result') {
      const data = await body(req);
      answer(res, 204);
      if (!pending || String(pending.id) !== arg) return;   // late, after its timeout
      if (!String(req.headers['content-type']).startsWith('application/json')) {
        return pending.resolve({ bytes: data, meta: JSON.parse(req.headers['x-desin-meta'] ?? '{}') });
      }
      const r = JSON.parse(data.toString('utf8'));
      return r.ok ? pending.resolve(r.value) : pending.reject(new Error(r.error));
    }
    if (req.method === 'POST' && route === 'progress') {
      const { done, total } = JSON.parse((await body(req)).toString('utf8'));
      log(`export: ${done} of ${total} frames`);
      return answer(res, 204);
    }
    if (req.method === 'GET' && route === 'file' && files[Number(arg)]) {
      const p = files[Number(arg)];
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': fs.statSync(p).size });
      return void fs.createReadStream(p).pipe(res);
    }
    answer(res, 404);
  }

  // the page's answer to one command, after those before it; rejected with the page's reason, or at the timeout
  function call(op, args = {}, ms = TIMEOUT.ordinary) {
    const run = () => new Promise((resolve, reject) => {
      const id = nextId++;
      const settle = (fn) => (v) => { clearTimeout(timer); if (pending?.id === id) pending = null; fn(v); };
      const timer = setTimeout(settle(reject), ms, new Error(`the app did not answer ${op} within ${ms / 1000} s`));
      pending = { id, op, args, sent: false, resolve: settle(resolve), reject: settle(reject) };
      send();
    });
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  }
  const server = http.createServer((req, res) => handle(req, res).catch((e) => { log('hub:', e.message); if (!res.headersSent) answer(res, 400); }));
  return {
    handle, call,
    // a path a tool call named, for the page to read; nothing else is served
    serve: (p) => files.push(p) - 1,
    connected: () => !!poller || !!pending?.sent || Date.now() - lastSeen < 5000,
    waitForPage: (ms) => (poller ? Promise.resolve(true) : new Promise((resolve) => {
      const w = (ok) => { waiters.delete(w); clearTimeout(t); resolve(ok); };
      const t = setTimeout(w, ms, false);
      waiters.add(w);
    })),
    abort: (why) => pending?.reject(new Error(why)),
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => { server.off('error', reject).on('error', (e) => log('hub:', e.message)); resolve(server.address().port); });
    }),
  };
}

// ---- the tools ----------------------------------------------------------------------------------------------------

const GUIDE = `desin makes music videos from a node graph. A project has a video (or a still picture), a song, a length in
seconds, a tempo (bpm) and a first beat (where beat 0 falls in the song). At every moment t the graph is drawn, and
whatever is wired into 'out' is what you see and what is exported.

THE GRAPH
- 'source' is the video's frame at time t (the clip loops if the project is longer). 'out' shows the picture wired
  into it. A new project is just source -> out.
- The video's own sound is the 'sound' slider on 'source' (0 silent, the default, to 1), played under the song.
- Picture nodes take 0, 1 or 2 pictures in (inputs numbered from 0) and give one picture out: effects with 1 input
  (glow, ascii, crt, blur, move, ...), makers with none (fill, gradient, shape, noise, text, ...), and two-input nodes:
  mix (input 0 under, input 1 over; mode 0 over, 1 add, 2 multiply, 3 difference; by amount) and switch (shows input
  0, or input 1 while its 'pick' slider is 0.5 or more). Pictures flow in chains: source -> effect -> effect -> out.
- Number nodes give one number at each moment: music (beat, kick, snare, hat: 1 on a hit, then fading; wobble),
  time (time, progress 0..1, beatcount, random, keys), maths (add, multiply, greater, between, ...) and code: a
  formula of your own. desin_node_types lists every type with its sliders (name, low..high, step, default).
- A frame (desin_build op 'frame', with a name and the nodes it goes round) is a named box round part of the graph,
  so a person reads a large graph as a few named parts; it changes nothing in the picture.

NUMBERS MOVE SLIDERS (desin_build op 'drive')
- A number wired into a picture node's slider moves it from 'start' (number 0) to 'end' (number 1); numbers past
  0..1 push past the marks, always kept inside the slider's range. kick into glow.amount with start 0.1, end 0.9:
  the glow flashes on every kick drum. Without start and end the slider keeps its value as start and its end is the
  slider's top (its bottom if start is already at the top).
- A picture can drive a slider too (per pixel, by brightness); picture-only inputs (maps, e.g. displace.by) take only
  a picture.
- Into a number node's own slider, or a code or text node's variable, a number goes in as it is, with no start/end.
- An unwired slider holds its start value ('set' changes it).
- A slider can hold a formula of its own instead (drive with formula in place of from): it moves the slider exactly
  as a code node with that formula wired in would, and takes no loops.

FORMULAS (a code node's formula, and the holes in a text node's template)
- Values: t (seconds), progress (0..1 through the project), length (its seconds), beat (beats since the first beat,
  with fractions: 2.5 is half way through the third beat), bar (beat / 4), bpm, kick, snare, hat (1 on a hit, fading
  over 0.25 s), pi, tau, and the node's own variables (an add op's vars).
- Arithmetic + - * / % and brackets; comparisons < > <= >= == != give 1 or 0; and, or, not; if(c, a, b); c ? a : b.
- within(x, from, to) is 1 when from <= x < to; step(edge, x) is 1 once x >= edge; clamp(x, lo, hi); mix(a, b, k);
  remap(x, a, b, c, d); smoothstep(e0, e1, x); mod(x, y); saw, tri, square(x) and pulse(x, width) repeat every 1;
  noise(x) and random(n); easeIn, easeOut, easeInOut, bounce, elastic(x) shape 0..1.
- A formula may be a small script: lines of name = value (or += -= *= /=), loops for i in 1..8 { ... }; the last
  line's value is the result.`;

const GUIDE_END = `TEXT
- A text node draws its template's lines white on black, then colours them (hue, colour) and places their top left at
  x, y (0..1 across and down); size is the line height in pixels on a 720-high frame; type (0..1) shows that share of
  the characters, so driving it from 0 to 1 types the words on.
- In the template, {formula} shows the formula's value as a whole number and {formula:2} with 2 decimals (0 to 4):
  'GEAR {min(floor(bar / 2) + 1, 5)}' or 'KICK {kick * 100:1}%'. At most 12 lines of 64 characters and 16 holes; a hole
  that does not work shows ?. Holes read the same values as formulas, and the node's vars.
- Text is on black: lay it over the picture with a mix, mode 1 (add), the picture into input 0 and the text into 1.

SECTIONS
- To switch something on for part of the song, a code node 'within(bar, 4, 8)' is 1 from bar 4 to bar 8 and 0
  elsewhere. Drive it into a switch's pick (start 0, end 1): the switch shows input 0, and input 1 during bars 4..8.
  The same works on any slider, or inside a formula: 'within(bar, 4, 8) * kick' flashes on kicks only there.

ORDER OF WORK
1. desin_new_project with the video and song (absolute paths). Read back duration, bpm and first beat.
2. desin_node_types (all, or one group) to choose nodes and slider names.
3. desin_build: add nodes with an alias each ('as'), wire pictures, drive sliders, set values. One call is one undo
   step; a bad op stops it and says which and why, keeping the ops before it.
4. desin_frames at a few times (on and off beats, in each section) and look; then set, remove or rewire and look again.
5. desin_export to an .mp4. desin_save_project keeps the graph (not the media) as JSON.`;

// the app's word list, a group a line, with each function's number of arguments
function wordList(words) {
  const groups = {};
  for (const w of words) {
    const n = w.insert.includes('(') ? (w.insert.match(/,/g)?.length ?? 0) + 1 : 0;
    (groups[w.group] ??= []).push(n ? `${w.word}(${Array(n).fill('_').join(', ')})` : w.word);
  }
  return `\nTHE APP'S WORD LIST (every name a formula may use)\n${Object.entries(groups).map(([g, ws]) => `- ${g}: ${ws.join(' ')}`).join('\n')}`;
}

const text = (s) => ({ content: [{ type: 'text', text: s }] });
const json = (v) => text(JSON.stringify(v, null, 2));
const absolute = (what) => ({ type: 'string', description: `${what}, as an absolute path` });
const ref = { type: 'string', description: "an alias from an earlier 'as', a node id such as n12, 'source' (the video) or 'out'" };
const numbers = { type: 'object', additionalProperties: { type: 'number' }, description: '{slider name: value}' };

// The tools, over `app`: { ensure() (the page is there, or throws why not), call(op, args, ms), serve(path),
// connected(), devUrl }. The aliases desin_build gives live here, so they outlast a reload of the page.
export function makeTools(app) {
  let aliases = {};
  const page = async (op, args = {}, ms = TIMEOUT.ordinary) => { await app.ensure(); return app.call(op, args, ms); };
  const resolve = (r) => (r !== undefined && Object.hasOwn(aliases, r) ? aliases[r] : r);
  const media = (p) => (p === undefined ? undefined : { file: app.serve(readable(p)), name: path.basename(p) });
  return [
    {
      name: 'desin_guide',
      description: 'Start here. Returns a short guide to desin, a music-video editor driven by a node graph: what the graph is (source, picture nodes, number nodes, out), how numbers drive sliders, the formula language of code nodes and text holes with the app\'s own word list, text templates, how to switch a section on with within(bar, a, b), and the order of work. No arguments.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      async run() {
        let words = '';
        try { words = wordList((await page('guide')).words); } catch (e) { words = `\n(The app's word list comes from the app, which is not reachable: ${e.message})`; }
        return text(`${GUIDE}${words}\n\n${GUIDE_END}`);
      },
    },
    {
      name: 'desin_node_types',
      description: 'Lists every node type desin can add, by group: its type name, on-screen label, a one-line hint, how many pictures it takes in (0, 1 or 2; number nodes give a number and take none), its sliders as name low..high step =default, and its picture-only inputs (maps). Use these type and slider names in desin_build. group (a group\'s name such as tone, music, logic, or its label such as Colour, Maths) lists one group; an unknown one lists the groups.',
      inputSchema: { type: 'object', properties: { group: { type: 'string', description: 'one group only' } }, additionalProperties: false },
      async run({ group }) { return text(await page('types', { group })); },
    },
    {
      name: 'desin_new_project',
      description: 'Starts a new, empty project in the app (the video wired straight into out) and loads media into it: video (a video or still picture) and song (an audio file), both absolute paths and both optional; whatever is not given stays as already loaded, or the app\'s demo clip and beat stand in. Waits until the files are really loaded and the song analysed, then applies the optional overrides bpm, firstBeat (seconds into the song of beat 0) and duration (the project\'s seconds; by default the video\'s). Returns the loaded names, duration, bpm and first beat (detected unless given), the source frame size and the export size. Forgets desin_build\'s aliases. Starts the app (headless Chrome) on first use, and says what to do if it cannot.',
      inputSchema: {
        type: 'object', additionalProperties: false, properties: {
          video: absolute('the video or picture'), song: absolute('the song'),
          bpm: { type: 'number', minimum: 40, maximum: 240 }, firstBeat: { type: 'number', minimum: 0, maximum: 1.5 },
          duration: { type: 'number', minimum: 0.1, maximum: 600 },
        },
      },
      async run({ video, song, bpm, firstBeat, duration }) {
        const files = { video: media(video), song: media(song) };
        await app.ensure();
        aliases = {};
        return json(await app.call('newProject', { ...files, bpm, firstBeat, duration }, TIMEOUT.slow));
      },
    },
    {
      name: 'desin_build',
      description: `Edits the graph with ops run in order, all as one undo step. Ops:
{op:'add', type, as?, sliders?, text?, formula?, vars?}: a new node of a type from desin_node_types. as names it (an alias) for later ops and calls. sliders: {name: value} start values. text: a text node's template, e.g. 'BAR {floor(bar) + 1}'. formula: a code node's formula, e.g. 'within(bar, 4, 8) * k'. vars: {name: ref}, a code or text node's own named number inputs, each wired from a number node, which its formula or template reads by that name.
{op:'wire', from, to, input?}: a picture into a picture input (input 0 unless given; mix and switch also have 1). to may be 'out'.
{op:'drive', from | formula, node, slider, start?, end?}: a number (or a picture) into a slider: on a picture node the number's 0..1 moves the slider from start to end. Also puts a picture into a picture-only input (no start or end). formula in place of from: the slider's own formula, e.g. 'within(bar, 4, 8)', which moves it as a code node with that formula wired in would (no loops); a later drive from a node replaces it.
{op:'set', node, sliders?, text?, formula?}: new start values, template or formula.
{op:'remove', node}: removes a node; one with a single picture input is bridged (its input goes on to what it fed).
{op:'tidy'}: lays the cards out for a person to read.
{op:'frame', around, name?}: a named box (name: up to 40 characters) fitted round the nodes in around (refs, one at least), so a person reads the graph as named parts, e.g. {op:'frame', name:'grade', around:['glow', 'tone']}. It changes nothing in the picture; tidy fits each frame round its nodes again.
A ref is an alias from an 'as' (in this call or an earlier one, until desin_new_project or desin_open_project), a node id such as 'n12', 'source' (the video) or 'out'. Unknown types, sliders, inputs and refs, values outside a slider's range, wires that would make a loop, and formulas that do not work are refused. On a refused op it stops, says which and why, and keeps the ops before it. Returns the aliases and the node count.`,
      inputSchema: {
        type: 'object', required: ['ops'], additionalProperties: false, properties: {
          ops: {
            type: 'array', minItems: 1, maxItems: 2000, items: {
              type: 'object', required: ['op'], additionalProperties: false, properties: {
                op: { type: 'string', enum: Object.keys(OPS) },
                as: { type: 'string', pattern: '^[A-Za-z_][\\w-]{0,39}$', description: 'an alias: up to 40 letters, digits, _ and -, starting with a letter or _' },
                type: { type: 'string' }, sliders: numbers, text: { type: 'string' }, formula: { type: 'string' },
                vars: { type: 'object', additionalProperties: ref, description: '{variable name: ref of a number node}' },
                from: ref, to: ref, input: { type: 'integer', minimum: 0, maximum: 1 }, node: ref,
                slider: { type: 'string' }, start: { type: 'number' }, end: { type: 'number' },
                name: { type: 'string', pattern: '^[\\s\\S]{0,40}$', description: "a frame's name: up to 40 characters" },
                around: { type: 'array', minItems: 1, maxItems: 500, items: ref },
              },
            },
          },
        },
      },
      async run({ ops }) {
        checkOps(ops);
        const r = await page('build', { ops, aliases });
        aliases = r.aliases;
        const facts = `nodes: ${r.nodes}\naliases: ${JSON.stringify(aliases)}`;
        if (r.error === null) return text(`Applied all ${r.applied} ops.\n${facts}`);
        const kept = r.applied ? `The ${r.applied} op${r.applied > 1 ? 's' : ''} before it ${r.applied > 1 ? 'were' : 'was'} applied and kept (one undo step).` : 'Nothing was applied.';
        return { ...text(`Stopped at ops[${r.applied}] (${ops[r.applied].op}): ${r.error}. ${kept}\n${facts}`), isError: true };
      },
    },
    {
      name: 'desin_get_project',
      description: 'Returns the whole project as JSON (each node with its type, picture inputs, sliders as {start, end, from} plus code for a slider\'s own formula, and a code node\'s code, a text node\'s text and their vars; duration, bpm, firstBeat, songOffset, the media names, and any frames as {id, name, x, y, w, h}) and the aliases desin_build has given.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      async run() { return json({ project: await page('project'), aliases }); },
    },
    {
      name: 'desin_open_project',
      description: 'Opens a desin project file (absolute path to the JSON desin_save_project or the app wrote) in place of the current project, then loads the optional video and song (absolute paths) into it, as dropping them would. Forgets desin_build\'s aliases (refer to nodes by the ids desin_get_project shows). Returns what desin_new_project returns, and which media the project names but are not loaded.',
      inputSchema: {
        type: 'object', required: ['path'], additionalProperties: false,
        properties: { path: absolute('the project file'), video: absolute('the video or picture'), song: absolute('the song') },
      },
      async run({ path: p, video, song }) {
        const file = fs.readFileSync(readable(p), 'utf8'), files = { video: media(video), song: media(song) };
        await app.ensure();
        const r = await app.call('open', { text: file, name: path.basename(p), ...files }, TIMEOUT.slow);
        aliases = {};
        return json(r);
      },
    },
    {
      name: 'desin_save_project',
      description: 'Writes the current project as JSON to path (absolute; its folder must exist; an existing file is replaced only with overwrite: true). The video and song are not inside it, only their names.',
      inputSchema: {
        type: 'object', required: ['path'], additionalProperties: false,
        properties: { path: absolute('where to write the project'), overwrite: { type: 'boolean' } },
      },
      async run({ path: p, overwrite = false }) {
        writable(p, overwrite);
        const project = await page('save');
        write(p, project, overwrite);
        return text(`wrote ${p} (${Buffer.byteLength(project)} bytes)`);
      },
    },
    {
      name: 'desin_frames',
      description: 'Shows the result at the given times as one image: each frame drawn by the app\'s own engine from the real video frame at that time, tiled four across, left to right and top to bottom, each labelled with its time; and a line per frame with its mean brightness (0..1) and its share of near-white pixels, to catch frames blown out or black. times: 1 to 24 times in seconds within the project. width: each tile\'s width in pixels (64-640, default 320). node: show that node\'s picture (a ref) instead of out. path: also save the PNG there (absolute, .png; overwrite: true to replace a file).',
      inputSchema: {
        type: 'object', required: ['times'], additionalProperties: false, properties: {
          times: { type: 'array', minItems: 1, maxItems: 24, items: { type: 'number', minimum: 0 } },
          width: { type: 'integer', minimum: 64, maximum: 640 }, node: ref,
          path: absolute('where to save the PNG'), overwrite: { type: 'boolean' },
        },
      },
      async run({ times, width = 320, node, path: p, overwrite = false }) {
        if (p !== undefined) writable(p, overwrite, '.png');
        const r = await page('frames', { times, width, node: resolve(node) }, TIMEOUT.slow);
        if (p !== undefined) write(p, Buffer.from(r.png, 'base64'), overwrite);
        return { content: [{ type: 'image', data: r.png, mimeType: 'image/png' }, { type: 'text', text: [...r.lines, ...(p ? [`saved ${p}`] : [])].join('\n') }] };
      },
    },
    {
      name: 'desin_export',
      description: 'Exports the project with the app\'s own exporter to an H.264 MP4 (with the song, where the browser can encode AAC or Opus) at the video\'s frame rate (at most 60) and size (long side at most 1920), and writes it to path (absolute, .mp4; its folder must exist; replaces a file only with overwrite: true). Can take minutes (up to 10); progress goes to the server\'s stderr. Returns the file\'s size, its duration and frame count, and the time taken.',
      inputSchema: {
        type: 'object', required: ['path'], additionalProperties: false,
        properties: { path: absolute('where to write the .mp4'), overwrite: { type: 'boolean' } },
      },
      async run({ path: p, overwrite = false }) {
        writable(p, overwrite, '.mp4');
        const t0 = Date.now();
        const { bytes, meta } = await page('export', {}, TIMEOUT.export);
        write(p, bytes, overwrite);
        const took = (Date.now() - t0) / 1000;
        return text(`wrote ${p}: ${bytes.length} bytes (${(bytes.length / 1e6).toFixed(1)} MB), ${meta.duration} s, ${meta.frames} frames, song ${meta.song ?? 'none'}, in ${took.toFixed(1)} s`);
      },
    },
    {
      name: 'desin_status',
      description: 'Says whether the app\'s page is connected (without starting it) and the dev server\'s address; when it is connected, also the media the project names and those loaded, the node count, duration, bpm and first beat.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      async run() {
        const head = { connected: app.connected(), devUrl: app.devUrl, aliases: Object.keys(aliases).length };
        if (!head.connected) return json({ ...head, note: 'The next tool that needs the app starts it.' });
        return json({ ...head, ...(await app.call('status')) });
      },
    },
  ];
}

// ---- JSON-RPC -----------------------------------------------------------------------------------------------------

// One message in, its answer out (null for a notification). A tool that fails answers isError, as MCP asks, so the
// agent reads why; an unknown tool or method is a protocol error.
export function makeHandler(tools) {
  const byName = new Map(tools.map((t) => [t.name, t]));
  return async function handle(msg) {
    if (typeof msg !== 'object' || msg === null || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
    }
    if (!Object.hasOwn(msg, 'id')) return null;   // notifications/initialized, notifications/cancelled, ...
    const { id, method, params = {} } = msg;
    const ok = (result) => ({ jsonrpc: '2.0', id, result });
    const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
    switch (method) {
      case 'initialize':
        return ok({
          protocolVersion: negotiate(params.protocolVersion), capabilities: { tools: {} }, serverInfo: { name: 'desin', version: '0.1.0' },
          instructions: 'Drives the desin music-video app. Call desin_guide first, then desin_new_project, desin_build, desin_frames, desin_export.',
        });
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case 'tools/call': {
        const tool = byName.get(params.name);
        if (!tool) return fail(-32602, `Unknown tool: ${params.name}`);
        const args = params.arguments ?? {};
        const bad = validate(tool.inputSchema, args);
        if (bad) return ok({ ...text(bad), isError: true });
        try { return ok(await tool.run(args)); } catch (e) { return ok({ ...text(e instanceof Error ? e.message : String(e)), isError: true }); }
      }
      default: return fail(-32601, `Method not found: ${method}`);
    }
  };
}

// ---- running ------------------------------------------------------------------------------------------------------

export function findChrome(env = process.env) {
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (fs.existsSync(mac)) return mac;
  for (const name of ['google-chrome', 'chromium']) {
    for (const dir of (env.PATH ?? '').split(path.delimiter)) if (dir && fs.existsSync(path.join(dir, name))) return path.join(dir, name);
  }
  return null;
}

// Any answer from the dev server. A name under .localhost is asked at 127.0.0.1, as browsers resolve it, with its
// own Host header.
function devServerUp(devUrl) {
  const u = new URL(devUrl), local = u.hostname === 'localhost' || u.hostname.endsWith('.localhost');
  return new Promise((resolve) => {
    const req = http.get({ host: local ? '127.0.0.1' : u.hostname, port: u.port || 80, path: '/', headers: { host: u.host }, timeout: 3000 }, (res) => {
      res.resume();
      resolve(res.statusCode < 500);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

async function main() {
  const env = process.env, devUrl = (env.DESIN_DEV_URL || DEV_URL).replace(/\/+$/, '');
  const token = randomBytes(16).toString('hex');
  const hub = createHub({ token, devUrl });
  // the hub listens on the first tool that needs the app, so the protocol answers even where no port can be opened
  let listening = null, chrome = null, profile = null, starting = null;
  process.on('exit', () => {
    if (chrome && chrome.exitCode === null && chrome.signalCode === null) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch { /* gone */ } }
    if (profile) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  });
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(0));

  async function start() {
    const port = await (listening ??= hub.listen().catch((e) => { listening = null; throw new Error(`The hub could not listen on 127.0.0.1: ${e.message}`); }));
    const pageUrl = new URL(`/?agent=${port}.${token}`, devUrl).href;
    if (!(await devServerUp(devUrl))) throw new Error(`The desin dev server is not answering at ${devUrl}. In ${ROOT} run: ${DEV_COMMAND}  (then call this tool again)`);
    const bin = env.DESIN_HEADLESS === '0' ? null : findChrome(env);
    if (!bin) {
      if (await hub.waitForPage(3000)) return;
      const why = env.DESIN_HEADLESS === '0' ? 'DESIN_HEADLESS=0' : 'No Chrome found (looked for Google Chrome, google-chrome, chromium)';
      throw new Error(`${why}: open this address in a browser, leave the tab open, and call the tool again: ${pageUrl}`);
    }
    if (!chrome || chrome.exitCode !== null || chrome.signalCode !== null) {
      // its own throwaway profile, kept while the server runs, so a restarted page keeps its autosave and library
      profile ??= fs.mkdtempSync(path.join(os.tmpdir(), 'desin-chrome-'));
      chrome = spawn(bin, ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--autoplay-policy=no-user-gesture-required',
        '--enable-unsafe-swiftshader', '--window-size=1280,800', pageUrl], { stdio: 'ignore', detached: true });
      chrome.on('error', (e) => log('chrome:', e.message));
      chrome.on('exit', (code, signal) => { log(`chrome exited (${code ?? signal})`); hub.abort('Chrome exited'); });
      log(`started headless Chrome on ${pageUrl}`);
    }
    if (!(await hub.waitForPage(20_000))) {
      throw new Error(`Chrome started but the page did not connect within 20 s. Check that ${pageUrl} loads in a browser (its console says '[desin agent] polling').`);
    }
  }
  const ensure = () => (hub.connected() ? Promise.resolve() : (starting ??= start().finally(() => { starting = null; })));

  const handle = makeHandler(makeTools({ ensure, call: hub.call, serve: hub.serve, connected: hub.connected, devUrl }));
  const out = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
  // the client gone (stdin closed): the requests still running finish first, so a session piped in by hand gets its answers
  let busy = 0, closed = false;
  const settle = () => { if (closed && !busy) process.exit(0); };
  const lines = readline.createInterface({ input: process.stdin });
  lines.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return out({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    busy++;
    try { const r = await handle(msg); if (r) out(r); } finally { busy--; settle(); }
  });
  lines.on('close', () => { closed = true; settle(); });
  log(`ready; dev server ${devUrl}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) main().catch((e) => { log(e.stack ?? e); process.exit(1); });
