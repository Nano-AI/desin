# desin: a learnable editor (Revision 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make desin's editor teach itself: a demo project on first open, labelled buttons, Blueprint-style nodes on a snapping grid, an add menu that fans out and says what things do, a code node with named variables, pins and loops, and a desktop app that keeps projects on disk.

**Architecture:** Unchanged. The project is plain data edited by pure functions in `src/model`; a frame is a pure function of `(project, t, timing, frame)`; behaviour lives in `src/ui/actions.ts` and is tested in plain node; components are thin. This plan changes the interface layer, adds variables and a script grammar to the code node, and adds a Tauri shell that swaps file handling.

**Tech Stack:** TypeScript, Vite 8, React 19, three.js, Mediabunny, `@xyflow/react` 13, Radix (select, tooltip, context-menu), Vitest. New in Task 7 only: Tauri 2 (`@tauri-apps/cli`, `@tauri-apps/api`, `@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-fs`; MIT or Apache-2.0).

**Spec:** `docs/superpowers/specs/2026-11-30-desin-design.md`, Revision 4 (and Revisions 2 and 3, which it builds on). Read Revision 4 before any task.

## Global Constraints

- Licence MIT. Dependencies may be MIT, BSD, ISC, Apache-2.0, or MPL-2.0 used unmodified. No GPL, AGPL or LGPL. Tasks 1 to 6 add no dependency: use the platform (`<dialog>`, CSS transitions, `@starting-style`) and what is installed.
- No server. `npm run build` produces a static site that works from any path (`base: './'`).
- The picture is a pure function of time. The formula parser stays a security boundary: a hand-written tokenizer and parser, names resolved only through Set and Map tables or through the node's own validated variable names, never `eval` or `new Function`, `MAX_CODE` 2000, and every loop bounded.
- Project files of version 2 that open today still open, and look and render the same.
- Interface tokens, as CSS custom properties on `:root` in `src/ui/app.css`, used everywhere in place of literal colours:
  `--bg: #000; --surface: #131316; --raised: #1c1c20; --line: #2c2c31; --text: #fff; --text-2: #a1a1a8; --number: #ff3ea5; --picture: #fff;`
  group colours `--g-look: #b28cff; --g-tone: #ffb340; --g-warp: #4cc9f0; --g-blend: #58d68d; --g-make: #ff6b6b; --g-music: #ff3ea5; --g-time: #5b8cff; --g-logic: #ffe14d;`
  `--r-card: 10px; --r-control: 8px; --r-field: 4px; --ease: cubic-bezier(.22, 1, .36, 1);`
  Floating layers (toolbars over the canvas, the menu hub, dialogs): `background: rgb(19 19 22 / .72); backdrop-filter: blur(20px) saturate(160%); border: 1px solid var(--line);` and the only shadow in the app, `0 8px 24px rgb(0 0 0 / .5)`.
- Font stack unchanged: `ui-rounded, "SF Pro Rounded", system-ui, sans-serif`. Sizes: 13 px controls and labels, 12 px secondary, 15 px panel titles, 11 px menu tile labels.
- Words: every button shows its word beside its icon, in sentence case. Icon-only, with `aria-label` and a tooltip: undo, redo, remove, play/pause, the beat nudges, fit. Node names stay lowercase (they are the words a formula uses). On-screen strings in this plan are copied exactly.
- Motion: only `transform` and `opacity` move; nothing longer than 350 ms; curve `var(--ease)`; no overshoot; a thing leaves along the path it arrived by; input is never blocked while something moves. Under `prefers-reduced-motion: reduce` movement becomes a 120 ms opacity change. Under `prefers-reduced-transparency: reduce` floating layers are solid `var(--surface)`. Under `prefers-contrast: more` `--line` is `#8a8a8a`.
- Every control is reachable and usable by keyboard with a visible focus ring (`2px solid #fff`, offset 2 px). Pressed buttons give feedback on pointer-down (`:active { transform: scale(.97) }`).
- Implementers do not commit and do not push. The controller commits after each task.

## Review Focus

1. An autosave or project file from before this plan, with a code node whose formula uses `a` to `d` (some wired, some set by slider): it opens with the same values, the same wires and the same output.
2. The demo files cannot be fetched (offline, or the site was copied without `demo/`): one message, the editor stays usable, nothing throws.
3. A hostile project file: variable names such as `__proto__`, `constructor`, a function's name, duplicates, nine or more; a script with nested loops over huge ranges. It is refused or bounded, and no frame runs more than the loop budget.
4. Renaming a variable to a name that is taken, reserved or empty: refused with a message; the variable, its wire and its value are untouched.
5. The add menu interrupted mid-motion (opened then closed at once, a group switched while tiles are moving, an item picked while it is still arriving), opened in a corner of a small canvas, and under reduced motion: every tile ends where it belongs or is gone, and input is never blocked.

---

### Task 1: A demo clip, a starter project, and templates

**Files:**
- Create: `src/model/templates.ts`, `src/model/templates.test.ts`, `public/demo/CREDITS.md`
- Already added by the controller, do not change: `public/demo/desin-demo-rose.mp4` (1280x720, 12.2 s, no sound), `public/demo/desin-demo-beat.wav` (128 bpm, 15 s)
- Modify: `src/ui/actions.ts`, `src/ui/actions.test.ts`, `src/main.tsx`, `src/ui/App.tsx`

**Interfaces:**
- Produces, in `src/model/templates.ts`:
  `export interface Template { id: string; name: string; hint: string; build(): Project }`
  `export const TEMPLATES: Template[]` in this order, with these exact names and hints:
  | id | name | hint | graph |
  |---|---|---|---|
  | `empty` | Empty | Just your video. | `createProject()` |
  | `terminal` | Terminal | Text characters that glitch on the kick. | video → ascii → glitch → out; kick wired into glitch `amount`, marks 0.05 and 0.8 |
  | `tape` | Old tape | Worn VHS with colour that splits on the kick. | video → vhs (amount 0.6) → rgbsplit → out; kick into rgbsplit `amount`, marks 0.05 and 0.5 |
  | `print` | Print | Newspaper dots that breathe with the beat. | video → halftone (colour 1) → out; wobble into halftone `size`, marks 6 and 18 |
  | `neon` | Neon | Glowing outlines that change colour. | video → edge → glow → colour → out; beat into glow `amount`, marks 0.3 and 1; progress into colour `hue`, marks 0 and 360 |
  | `kaleido` | Kaleidoscope | A mirrored pattern that slowly turns. | video → mirror (segments 6) → move (zoom 1, tile 1) → out; progress into move `turn`, marks 0 and 360 |
  Each `build()` uses the model's own functions (`addNode`, `connectPicture`, `connectParam`, `setParam`) and ends with `tidy`. A template never names media (`media: { source: null, song: null }`).
