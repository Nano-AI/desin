# desin MCP server

Lets an AI agent (Claude Code, or any MCP client) drive desin itself: start a project with a video and a song, build
the node graph, look at frames, and export an MP4. No browser extension and no one clicking.

How it works: `server.mjs` speaks MCP (JSON-RPC 2.0, one JSON message a line on stdin and stdout; logs on stderr).
The app runs as a page of the dev server. The page has `src/dev/bridge.ts`, which `src/main.tsx` loads only in dev and
only when the address has `?agent=<port>.<token>`. The page long-polls a small HTTP hub that the server runs on
127.0.0.1, takes one named command at a time and posts the result back. When a tool needs the app and no page is
polling, the server starts your installed Chrome headless on that address with a throwaway profile. When the server
exits it closes that Chrome and deletes the profile. No tool runs code it is given: each is a named operation with
checked arguments. The hub answers only the dev server's origin and only with the token made when the server starts.
It serves only the files a tool call named. A production build has none of this.

Needs Node 20 or later, no dependencies, and the dev server running:

```sh
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

## Register it

Claude Code picks up `.mcp.json` at the repo root (it asks once to trust it):

```json
{"mcpServers":{"desin":{"command":"node","args":["tools/mcp/server.mjs"]}}}
```

Or by hand: `claude mcp add desin -- node tools/mcp/server.mjs` from the repo root. Other clients: run
`node tools/mcp/server.mjs` as a stdio server.

Environment:

- `DESIN_DEV_URL`: where the dev server is (default `http://agent.localhost:5173`). The hub accepts the origins
  `http://localhost`, `http://127.0.0.1` and `http://<name>.localhost` on that port.
- `DESIN_HEADLESS=0`: start no Chrome. The tool's error gives the address for a person to open, then they call again.

## Tools

| tool | what it does |
| --- | --- |
| `desin_guide` | A short guide: the graph, how numbers drive sliders, formulas (with the app's word list), text templates, sections, the order of work. Call it first. |
| `desin_node_types` | Every node type with its group, label, hint, picture inputs, sliders (name, low..high, step, default) and maps. Optional `group`. |
| `desin_new_project` | Starts an empty project (source into out), loads `video` and `song` (absolute paths) and waits until they are loaded and analysed. Applies `bpm`, `firstBeat` and `duration` if given. Returns duration, bpm, first beat and frame size. |
| `desin_build` | `ops`, run in order as one undo step: `add`, `wire`, `drive`, `set`, `remove`, `tidy`, `frame`. `drive` takes `from` (a node) or `formula` (the slider's own, in place of a code node and its wire). `frame` puts a named box (`name`, up to 40 characters) round the nodes in `around`, so a person reads the graph as named parts. It stops at the first bad op and says why. Aliases (`as`) last until the next new or opened project. |
| `desin_get_project` | The project JSON and the aliases. |
| `desin_open_project` | Opens a project file (`path`), optionally with `video` and `song`. |
| `desin_save_project` | Writes the project JSON to `path` (`overwrite` to replace a file). |
| `desin_frames` | 1 to 24 `times`, drawn by the app's engine from the real video frames, as one tiled PNG image with a brightness line per frame. Optional `width` (64-640, default 320), `node` and `path`. |
| `desin_export` | Exports through the app's own exporter to `path` (.mp4). Progress goes to stderr. |
| `desin_status` | Whether a page is connected; if it is, the project's media, nodes, duration and bpm. |

Paths must be absolute. A file read must exist. A file written must be in a folder that exists, and an existing file
is replaced only with `overwrite: true`. Timeouts: 30 s for most commands, 120 s for `desin_new_project`,
`desin_open_project` and `desin_frames`, and 10 minutes for an export. One command runs at a time.

## A worked example

Each step is one tool call. A kick flash on the video, a caption over it, and a switch to ASCII for bars 4 to 8:

```jsonc
// desin_new_project
{ "video": "/Users/me/clips/ride.mp4", "song": "/Users/me/clips/song.wav" }

// desin_build
{ "ops": [
  { "op": "add", "as": "kick", "type": "kick" },
  { "op": "add", "as": "glow", "type": "glow", "sliders": { "size": 30 } },
  { "op": "wire", "from": "source", "to": "glow" },
  { "op": "drive", "from": "kick", "node": "glow", "slider": "amount", "start": 0.1, "end": 0.9 },
  { "op": "add", "as": "ascii", "type": "ascii" },
  { "op": "wire", "from": "glow", "to": "ascii" },
  { "op": "add", "as": "pick", "type": "switch" },
  { "op": "wire", "from": "glow", "to": "pick", "input": 0 },
  { "op": "wire", "from": "ascii", "to": "pick", "input": 1 },
  { "op": "drive", "formula": "within(bar, 4, 8)", "node": "pick", "slider": "pick", "start": 0, "end": 1 },
  { "op": "add", "as": "words", "type": "text", "text": "BAR {floor(bar) + 1}\nKICK {k * 100}%", "vars": { "k": "kick" }, "sliders": { "size": 36 } },
  { "op": "add", "as": "over", "type": "mix", "sliders": { "mode": 1, "amount": 1 } },
  { "op": "wire", "from": "pick", "to": "over", "input": 0 },
  { "op": "wire", "from": "words", "to": "over", "input": 1 },
  { "op": "wire", "from": "over", "to": "out" },
  { "op": "tidy" },
  { "op": "frame", "name": "caption", "around": ["words", "over"] }
] }

// desin_frames: look on and off the beat, before and inside the ASCII section
{ "times": [0, 0.25, 4, 8.1, 9, 12], "width": 320 }

// desin_build: a change after looking
{ "ops": [ { "op": "set", "node": "glow", "sliders": { "threshold": 0.5 } } ] }

// desin_export
{ "path": "/Users/me/clips/ride-desin.mp4" }

// desin_save_project
{ "path": "/Users/me/clips/ride-desin.json" }
```

To run tests: `npm test` covers the server (`tools/mcp/server.test.mjs`: the protocol, argument checks, path rules,
the hub's origin and token checks and its queue, and `desin_build` against a fake page) and the page side
(`src/dev/bridge.test.ts`: the op interpreter against the app's real actions).
