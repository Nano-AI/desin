import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import { afterAll, expect, test } from 'vitest';
import { allowedOrigin, createHub, makeHandler, makeTools, readable, tokenOk, validate, writable } from './server.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desin-mcp-test-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const file = (name, text = 'x') => { const p = path.join(dir, name); fs.writeFileSync(p, text); return p; };

// A page that answers as the app would, recording what it was sent. build stops at a type named 'nope'.
function fakeApp(answers = {}) {
  const sent = [];
  let n = 0;
  const app = {
    devUrl: 'http://agent.localhost:5173', sent, served: [],
    ensure: async () => {}, connected: () => true,
    serve: (p) => app.served.push(p) - 1,
    async call(op, args) {
      sent.push({ op, args });
      if (answers[op]) return answers[op](args);
      if (op !== 'build') return {};
      const aliases = { ...args.aliases };
      for (let i = 0; i < args.ops.length; i++) {
        const o = args.ops[i];
        if (o.type === 'nope') return { aliases, applied: i, error: "unknown node type 'nope'", nodes: 2 + n };
        if (o.as) aliases[o.as] = `n${++n}`;
      }
      return { aliases, applied: args.ops.length, error: null, nodes: 2 + n };
    },
  };
  return app;
}
const rpc = (handle, method, params, id = 1) => handle({ jsonrpc: '2.0', id, method, params });
// one server per app, so what the tools keep (the aliases) lasts across calls
const tool = async (app, name, args) => (await rpc(app.handle ??= makeHandler(makeTools(app)), 'tools/call', { name, arguments: args })).result;