- Produces, in `src/ui/actions.ts`:
  `export const DEMO = { source: 'desin-demo-rose.mp4', song: 'desin-demo-beat.wav' }`
  `export const DEMO_CREDIT = 'Demo clip: rose time-lapse by Alex Tr, CC BY 3.0'` and `export const DEMO_CREDIT_URL = 'https://commons.wikimedia.org/wiki/File:Time-lapse_of_opening_red_rose_isolated_on_black_background.Blooming_red_roses_flower_buds.webm'`
  `export function demoWanted(named: Project['media'], loaded: { source: boolean; song: boolean }): { source: boolean; song: boolean }`: pure. `source` is true when no source is loaded and the project names none or names `DEMO.source`; `song` likewise for `DEMO.song`, and never when the project names some other song.
  `export async function loadDemo(want: { source: boolean; song: boolean }): Promise<void>`: fetches `${import.meta.env.BASE_URL}demo/<name>`, wraps each in a `File` with that name, and calls `loadSource` then `loadSong` (in that order, awaiting the first). On any failure: `say("Couldn't load the demo clip")`, and nothing else changes.
  `export function newProject(template = 'empty'): void`: as today (undoable, keeps loaded media, time 0), but the new graph is that template's `build()`; an unknown id is `empty`. When no source is loaded it then calls `loadDemo(demoWanted(...))`.
  `export async function start(saved: string | null): Promise<void>`: with no autosave, sets the project to the `terminal` template (history empty) and loads the demo; with one, `restore(saved)` then `loadDemo(demoWanted(...))`, so a project that used the demo gets it back without being asked.
- Consumes: `restore`, `loadSource`, `loadSong`, `commit`, `forget` as they are.

**Requirements:**
- `src/main.tsx` calls `start(localStorage value)` in place of `restore`.
- The result's empty prompt keeps `drop a video` (or `drop <name> again`) and gains a second button under it, `Use the demo clip`, which calls `loadDemo` for whatever `demoWanted` says, with `source: true`.
- `public/demo/CREDITS.md` credits the clip (title "Time-lapse of opening red rose isolated on black background", author Alex Tr, CC BY 3.0, the URL above, changes: scaled to 720p, re-encoded as H.264, sound removed) and says the beat was generated for this project and is under the project's MIT licence.
- Loading the demo is not an edit: it does not add an undo step beyond what `loadSource` and `loadSong` already do.

**Tests** (`templates.test.ts`, `actions.test.ts`):
- every template: `parseProject(serialise(t.build()))` deep-equals `t.build()`; ids are unique; `out` has a picture wired; no two cards overlap (use `cardHeight` and the card width from `layout.ts`).
- `terminal`: the glitch node's `amount` is `{ start: 0.05, end: 0.8, from: <the kick node> }`.
- `demoWanted`: nothing named and nothing loaded → both true; names `DEMO.source` and `beat.mp3`, nothing loaded → `{ source: true, song: false }`; names `my.mp4` → source false; source loaded → source false.
- `newProject('tape')` replaces the graph with the tape template's and one `undo()` brings the old graph back; `newProject('nope')` gives the empty graph.

**Browser check (controller):** clear storage, load: the rose shows as green text, play makes it glitch on the kick; reload keeps it without a prompt.

---

### Task 2: Words, tokens and the shell

**Files:**
- Create: `src/ui/words.ts`, `src/ui/StartDialog.tsx`
- Modify: `src/ui/app.css`, `src/ui/App.tsx`, `src/ui/Canvas.tsx` (tools bar and hint line only), `src/ui/Knobs.tsx`, `src/ui/icons.tsx`, `src/ui/store.ts`, `src/ui/actions.ts` (+ test), `index.html` if needed

**Interfaces:**
- Produces `src/ui/words.ts`:
  `export const GROUP: Record<NodeDef['group'], { label: string; hint: string; icon: IconName }>`:
  look → `Style`, "Change how the picture is drawn."; tone → `Colour`, "Change colours and light."; warp → `Bend`, "Move, mirror and bend the picture."; blend → `Combine`, "Put two pictures together."; make → `Create`, "Make a picture from nothing."; music → `Music`, "Numbers that follow the song."; time → `Time`, "Numbers that change as the clip plays."; logic → `Maths`, "Combine and compare numbers."
  `export const HINT: Record<NodeType, string>`:
  source "Your video or picture." · out "What gets exported. Wire the last node here." · ascii "Turns the picture into text characters." · crt "An old TV screen: scanlines and glow." · pixelate "Big square pixels." · halftone "Newspaper print dots." · dither "A few flat tones in a dot pattern, like an old game." · vhs "Worn video tape: tracking lines, colour bleed, grain." · glitch "Digital tearing and colour breaks." · colour "Shifts the hue, the strength and the number of colours." · palette "Recolours the picture with another picture's colours." · glow "Bright parts shine and spill light." · rgbsplit "Pulls the red, green and blue apart." · edge "Keeps only the outlines, like neon." · blur "Softens the picture." · mirror "Mirrors the picture into a kaleidoscope." · move "Zooms, turns, slides and tiles the picture." · wave "Bends the picture in rolling waves." · displace "Pushes pixels around using another picture." · mix "Blends two pictures together." · switch "Shows one picture or the other." · fill "A plain colour." · gradient "A fade between two tones or colours." · shape "A circle, a polygon or a ring." · noise "Moving clouds of random texture." · beat "Jumps to 1 on every beat, then fades." · kick "Jumps on every kick drum in the song." · snare "Jumps on every snare hit." · hat "Jumps on every hi-hat." · wobble "Swings smoothly up and down with the beat." · time "Seconds since the start." · progress "Goes from 0 at the start to 1 at the end." · beatcount "Counts the beats: 0, 1, 2, 3." · random "A new random number every few beats." · keys "A curve you draw over the clip." · add "Adds two numbers." · multiply "Multiplies two numbers." · invert "Flips a number: 1 becomes 0, 0 becomes 1." · greater "1 when a is bigger than b, otherwise 0." · pick "Chooses a or b." · every "1 on every nth beat." · between "1 between two times, otherwise 0." · code "Your own maths, with variables and loops."
  `export const DEFAULT_HINT = 'Right-click the canvas to add a node. Drag from a dot to connect. Click a node to change it.'`