test('initialize answers the version asked for when it knows it, else its newest', async () => {
  const handle = makeHandler(makeTools(fakeApp()));
  for (const [asked, got] of [['2025-06-18', '2025-06-18'], ['2025-03-26', '2025-03-26'], ['2024-11-05', '2024-11-05'], ['1999-01-01', '2025-06-18'], [undefined, '2025-06-18']]) {
    const r = await rpc(handle, 'initialize', { protocolVersion: asked, capabilities: {}, clientInfo: { name: 't', version: '0' } });
    expect(r).toMatchObject({ jsonrpc: '2.0', id: 1, result: { protocolVersion: got, capabilities: { tools: {} }, serverInfo: { name: 'desin' } } });
  }
  expect(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
  expect(await rpc(handle, 'ping', undefined, 7)).toEqual({ jsonrpc: '2.0', id: 7, result: {} });
});

test('tools/list gives every tool with a schema and a description', async () => {
  const { result } = await rpc(makeHandler(makeTools(fakeApp())), 'tools/list', {});
  expect(result.tools.map((t) => t.name)).toEqual(['desin_guide', 'desin_node_types', 'desin_new_project', 'desin_build', 'desin_get_project',
    'desin_open_project', 'desin_save_project', 'desin_frames', 'desin_export', 'desin_status']);
  for (const t of result.tools) {
    expect(t.inputSchema.type, t.name).toBe('object');
    expect(t.description.length, t.name).toBeGreaterThan(80);
  }
});

test('unknown methods, unknown tools and malformed messages are protocol errors; a failing tool is isError', async () => {
  const handle = makeHandler(makeTools({ ...fakeApp(), ensure: async () => { throw new Error('The desin dev server is not answering'); } }));
  expect((await rpc(handle, 'resources/list', {})).error).toMatchObject({ code: -32601 });
  expect((await rpc(handle, 'tools/call', { name: 'desin_fly', arguments: {} })).error).toMatchObject({ code: -32602 });
  expect((await handle({ id: 3, method: 'ping' })).error).toMatchObject({ code: -32600 });
  expect((await handle([])).error).toMatchObject({ code: -32600 });
  const r = (await rpc(handle, 'tools/call', { name: 'desin_node_types', arguments: {} })).result;
  expect(r).toEqual({ content: [{ type: 'text', text: 'The desin dev server is not answering' }], isError: true });
  // the guide still answers, without the app's word list
  const guide = (await rpc(handle, 'tools/call', { name: 'desin_guide', arguments: {} })).result;
  expect(guide.isError).toBeUndefined();
  expect(guide.content[0].text).toContain('within(x, from, to) is 1 when from <= x < to');
  expect(guide.content[0].text).toContain("(The app's word list comes from the app, which is not reachable: The desin dev server is not answering)");
});

test('every tool checks its arguments before the app is asked', async () => {
  const there = file('clip.mp4');
  const cases = [
    ['desin_guide', { x: 1 }, 'arguments.x is not known here'],
    ['desin_node_types', { group: 3 }, 'arguments.group must be a string'],
    ['desin_new_project', { bpm: 300 }, 'arguments.bpm must be from 40 to 240'],
    ['desin_new_project', { video: 'clip.mp4' }, 'clip.mp4: give an absolute path'],
    ['desin_new_project', { song: path.join(dir, 'gone.wav') }, 'gone.wav does not exist'],
    ['desin_new_project', { video: dir }, 'is not a file'],
    ['desin_build', {}, 'arguments.ops is missing'],
    ['desin_build', { ops: [] }, 'arguments.ops must hold 1 to 2000 items'],
    ['desin_build', { ops: [{ op: 'fly' }] }, 'arguments.ops[0].op must be one of add, wire, drive, set, remove, tidy, frame'],
    ['desin_build', { ops: [{ op: 'frame', name: 'grade' }] }, 'ops[0] (frame) needs around. Nothing was applied.'],
    ['desin_build', { ops: [{ op: 'frame', around: [] }] }, 'arguments.ops[0].around must hold 1 to 500 items'],
    ['desin_build', { ops: [{ op: 'frame', around: ['a'], name: 'x'.repeat(41) }] }, 'arguments.ops[0].name is not valid'],
    ['desin_build', { ops: [{ op: 'frame', around: ['a'], node: 'a' }] }, 'ops[0] (frame) takes around, name, not node'],
    ['desin_build', { ops: [{ op: 'tidy' }, { op: 'wire', from: 'a' }] }, 'ops[1] (wire) needs to. Nothing was applied.'],
    ['desin_build', { ops: [{ op: 'tidy', node: 'a' }] }, 'ops[0] (tidy) takes nothing else, not node'],
    ['desin_build', { ops: [{ op: 'drive', node: 'g', slider: 'amount' }] }, 'ops[0] (drive) needs exactly one of from and formula. Nothing was applied.'],
    ['desin_build', { ops: [{ op: 'drive', from: 'k', formula: 'kick', node: 'g', slider: 'amount' }] }, 'ops[0] (drive) needs exactly one of from and formula.'],
    ['desin_build', { ops: [{ op: 'drive', formula: 3, node: 'g', slider: 'amount' }] }, 'arguments.ops[0].formula must be a string'],
    ['desin_build', { ops: [{ op: 'add', type: 'glow', as: '9lives' }] }, 'arguments.ops[0].as is not valid'],
    ['desin_build', { ops: [{ op: 'add', type: 'glow', sliders: { amount: 'high' } }] }, 'arguments.ops[0].sliders.amount must be a number'],
    ['desin_build', { ops: [{ op: 'wire', from: 'a', to: 'b', input: 2 }] }, 'arguments.ops[0].input must be from 0 to 1'],
    ['desin_get_project', { all: true }, 'arguments.all is not known here'],
    ['desin_open_project', {}, 'arguments.path is missing'],
    ['desin_open_project', { path: path.join(dir, 'none.json') }, 'none.json does not exist'],
    ['desin_save_project', { path: path.join(dir, 'no', 'p.json') }, 'is not a folder that exists'],
    ['desin_save_project', { path: there }, 'exists; pass overwrite: true'],
    ['desin_frames', { times: [] }, 'arguments.times must hold 1 to 24 items'],
    ['desin_frames', { times: [-1] }, 'arguments.times[0] must be at least 0'],
    ['desin_frames', { times: [1], width: 1000 }, 'arguments.width must be from 64 to 640'],
    ['desin_frames', { times: [1], path: path.join(dir, 'f.jpg') }, 'the file name must end in .png'],
    ['desin_export', { path: 'out.mp4' }, 'out.mp4: give an absolute path'],
    ['desin_export', { path: path.join(dir, 'out.mov') }, 'the file name must end in .mp4'],
    ['desin_export', { path: there }, 'exists; pass overwrite: true'],
    ['desin_status', { verbose: true }, 'arguments.verbose is not known here'],
  ];
  for (const [name, args, says] of cases) {
    const app = fakeApp(), r = await tool(app, name, args);
    expect(r.isError, `${name} ${JSON.stringify(args)}`).toBe(true);
    expect(r.content[0].text).toContain(says);
    expect(app.sent, name).toEqual([]);
  }
});

test('path rules: absolute, there to read, a folder there to write in, no overwrite unless asked', () => {
  const p = file('a.json');
  expect(readable(p)).toBe(p);
  expect(() => readable('a.json')).toThrow('give an absolute path');
  expect(() => readable(path.join(dir, 'b.json'))).toThrow('does not exist');
  expect(() => readable(dir)).toThrow('is not a file');
  expect(writable(path.join(dir, 'new.mp4'), false, '.mp4')).toBe(path.join(dir, 'new.mp4'));
  expect(writable(path.join(dir, 'NEW.MP4'), false, '.mp4')).toBe(path.join(dir, 'NEW.MP4'));
  expect(() => writable(p)).toThrow('exists; pass overwrite: true');
  expect(writable(p, true)).toBe(p);
  expect(() => writable(dir, true)).toThrow('is a folder');
  expect(() => writable(path.join(dir, 'x', 'y.json'))).toThrow('is not a folder that exists');
  expect(() => writable(path.join(p, 'y.json'))).toThrow('is not a folder that exists');   // a file, not a folder
  expect(() => writable('rel/y.json')).toThrow('give an absolute path');
});

test('the hub takes only the dev server\'s origins, on its port, and only the token', () => {
  for (const o of ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://agent.localhost:5173', 'http://check.localhost:5173']) expect(allowedOrigin(o), o).toBe(true);
  for (const o of [undefined, 'null', 'https://localhost:5173', 'http://localhost:5174', 'http://evil.com:5173', 'http://localhost:5173.evil.com',
    'http://a.b.localhost:5173', 'http://localhost', 'http://localhost:5173/']) expect(allowedOrigin(o), String(o)).toBe(false);
  expect(allowedOrigin('http://localhost:4000', 'http://agent.localhost:4000')).toBe(true);
  expect(allowedOrigin('http://localhost:5173', 'http://agent.localhost:4000')).toBe(false);
  const token = 'a'.repeat(32);
  expect(tokenOk(token, token)).toBe(true);
  expect(tokenOk('b'.repeat(32), token)).toBe(false);
  expect(tokenOk('a', token)).toBe(false);
  expect(tokenOk(null, token)).toBe(false);
});

test('the schema check reads what the tools use', () => {
  const s = { type: 'object', required: ['a'], additionalProperties: false, properties: { a: { type: 'integer', minimum: 1 }, b: { type: 'array', items: { type: 'string' }, maxItems: 1 } } };
  expect(validate(s, { a: 1, b: ['x'] })).toBeNull();
  expect(validate(s, { a: 1.5 })).toBe('arguments.a must be a whole number');
  expect(validate(s, { a: 0 })).toBe('arguments.a must be at least 1');
  expect(validate(s, { a: 1, b: [2] })).toBe('arguments.b[0] must be a string');
  expect(validate(s, { a: 1, b: ['x', 'y'] })).toBe('arguments.b must hold 0 to 1 items');
  expect(validate(s, null)).toBe('arguments must be an object');
  expect(validate({ type: 'number' }, NaN, 'x')).toBe('x must be a number');
});

// a request to the hub as the page makes it, and what came back
const ORIGIN = 'http://agent.localhost:5173', TOKEN = 'f'.repeat(32);
async function ask(hub, method, route, { origin = ORIGIN, token = TOKEN, body, headers = {} } = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)]);
  Object.assign(req, { method, url: `/${route}?token=${token}`, headers: { ...(origin ? { origin } : {}), ...headers } });
  const chunks = [];
  const res = new Writable({ write(c, _, done) { chunks.push(Buffer.from(c)); done(); } });
  Object.assign(res, {
    status: 0, head: {}, setHeader(k, v) { res.head[k] = v; },
    writeHead(status, h = {}) { res.status = status; Object.assign(res.head, h); res.headersSent = true; return res; },
  });
  const finished = new Promise((r) => res.on('finish', r));
  await hub.handle(req, res);
  return { res, finished: finished.then(() => ({ status: res.status, head: res.head, text: Buffer.concat(chunks).toString() })) };
}

test('the hub: CORS for the page only, a command handed to the poll, its answer back to the caller', async () => {
  const hub = createHub({ token: TOKEN, hold: 50 });
  expect((await (await ask(hub, 'GET', 'next', { origin: 'http://evil.com:5173' })).finished)).toMatchObject({ status: 403, head: {} });
  expect((await (await ask(hub, 'GET', 'next', { token: 'nope' })).finished).status).toBe(403);
  const pre = await (await ask(hub, 'OPTIONS', 'result/1', { headers: { 'access-control-request-private-network': 'true' } })).finished;
  expect(pre).toMatchObject({ status: 204, head: { 'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': 'content-type, x-desin-meta', 'access-control-allow-private-network': 'true' } });
  // nothing to do: the poll is held, then let go empty
  expect((await (await ask(hub, 'GET', 'next')).finished).status).toBe(204);

  const answer = hub.call('build', { ops: [] });
  const poll = await (await ask(hub, 'GET', 'next')).finished;
  expect(poll.status).toBe(200);
  expect(poll.head['access-control-allow-origin']).toBe(ORIGIN);
  const cmd = JSON.parse(poll.text);
  expect(cmd).toMatchObject({ op: 'build', args: { ops: [] } });
  await ask(hub, 'POST', `result/${cmd.id}`, { body: JSON.stringify({ ok: true, value: { applied: 0 } }), headers: { 'content-type': 'application/json' } });
  expect(await answer).toEqual({ applied: 0 });

  // a poll waiting first gets the next command; the page's refusal is the caller's error
  const held = await ask(hub, 'GET', 'next');
  const refused = hub.call('frames', { times: [99] });
  const second = JSON.parse((await held.finished).text);
  await ask(hub, 'POST', `result/${second.id}`, { body: JSON.stringify({ ok: false, error: '99 is outside the project' }), headers: { 'content-type': 'application/json' } });
  await expect(refused).rejects.toThrow('99 is outside the project');

  // bytes come back with their facts
  const exported = hub.call('export');
  const third = JSON.parse((await (await ask(hub, 'GET', 'next')).finished).text);
  await ask(hub, 'POST', `result/${third.id}`, { body: 'MP4', headers: { 'content-type': 'application/octet-stream', 'x-desin-meta': '{"frames":3}' } });
  const got = await exported;
  expect([got.bytes.toString(), got.meta]).toEqual(['MP4', { frames: 3 }]);

  // only files a tool named are served
  const n = hub.serve(file('song.wav', 'RIFF'));
  expect((await (await ask(hub, 'GET', `file/${n}`)).finished)).toMatchObject({ status: 200, text: 'RIFF' });
  expect((await (await ask(hub, 'GET', `file/${n + 1}`)).finished).status).toBe(404);
});