- Produces in `store.ts`: `hint: string | null` in `AppState` (initially null); in `actions.ts`: `export function hint(text: string | null): void` (sets it; no undo, no autosave).
- Produces icons in `icons.tsx` (24-unit line icons like the rest): `style`, `drop`, `bend`, `combine`, `shapes`, `maths`, `fit`, `film` (group icons: look `style`, tone `drop`, warp `bend`, blend `combine`, make `shapes`, music `song`, time `clock`, logic `maths`).
- Consumes Task 1: `TEMPLATES`, `newProject(template)`, `DEMO_CREDIT`, `DEMO_CREDIT_URL`.

**Requirements:**
- `app.css`: the tokens from Global Constraints on `:root`; every literal colour in the file replaced by a token; controls get `border-radius: var(--r-control)`, fields `var(--r-field)`; the three media queries; `:active` press feedback.
- Top bar, left to right: `New`, `Open`, `Save` (icon and word each); the message; `Add song`, `Snapshot`, and `Export` as the one filled button (white on black text). Under 900 px wide the words hide and the buttons keep their `aria-label` and tooltip. While exporting, the progress bar and `Cancel` stand where `Export` was, as today.
- `New` opens `StartDialog`: a native `<dialog>` opened with `showModal()`, titled `Start from`, a grid of the six templates as buttons (name, then hint in `--text-2`), a `Cancel` button, and under them the credit line as a link (`DEMO_CREDIT` to `DEMO_CREDIT_URL`, opening in a new tab with `rel="noreferrer"`). Picking a template calls `newProject(id)` and closes. Escape and a click on the backdrop close it without changes. Focus returns to `New`.
- Canvas tools (bottom left) become a floating layer: `Add` and `Tidy up` with icon and word; undo, redo and `fit` (fits the graph in view) icon-only with tooltips.
- A hint line, bottom centre of the canvas, 12 px in `--text-2`, one line, `aria-live="off"`: shows `store.hint ?? DEFAULT_HINT`. This task sets hints for the top bar and tools buttons on hover and focus (a button's hint is a sentence: New "Start a new project from a template.", Open "Open a saved project file.", Save "Save this project as a file.", Add song "Choose the music the visuals follow.", Snapshot "Save the current frame as a picture.", Export "Make the finished video file.", Add "Add a node. You can also right-click the canvas.", Tidy up "Line the nodes up neatly.") and clears them on leave and blur. Task 3 adds cards and pins.
- The panel: with a node selected, its name as the title and `HINT[type]` under it in `--text-2`. With nothing selected, the title `Nothing selected` and three lines: "Click a node to change its settings." "Drag from a dot on one node to a dot on another to connect them." "Right-click the canvas, or press Add, to add a node."
- Space toggles play and pause when focus is on the page body, the canvas or the timeline, and not in a field, a button, the panel or an open menu or dialog.
- Nothing in this task changes the cards or the add menu's layout beyond the token replacement.

**Tests** (plain node):
- `HINT` has an entry for every key of `REGISTRY`, each ending in a full stop and at most 60 characters; `GROUP` has every group in `REGISTRY`; every `GROUP[..].icon` is a key of the icon table (export the icon names for the test).
- `hint('x')` sets `store.get().hint` without changing `project` or the undo history.
- A pure function for the Space rule (tag, type, and whether it is inside the panel, a menu or a dialog → boolean), tested on body, a text field, a button, a range input inside the timeline.

**Browser check (controller):** labels readable at 1400 px and hidden at 800 px; the dialog opens, traps focus, closes on Escape; picking `Old tape` swaps the graph and Cmd+Z brings the old one back; hint line follows the top bar; Space plays.

---

### Task 3: Blueprint-style cards on a grid

**Files:**
- Modify: `src/ui/NodeCard.tsx`, `src/ui/Canvas.tsx`, `src/ui/app.css`, `src/model/layout.ts` (+ test), `src/ui/actions.ts` (+ test), `src/ui/preview.ts` (thumbnail size only)

**Interfaces:**
- Produces in `layout.ts`: `export const GRID = 16`, `export const CARD_W = 176`; `cardHeight` returns header 28 + (picture: thumbnail 99 | number: trace 32) + 22 per shown row + 6, where the rows are what the card shows (`shownParams`' rule moved into the model if `layout.ts` needs it; one definition, shared). `tidy` and `freeSpot` place cards on multiples of `GRID`; tidy's column pitch is 272 and its row gap 48.
- Produces in `actions.ts`: `export function scrub(node: NodeId, name: string, from: number, dx: number, fine: boolean): void`: sets the slider's `start` to `from + dx * step * (fine ? 0.1 : 1)` per pixel, clamped to the param's range and rounded to its step, through `setSlider` (so one drag is one undo step).
- Consumes Task 2: `GROUP`, `HINT`, `hint()`, tokens.

**Requirements:**
- A card, top to bottom: a header 28 px high with a 3 px left bar and the group's icon in the group's colour (`--g-<group>`), the node's name in `--text`, and for a number node its live value at the right; then a picture node's thumbnail (176 x 99) or a number node's trace; then one row per shown param, 22 px: pin, name, and at the right the value. Radius `--r-card`, background `--surface`, border `--line`. Selected: a 2 px white outline that does not move the card's contents.
- A row's value: unwired, the number (the param's `start`, formatted as the panel does), draggable left and right to change it (`scrub`; Shift for fine steps; the element has the classes `nodrag nopan` so the card does not move; pointer capture; `cursor: ew-resize`). With a second mark set (`end` not null) it shows `start → end` and is not draggable. Wired, it shows the source node's name in the source family's colour and is not draggable. A map row shows the wired picture's name or nothing.
- Pins are 10 px with a 6 px invisible hit margin: picture pins white squares, number pins pink circles, an unwired param pin a ring in `--text-2`. Hovering a pin sets the hint: an output "Drag to another node's dot to connect.", a picture input "Takes a picture.", a param "Takes a number, so it changes over time." (a map: "Takes a picture, used as a map."). Hovering a card's header sets `HINT[type]`. Leaving clears.
- The canvas draws a dot grid (the library's `Background`, dots, gap 16, colour `#1c1c20`) and snaps dragged cards to it (`snapToGrid`, `snapGrid` 16). Cards placed by the add menu, by tidy and by a wire drop land on the grid.
- While a wire is being dragged the hint reads "Drop on a dot to connect, or on empty canvas to add a node."
- `preview.ts` thumbnails for cards are 352 x 198 backing pixels; nothing else in the preview loop changes.
- Old projects keep their positions (they are not snapped until moved).

**Tests** (plain node):
- `tidy` on the six templates and on a 12-node chain: every x and y is a multiple of 16 and no two cards overlap, using the new `cardHeight`.
- `cardHeight`: a picture node with three shown rows is 28 + 99 + 66 + 6; a number node with none is 28 + 32 + 6.
- `scrub`: from 0.5, `dx` 10 on a step-0.01 param → 0.6; with `fine` → 0.51; clamps at the range ends; ten calls in a row are one undo step.

**Browser check (controller):** cards read clearly at 100% zoom; dragging a value changes the picture live; a dragged card lands on the dots; tidy leaves no overlaps; an old autosave looks right.

---

### Task 4: The add menu fans out

**Files:**
- Modify: `src/ui/Picker.tsx`, `src/ui/Picker.test.ts` (or where `rings()` is tested), `src/ui/app.css`, `src/ui/preview.ts` (tile thumbnail size and the group-tile thumbnail's removal), `src/ui/actions.ts` (+ test)

**Interfaces:**
- Changes `rings(at, box, sizes, open)`: group tiles are 76 x 60 and item tiles 92 x 78 (thumbnail 84 x 47), so the two rings use their own spacing (a tile's diagonal plus 2 px). It returns, as well as `inner` and `outer`, the centre `c` and the hub's radius `hub` (the inner ring's radius minus 44).
- Produces in `actions.ts`: `export function searchNodes(types: NodeType[], query: string): NodeType[]`: case-insensitive; a type matches when its label, its type name or its group's label contains the query; those whose label starts with the query come first, then registry order; at most 10; an empty query gives `[]`.
- Consumes Task 2: `GROUP`, `HINT`, group icons.

**Requirements:**
- Group tiles show the group's icon in the group's colour and its label (`GROUP[g].label`); no live thumbnail. Item tiles show the live thumbnail (number types their trace) and the node's label. `aria-label`s stay the node's and group's words.
- The hub, a floating-layer circle at the centre: with nothing pointed at, `Add a node` and under it `Type to search`; pointing at or focusing a group, its label and hint; an item, its label and `HINT[type]`; while searching, the query in quotes and the number of matches, or `Nothing called "<query>"`.
- Opening: tiles start at the centre at scale 0.5 and opacity 0 and travel to their places over 300 ms with `var(--ease)`, each 12 ms after the one before it round the ring; the hub fades in over 150 ms. A group's items start from that group's tile, not the centre. Closing: everything returns the way it came in 160 ms, then the menu unmounts; picking an item closes at once with no wait before the node is added. Use transitions (with `@starting-style` or a mounted flag), never keyframes, so a change of mind mid-motion carries on from where the tile is. Tiles can be pressed and keyboard-focused while they move. Under reduced motion: opacity only.
- Search: while the menu has focus, a letter or digit key (no modifier) adds to the query, Backspace removes the last character, and Escape clears a query before it closes the menu. While the query is not empty the menu shows the matches as one ring (the single-group layout) and Enter adds the first, or the focused one.
- Everything the menu does today stays: opening at the pointer and staying inside the canvas, the 180 ms aim delay between groups, arrow keys, Escape and Backspace out of a group, Tab closing, focus return, the hovered item filling the result, disabled tiles when the project is full, one ring when one group is offered.

**Tests** (plain node):
- `rings`: for 800 x 600, 1000 x 800 and 1400 x 700 boxes, from each corner and the centre, with the real group sizes and each group open: no two tiles' boxes overlap (group against group, item against item, group against item), the hub circle touches no tile, and when the box is at least 620 on its shorter side every tile is inside it.
- `searchNodes`: `'gl'` → glitch, glow first; `'bend'` → the warp group's types; `''` → `[]`; `'zzz'` → `[]`; never more than 10.

**Browser check (controller):** the fan-out reads as opening from the pointer; closing folds back; switching groups quickly never strands a tile; typing `vh` then Enter adds vhs; a corner of a small canvas still shows every tile; reduced motion fades.

---

### Task 5: Named variables on the code node

**Files:**
- Modify: `src/model/types.ts`, `src/model/registry.ts`, `src/model/graph.ts`, `src/model/params.ts`, `src/model/expr.ts`, `src/model/file.ts`, `src/model/layout.ts`, their tests, `src/ui/actions.ts` (+ test), `src/ui/Knobs.tsx`, `src/ui/CodeEditor.tsx`, `src/ui/NodeCard.tsx`, `src/ui/Canvas.tsx`, `src/ui/app.css`
- Create: `src/ui/Variables.tsx`

**Interfaces:**
- `GraphNode` gains `vars?: string[]`: on code nodes only, always present there, in the order shown. `REGISTRY.code.params` becomes `[]`.
- Produces in `registry.ts`: `export function paramDefs(node: GraphNode): ParamDef[]`: a code node's are one `{ name, min: -1000, max: 1000, step: 0.01, default: 0 }` per variable; any other node's are `REGISTRY[node.type].params`. Every place that looks up a node's param definitions (`params.ts`, `graph.ts`, `file.ts`, `layout.ts`, `actions.ts`) goes through it. The engine and shaders look up by type and are picture-only: unchanged.
- Produces in `expr.ts`: `export const MAX_VARS = 8`; `export function validVar(name: string): boolean`: matches `/^[a-z][a-z0-9_]{0,11}$/` and is not a function, a constant or one of `if and or not for in`; `compile(code: string, vars: readonly string[] = []): Compiled`: the node's variables are names the formula may read, and they win over a built-in variable of the same name. The cache key includes the variables.
- Produces in `graph.ts` (each returns the same project when it refuses):
  `addVar(p, node, name?): Project`: appends a variable; with no name, the first of `a` to `z` not taken; refuses at `MAX_VARS`, an invalid or taken name, or a non-code node.
  `renameVar(p, node, from, to): Project`: keeps the value and the wire, and rewrites the formula's uses of the name (whole identifiers only, found with the formula's own tokenizer); refuses an invalid or taken `to`.
  `removeVar(p, node, name): Project`: removes the variable, its value and its wire; the formula is left as written.
  `plugVar(p, from, node): { project: Project; name: string }`: adds a variable named after the source node (its registry label, lower-cased, anything outside `a-z0-9_` removed, cut to 12 characters, and numbered `kick2`, `kick3` while taken) and wires `from` into it; refuses (`name: ''`) at `MAX_VARS`, for a source that is not a number node, and where the wire would make a loop.
- Produces in `actions.ts`: `addVariable(node)`, `renameVariable(node, from, to): boolean` (false, and `say("That name can't be used")`, when refused), `removeVariable(node, name)`, and the canvas's wiring accepts the handle id `p:+` on a code node: `canWire(from, { node, param: '+' })` is true exactly when `plugVar` would succeed, and `wire` to it calls `plugVar`.
- A code node's run reads built-ins, then its variables: `run` is handed a record with no prototype (`Object.create(null)`) or reads through `Object.hasOwn`.

**Requirements:**
- Old files: a code node with no `vars` gets the letters among `a b c d` that its formula reads, or that are wired, or whose value is not 0, in that order; its other old letters are dropped. A file's `vars` must be an array of at most `MAX_VARS` distinct `validVar` names, else the file is refused. Params not named in `vars` are ignored.
- A new code node has no variables and the formula `sin(t)`.
- The panel, for a code node, in this order: title and hint, the plot, a `Variables` section (`Variables.tsx`), the formula, the word list. `Variables` lists each variable as a row: its name in a text field (commit on Enter or blur; a refused name restores the old one and shows the message), its slider and value box or, when wired, the wire list; a remove button (`aria-label` "remove <name>"). Under the rows, the button `Add variable` (disabled at eight, with the hint "A code node holds up to 8 variables."). With no variables, one line in `--text-2`: "Add a variable, or drag a number's dot onto this node's + pin."
- The card shows a row per variable with its pin and value as other rows do, and a last row `+ variable` with an empty pin (handle id `p:+`). Dropping a number wire there makes the variable. Its hint: "Drop a number here to use it in the code by name."
- The word list's first group, `inputs`, lists the node's variables first, then `t progress length`; `a b c d` are no longer listed unless they are the node's variables.
- `shownParams` for a code node is every variable (used or not).

**Tests** (plain node):
- `validVar`: `kick`, `x1`, `my_var` true; `Kick`, `1x`, `_x`, `sin`, `pi`, `if`, `for`, `__proto__`, `constructor1234` (13 long) and `''` false. `constructor`, `tostring`, `valueof` are valid names, and a formula using them as variables reads the variable's value (and with no such variable they are `unknown name`).
- `compile('kick * 2', ['kick']).run(...)` uses the variable's value over the built-in; `compile('q', [])` is `unknown name`; `compile('q', ['q'])` is ok.
- `addVar` names `a`, then `b`; refuses a ninth, a taken name, `sin`; `renameVar(p, n, 'a', 'speed')` turns `a + sin(a * t) + abs(1)` into `speed + sin(speed * t) + abs(1)` and keeps the wire; `removeVar` drops the wire; `plugVar` from a kick gives `kick`, a second kick `kick2`, from `beat no` gives `beatno`, and refuses a picture node and a loop.
- File: the Review Focus case 1 project (formula `a * 2 + c`, `a` wired from a kick, `b` at 0, `c` at 0.5, `d` at 0) opens with `vars` `['a', 'c']`, the wire and the 0.5 kept, and the same `numberValue` as before at three times; `vars: ['__proto__']`, a duplicate, nine names, and a non-array are refused; a round trip keeps `vars`.
- `canWire` to `p:+` is false at eight variables and for a picture source.

**Browser check (controller):** drag kick onto the + pin, type `kick * 2`, see the plot; rename it; remove it; an old autosave with a to d still plays the same.

---

### Task 6: Code is a small script

**Files:**
- Modify: `src/model/expr.ts`, `src/model/expr.test.ts`, `src/ui/CodeEditor.tsx`, `src/ui/actions.ts` (+ test), `src/ui/app.css`

**Interfaces:**
- `compile(code, vars)` accepts a script. `Compiled` when not ok gains `line: number` (1-based). A script that is one expression compiles to exactly what it does today.
- Produces in `expr.ts`: `export const MAX_STEPS = 4096`; `export function tokens(code: string): { text: string; kind: 'number' | 'name' | 'sign' | 'comment' | 'space' | 'bad'; start: number }[]`: every character of the code belongs to one token, in order, for colouring and for `renameVar` (Task 5 used the formula's tokenizer: share one).
- Consumes Task 5: `compile`'s `vars`, `validVar`.

**Grammar:**
```
script    := statement { (newline | ';') statement }      // blank lines and trailing separators allowed
statement := name '=' expr | name ('+=' | '-=' | '*=' | '/=') expr
           | 'for' name 'in' expr '..' expr '{' script '}'
           | expr
comment   := '//' to the end of the line
```
- The result is the value of the last statement run at the top level: an expression's value, or the value just assigned. A script whose last top-level statement is a loop gives the value of the last statement run inside it, or 0 if it never ran.
- A name assigned anywhere in the script is a local for the whole script, starts at 0, and wins over a variable or built-in of the same name. A local's name must pass `validVar`. `uses` holds the outside names read (variables and built-ins), not locals.
- `for i in a..b { }` runs with `i` = `round(a)`, then up by 1, while `i <= round(b)`; never backwards. Each loop body run costs one step; when a run has spent `MAX_STEPS` steps every loop stops and the script carries on after it. A loop whose two bounds are number literals spanning more than `MAX_STEPS` is refused when compiled: `loop too long`.
- Locals live in a per-run array indexed by a slot fixed when compiled, never in an object keyed by name.
- Errors keep today's words and gain the line. New ones, exact: `missing {`, `missing }`, `missing in`, `missing ..`, `can't set <name>` (a function, a constant or a keyword on the left of `=`), `loop too long`.
- Nesting depth (brackets, loops) stays bounded as today: a too-deep script is `too deep`, never a crash.

**Requirements (editor):**
- The formula box is a `textarea` over a coloured copy of its text (same font, size, line height, padding and wrapping; the textarea's own text is transparent with a visible caret; scrolling stays in step). Colours: numbers `--text`, the node's variables and locals `--number`, built-in variables and constants `#4cc9f0`, functions and keywords `--text`, comments and anything after an error on its line `--text-2`, an unknown name underlined. The box is as tall as its lines, at least four, at most twelve, then scrolls.
- The error line under it reads `line <n>: <message>`.
- Tab inserts two spaces; Escape, then Tab, leaves the box (so a keyboard user is not trapped).
- The word list gains a group `script` before `inputs`: `=` (inserts ` = `), `loop` (inserts `for i in 1..8 {\n  \n}` with the caret on the empty line), `//` (inserts `// `).
- `aria-label="formula"` stays, as does its use of the app's undo.

**Tests** (plain node):
- every existing `expr.test.ts` case passes unchanged.
- `x = 2\nx * 3` → 6; `x = 1; x += 2; x` → 3; `total = 0\nfor i in 1..4 { total += i }\ntotal` → 10; nested loops `for i in 1..3 { for j in 1..3 { n += 1 } }\nn` → 9; `for i in 3..1 { n += 1 }\nn` → 0; a loop last gives its body's last value; comments and blank lines are skipped; a trailing newline is fine.
- budget: `for i in 1..100000 { n += 1 }` is `loop too long`; `m = 100000\nfor i in 1..m { n += 1 }\nn` → 4096 exactly, and returns in under 50 ms; two nested variable-bound loops stop at 4096 body runs in total.
- locals: `kick = 5\nkick` → 5 with the built-in `kick` at 0.9 and with a variable `kick`; `uses` of `y = a + 1\ny * t` is `{a, t}`; `sin = 2` is line 1 `can't set sin`; `x = ` is `unfinished` on line 1; an error on the third line reports `line: 3`.
- hostile: names `__proto__`, `constructor`, `toString` as locals are refused or behave as plain numbers; 2000 characters of `{` and of `for i in 1..2 {` are refused without throwing; a fuzz of 20,000 random token strings never throws anything but a refusal and never takes more than 50 ms.
- `tokens`: joins back to the code exactly for a script with comments, strings of spaces and a bad symbol.

**Browser check (controller):** type the loop example, see the plot; an error names its line; colours line up with the text while typing and scrolling; Cmd+Z works.

---

### Task 7: A desktop app (Tauri)

**Files:**
- Create: `src-tauri/` (the Tauri 2 scaffold: `Cargo.toml`, `tauri.conf.json`, `src/main.rs`, `src/lib.rs`, `capabilities/default.json`, icons), `src/ui/desktop.ts`, `src/ui/desktop.test.ts`
- Modify: `package.json` (scripts `tauri`, `app:dev`, `app:build`), `src/ui/actions.ts` (+ test), `src/ui/App.tsx`, `src/ui/StartDialog.tsx`, `src/model/file.ts` (+ test), `src/model/types.ts`, `.gitignore`, `README` section if one exists

**Before writing code:** read the installed `@tauri-apps/*` packages' type definitions and the Tauri 2 documentation for the dialog and fs plugins and for capabilities. Do not rely on memory of the Tauri 1 API.

**Interfaces:**
- `Project.media` gains optional `sourcePath?: string` and `songPath?: string` (absolute paths, written only by the desktop app). `parseProject` accepts them when they are strings of at most 4096 characters and drops them otherwise; the web build never reads them.
- Produces `src/ui/desktop.ts`: `export const isDesktop: boolean` (the Tauri runtime is present); and, loaded only when it is, functions that the actions call in place of the browser's: open a project file with the system dialog (`.desin` and `.json`), save and save-as (`.desin`), choose a video or picture, choose a song, write an exported video or snapshot to a chosen path, read a media file by path into a `File`, and a recent-projects list (at most 8 paths, newest first, kept in `localStorage` under `desin.recent`). The pure parts (the recent list's update rule, file-name and extension handling) are separate functions with tests.
- The Tauri packages are imported dynamically inside `desktop.ts`, so the web build does not load them and still builds as a static site.

**Requirements:**
- `npm run app:dev` opens the app; `npm run app:build` produces the macOS app bundle. The web scripts are unchanged.
- In the desktop app: `Open` and `Save` use the system dialogs; `Save` after the first save writes to the same file; the window title is the project file's name. A saved project records where its video and song are, and opening it loads them from there with no prompt; a file that has moved gives the usual `drop <name> again` prompt. `Export` and `Snapshot` ask where to save. `Add song` and the result's prompt use the system file dialog. Dropping files on the window still works.
- `StartDialog` in the desktop app lists recent projects above the templates (file name, and its folder in `--text-2`); picking one opens it; one that no longer exists is removed from the list with the message "That project has moved or been deleted".
- The app's capabilities allow only what is used: the dialog plugin, and file reads and writes limited to paths the user picked in a dialog or that an opened project names.
- The demo media and templates work in the app as on the web.
- The media library (Task 10) gets a desktop backend through `setBackend`: items are files where they already are on disk (the item records its path; nothing is copied), listed in a JSON file in the app's data folder; an item whose file has gone is dropped from the list when the list is read.

**Tests** (plain node): the recent list (adding an existing path moves it to the front; the ninth drops the oldest); project round trip keeps `sourcePath` and `songPath`; a path longer than 4096 characters or not a string is dropped; file-name helpers.

**Check (controller):** `cargo` builds without warnings promoted to errors; the app starts; the web build's output does not contain the Tauri packages.

---

### Task 8: A value node, and counting, totalling and normalising over time

Added on 2 December after the owner asked: "are there any accumulator variables or ways we can accumulate inside the code blocks? do we have variable blocks we can use?" They then asked: "is there a normalize function as well ... like taking the max or something and dividing it so you get a percentage of total". Runs after Task 6 and before Task 7.

**Files:**
- Create: `src/model/history.ts`, `src/model/history.test.ts`
- Modify: `src/model/types.ts`, `src/model/registry.ts`, `src/model/params.ts` (+ test), `src/model/file.test.ts`, `src/ui/words.ts`, `src/ui/actions.test.ts` (the menu's group sizes), `src/model/templates.ts` only if a test needs it

**Interfaces:**
- `NumberType` gains `'value' | 'count' | 'total' | 'normalize'`. Registry entries (labels are the type names):
  `value`: group `logic`, params `[wide('value', 0)]`. Its output is that number (a wired number passes through).
  `count`: group `time`, params `[wide('a', 0)]`. Its output is how many times `a` has risen from below 0.5 to 0.5 or more between time 0 and now.
  `total`: group `time`, params `[wide('a', 0), p('rate', -100, 100, 0.01, 1)]`. Its output is `rate` times the sum of `a` over time from 0 to now, in units of `a` per second (a constant 2 gives 6 after three seconds at rate 1).
  `normalize`: group `logic`, params `[wide('a', 0)]`. Its output is `(a - lowest) / (highest - lowest)`, where lowest and highest are `a`'s lowest and highest values over the whole clip; 0 when `a` never changes.
- `NUMBERS` order: `value` first in the logic run (before `add`) and `normalize` after `between`; `count` and `total` after `keys` in the time run.
- `HINT`: value "One number you set here and use in many places." · count "Counts how many times a number has jumped above 0.5." · total "Adds a number up over time, so it keeps growing." · normalize "Rescales a number so its lowest is 0 and its highest is 1."
- Produces `src/model/history.ts`: `export const STEP = 1 / 30` and `export function running(p: Project, id: NodeId, timing: Timing, input: (t: number) => number): { count: Float64Array; total: Float64Array; lo: number; hi: number }`: for each k from 0 to `ceil(p.duration / STEP)`, `count[k]` is the rises seen in samples 0..k and `total[k]` is the trapezoid sum of the input up to `k * STEP`; `lo` and `hi` are the lowest and highest samples. The result is remembered per project object, node and timing (a `WeakMap` keyed by the project; the timing compared by `bpm`, `firstBeat`, `songOffset` and the identity of `hits`), so a second call with the same three does no work.

**Requirements:**
- The picture stays a pure function of time: `count` and `total` at time t depend only on the project, the timing and t. They are worked out from the start of the clip, never from the frame before. Reading t = 5 then t = 1 gives the same as reading t = 1 first.
- `params.ts` evaluates the node's input at each sample time with a fresh memo per sample (as `numberValue` does), then reads the arrays: `count` at `floor(t / STEP)`; `total` interpolated between the two samples round t. Times past the clip's end read the last sample.
- An edit anywhere in the project makes a new project object, so the arrays are worked out again; nothing else invalidates them.
- Loops stay impossible: these nodes are wired like any number node, and the existing loop refusal covers them.
- `// ponytail:` the whole clip is sampled on the first read after each edit (18,001 samples of the upstream graph for a ten-minute clip); sample lazily up to the time asked for if dragging a slider upstream ever stutters.

**Tests** (plain node):
- `value`: 0.3 gives 0.3; wired from a `time` node it follows time.
- `count` of a kick node with hits at 1, 2 and 3 s: 0 at 0.5 s, 1 at 1.5 s, 2 at 2.5 s, 3 at 3.5 s and at the clip's end.
- `total` of a `value` node at 2: 6 at 3 s within 1e-6; with `rate` 0.5: 3; of `time` itself at 2 s: 2 within 1e-3.
- order: reading 5 s then 1 s equals reading 1 s on a fresh project; changing the value node to 4 doubles the total; new `hits` (a new timing) change the count.
- cost: the second read at another time on the same project calls the input zero more times (count the calls).
- a 600 s clip with a ten-node chain upstream: the first read returns in under 500 ms.
- a `total` whose input is another `total` works (a parabola for a constant input).
- `normalize` of `time` on a 10 s clip: 0 at the start, 0.5 at 5 s, 1 at the end; of a `value` node (never changes): 0; of a kick: its peaks read 1 and it never leaves 0..1.
- file round trip with the four new node types; the add menu's group sizes test reflects logic 10 and time 7.

**Browser check (controller):** kick → count → move's `turn` through a code node `count / 12` (a wired number is a 0-to-1 share of the slider's range, so this is 30° a kick) turns the picture a step on every kick and holds; scrubbing back shows the earlier steps; the export matches.

---

### Task 9: A dragged wire shows where it fits

Added on 2 December after the owner asked for "highlights and greying out things that aren't supposed to connect so it's less visual strain as I'm dragging inputs/outputs around". Runs after Task 8.

**Files:**
- Modify: `src/ui/actions.ts` (+ test), `src/ui/Canvas.tsx`, `src/ui/NodeCard.tsx`, `src/ui/app.css`

**Interfaces:**
- Produces in `actions.ts`: `export function wireTargets(end: End): Set<string>`: every pin the loose end of a dragged wire may be dropped on, as `"<node id> <handle id>"` (handle ids as the canvas uses them: `in0`, `in1`, `p:<param>`, `p:+`, `out`). For a wire dragged from an output (`{ from }`): each picture input and param for which `canWire(from, at)` is true. For a wire dragged from an input or param (`{ at }`): `"<node> out"` for each node whose output `canWire` accepts there. It never includes the pin the wire started from.
- Consumes: `canWire`, `End`, the handle ids, `hint()`.

**Requirements:**
- The set is worked out once when a drag starts and dropped when it ends (dropped on a pin, on empty canvas, or cancelled with Escape).
- While a wire is being dragged: a pin in the set gets the class `fits`: full opacity, a 2 px ring in its own colour (picture white, number pink), drawn 1.3 times its size. Every other pin except the one the wire started from is at 25% opacity. A card with no pin in the set, other than the card the wire started from, is at 40% opacity. Wires already drawn are at 40% opacity. The dragged wire itself is unchanged.
- The pin under the pointer keeps today's stronger outline when it fits; a pin that does not fit shows nothing on hover.
- The changes take 120 ms on `opacity` and `scale` (reduced motion: opacity only).
- The hint line while dragging reads: "Drop on a glowing dot to connect, or on empty canvas to add a node."
- Keyboard wiring through the panel's lists is unaffected.

**Tests** (plain node): in the terminal template plus a mix node and a code node with two variables: dragging from the kick's output gives every unwired and wired number param and the code node's `p:+`, and no picture input; dragging from the video's output gives every picture input and every param that takes a picture (maps and effect sliders), and nothing on number nodes; dragging from glitch's `in0` gives the outputs of picture nodes that would not make a loop, and not glitch's own output or out; a code node with eight variables does not offer `p:+`; a node downstream of the dragged output is never offered (no loops).

**Browser check (controller):** drag from kick: number dots glow, picture dots and cards without a number input fade; drop on empty canvas still opens the add menu; Escape restores everything.

---

### Task 10: A media library

Added on 2 December after the owner asked: "I want the option to be able to have a library of audios and videos to drag and drop with projects." Runs after Task 9 and before Task 7 (the desktop app gives the library a second backend).

**Files:**
- Create: `src/ui/library.ts`, `src/ui/library.test.ts`, `src/ui/Library.tsx`
- Modify: `src/ui/actions.ts` (+ test), `src/ui/App.tsx`, `src/ui/store.ts`, `src/ui/icons.tsx`, `src/ui/app.css`

**Interfaces:**
- Produces `src/ui/library.ts`:
  `export type Kind = 'video' | 'picture' | 'song'`
  `export interface Item { id: string; name: string; kind: Kind; size: number; added: number; seconds: number; thumb: string | null; demo?: true }` (`seconds` 0 for a picture; `thumb` a small JPEG data URL for a video or picture, null for a song)
  `export function kindOf(file: { name: string; type: string }): Kind | null` (pure; the same rules `sortDrop` uses to tell a video, a picture and a song apart; anything else null)
  `export function idOf(name: string, size: number): string` (pure; two files with the same name and size are the same item)
  `export function order(items: Item[]): Item[]` (pure; the demo items first, then newest first)
  `export interface Backend { list(): Promise<Item[]>; put(item: Item, file: File): Promise<void>; file(id: string): Promise<File | null>; remove(id: string): Promise<void> }`
  `export const browserBackend: Backend` (IndexedDB database `desin`, object store `media`, keyed by id, holding the item and the file)
  `export function setBackend(b: Backend): void` (the desktop app supplies its own in Task 7)
- Produces in `actions.ts`:
  `refreshLibrary(): Promise<void>` (reads the backend, adds the two demo items, puts `order(...)` in the store as `library: Item[]`)
  `addToLibrary(files: File[]): Promise<void>` (each file with a `kindOf`; measures a video's length and makes its thumbnail from the frame at one second or the middle if shorter, a picture's thumbnail, a song's length; stores it; refreshes)
  `removeFromLibrary(id: string): Promise<void>` (never a demo item)
  `useFromLibrary(id: string): Promise<void>` (a video or picture becomes the project's source through `loadSource`, a song its song through `loadSong`; a demo item through `loadDemo`)
  `relink(): Promise<void>`: for a project that names a source or a song that is not loaded, loads it from the library when an item with that name is there (newest wins).
- `AppState` gains `library: Item[]` and `libraryOpen: boolean`.

**Requirements:**
- Every video, picture and song the user loads (dropped on the window, chosen with a file dialog, or added in the drawer) is also kept in the library. A file that cannot be stored (the browser's space is used up, or storage is blocked) is still used for this session, with the message "That file is in use but couldn't be kept in the library".
- `start`, `openProject` and undo and redo of New call `relink` after they set the project, so a project whose media is in the library opens with it and never asks to `drop <name> again`. The prompts remain for media that is not in the library.
- The top bar gains a `Library` button (icon and word, hint "Your videos, pictures and songs.") after `Save`. It opens a drawer: a floating layer down the left edge of the canvas, 280 px wide, that does not cover the tools bar. It lists `Videos and pictures` then `Songs`; each item shows its thumbnail (a song shows the song icon), its name (cut with an ellipsis) and its length as m:ss; the items the project is using are marked `in use`. Each has a `Use` button and, unless it is a demo item, a remove button (`aria-label` "remove <name>"). At the top: `Add files` (opens a file dialog accepting video, picture and audio, several at once). With nothing but the demo items: one line, "Drop videos, pictures and songs anywhere to keep them here."
- An item can be dragged out of the drawer and dropped anywhere on the window; it then behaves as if that file had been dropped (a video or picture becomes the project's video, a song its song). The drag carries the item's id under the type `application/x-desin-media`, never the file. A project still has one video at a time.
- Escape closes the drawer and focus returns to the `Library` button. The drawer is a labelled region, reachable by keyboard, and its list can be walked with Tab.
- The first time something is stored, ask the browser to keep the storage (`navigator.storage.persist()`), ignoring a refusal.
- Removing an item removes only the library's copy; a project using it keeps playing until it is reloaded, when the usual prompt returns.

**Tests** (plain node; IndexedDB itself is not available in node, so the backend is exercised through a small in-memory `Backend` in the tests):
- `kindOf`: `a.mp4`/video → video; `a.webm` → video; `a.png`/image → picture; `a.wav`/audio → song; `a.json` and `a.txt` → null.
- `idOf` is the same for the same name and size and differs otherwise; `order` puts demo items first and then newest first.
- with the in-memory backend: `addToLibrary` of two files (with the measuring step stubbed) lists four items with the demo pair; adding the same file twice keeps one; `removeFromLibrary` removes it and refuses a demo item; `relink` on a project naming a stored song loads it (stub `loadSong`) and does nothing for a name that is not there; a backend whose `put` rejects leaves the file in use and sets the message.

**Browser check (controller):** drop a video: it appears in the drawer with a thumbnail and length; reload: the project comes back with its video and no prompt; drag the demo clip from the drawer onto the canvas: it becomes the video; remove an item.