test('a command the page never answers times out, and the next one still runs', async () => {
  const hub = createHub({ token: TOKEN, hold: 50 });
  await expect(hub.call('status', {}, 30)).rejects.toThrow('the app did not answer status within 0.03 s');
  const next = hub.call('status', {}, 1000);
  const cmd = JSON.parse((await (await ask(hub, 'GET', 'next')).finished).text);
  expect(cmd.op).toBe('status');
  await ask(hub, 'POST', `result/${cmd.id}`, { body: '{"ok":true,"value":1}', headers: { 'content-type': 'application/json' } });
  expect(await next).toBe(1);
});

test('desin_build sends the aliases kept from earlier calls and reports where it stopped', async () => {
  const app = fakeApp(), run = (name, args) => tool(app, name, args);
  const first = await run('desin_build', { ops: [{ op: 'add', as: 'k', type: 'kick' }, { op: 'add', as: 'g', type: 'glow' }] });
  expect(first.isError).toBeUndefined();
  expect(first.content[0].text).toBe('Applied all 2 ops.\nnodes: 4\naliases: {"k":"n1","g":"n2"}');
  const second = await run('desin_build', { ops: [{ op: 'add', as: 'c', type: 'crt' }, { op: 'add', type: 'nope' }, { op: 'tidy' }] });
  expect(app.sent[1].args.aliases).toEqual({ k: 'n1', g: 'n2' });
  expect(second.isError).toBe(true);
  expect(second.content[0].text).toBe("Stopped at ops[1] (add): unknown node type 'nope'. The 1 op before it was applied and kept (one undo step).\n"
    + 'nodes: 5\naliases: {"k":"n1","g":"n2","c":"n3"}');
  // a ref to an alias is resolved for frames; a new project forgets them
  await run('desin_frames', { times: [0], node: 'g' });
  expect(app.sent[2].args.node).toBe('n2');
  await run('desin_new_project', {});
  await run('desin_build', { ops: [{ op: 'tidy' }] });
  expect(app.sent.at(-1).args.aliases).toEqual({});
});

test('desin_frames returns an image block and saves it; desin_export writes the bytes; new_project serves the files named', async () => {
  const png = Buffer.from('PNG').toString('base64');
  const app = fakeApp({
    frames: () => ({ png, lines: ['0.00 s: mean brightness 0.420, near-white 1.0%'] }),
    export: () => ({ bytes: Buffer.from('MP4'), meta: { frames: 30, duration: 1, song: 'song.wav' } }),
  });
  const shot = path.join(dir, 'shot.png');
  const frames = await tool(app, 'desin_frames', { times: [0], path: shot });
  expect(frames.content).toEqual([{ type: 'image', data: png, mimeType: 'image/png' }, { type: 'text', text: `0.00 s: mean brightness 0.420, near-white 1.0%\nsaved ${shot}` }]);
  expect(fs.readFileSync(shot, 'utf8')).toBe('PNG');
  expect(app.sent[0].args).toEqual({ times: [0], width: 320, node: undefined });
  const out = path.join(dir, 'cut.mp4');
  expect((await tool(app, 'desin_export', { path: out })).content[0].text).toMatch(/^wrote .*cut\.mp4: 3 bytes .* 1 s, 30 frames, song song\.wav/);
  expect(fs.readFileSync(out, 'utf8')).toBe('MP4');
  const video = file('clip.mov');
  await tool(app, 'desin_new_project', { video, bpm: 128 });
  expect(app.served).toEqual([video]);
  expect(app.sent.at(-1)).toEqual({ op: 'newProject', args: { video: { file: 0, name: 'clip.mov' }, song: undefined, bpm: 128, firstBeat: undefined, duration: undefined } });
});

test('the guide lists the app\'s own word list, with each function\'s arguments', async () => {
  const { WORDS } = await import('../../src/model/expr.ts');
  const guide = (await tool(fakeApp({ guide: () => ({ words: WORDS }) }), 'desin_guide', {})).content[0].text;
  expect(guide).toContain('- music: beat bar bpm kick snare hat');
  expect(guide).toContain('within(_, _, _)');
  expect(guide).toContain('pulse(_, _)');
  expect(guide.indexOf('THE APP\'S WORD LIST')).toBeLessThan(guide.indexOf('TEXT\n'));
});

test('drive takes a formula in place of from, and the guide says so', async () => {
  const app = fakeApp();
  const op = { op: 'drive', formula: 'within(bar, 4, 8)', node: 'pick', slider: 'pick', start: 0, end: 1 };
  expect((await tool(app, 'desin_build', { ops: [op] })).isError).toBeUndefined();
  expect(app.sent[0].args.ops).toEqual([op]);
  const guide = (await tool(fakeApp(), 'desin_guide', {})).content[0].text;
  expect(guide).toContain("drive with formula in place of from");
});

test('frame puts a named box round nodes, and the guide says so', async () => {
  const app = fakeApp();
  const op = { op: 'frame', name: 'grade', around: ['a', 'n12'] };
  expect((await tool(app, 'desin_build', { ops: [op, { op: 'frame', around: ['source'] }] })).isError).toBeUndefined();
  expect(app.sent[0].args.ops[0]).toEqual(op);
  const guide = (await tool(fakeApp(), 'desin_guide', {})).content[0].text;
  expect(guide).toContain("A frame (desin_build op 'frame'");
});
