# desin release, website, project folders, cleaner graphs: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** A stranger can find desin on a website, try it there, download the desktop app from a GitHub release, keep projects as folders, and read a large graph.

**Architecture:** The website is plain static files in `site/`, published by a GitHub Action beside the built app (`app/`). Releases are built by `tauri-action` on a tag. Project folders are a desktop-only layer over the existing open/save code, with one small Rust command for linking. Slider formulas and frames are additions to the project data, both optional keys, so old files are untouched.

**Tech Stack:** TypeScript, Vite 8, React 19, @xyflow/react 13, three.js, Tauri 2 (Rust), Vitest 4, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-05-desin-release-design.md`

## Global Constraints

- Licence MIT. No new npm dependency in any task. A Rust crate only if the standard library cannot do it.
- No server. `npm run build` stays a static site that works from any path (`base: './'`).
- The picture is a pure function of time. The formula parser (`src/model/expr.ts`) is the security boundary: typed text is only ever read by it; never `eval` or `new Function`.
- Project files of version 2 that open today still open, and look and render the same. New data is in optional keys; a file without them is valid, and a project without them serialises as it does today.
- The desktop app's disk access stays as narrow as it is: only what a dialog or a drop granted (see `src-tauri/capabilities/default.json`, `src-tauri/src/lib.rs`).
- Interface: the tokens, type sizes, motion and focus rules in `.superpowers/sdd/2026-12-05-desin-release/implementer-rules.md` bind every interface change. Words on screen are plain, sentence case, and few.
- Nothing under `samples/` is published or committed.
- Implementers do not commit and do not push. The controller commits after each task.

## Review Focus

- A project file with a slider formula longer than `MAX_CODE`, or with a formula on a slider that is also wired: rejected or normalised on open, never half-applied.
- A frame whose nodes were removed, or a frame with a non-finite or huge position or size, in a file: opens without throwing.
- A project name with a path separator, `..`, a trailing dot or space, or a name that already exists: refused with a message, nothing written.
- A media file whose name is already in `media/` but is a different file: both kept, neither overwritten.
- The website with JavaScript off, and with the GitHub API unreachable or rate-limited: the download section still leads somewhere real.

---

### Task 1: Landing page

**Files:**
- Create: `site/index.html` (replaces the placeholder there), `site/styles.css`, `site/main.js`, `site/media/*` (pictures you capture; the six loops are delivered by the controller)

**What it is.** The public front door of desin at `https://bankoti.dev/desin/`. The app itself is served beside it at `./app/` (the page is at the site root, the app one folder down; use relative links only, the site is not at a domain root). The owner's request: "Make a website + landing page that's similar to https://reactflow.dev/ i think their website is cool." Take reactflow.dev's shape, not its look: a hero where the product itself runs, short sections that each show the thing working, a strip of what it makes, a plain footer. Study that site before you design.

**Read first:** the spec's "Website" parts; `README.md` (the facts and wording of what desin is); `docs/images/screenshot.png` (the editor); `src/ui/app.css` `:root` (the app's tokens: black, `#131316` surfaces, `#ff3ea5` pink, `ui-rounded` type). Load the skill `frontend-design:frontend-design` with the Skill tool before designing and follow its plan, review, build, critique passes; `emil-design-eng` and `design-motion-principles` are there if you want them for motion.

**Binding requirements.**
- Plain static files. No build step, no framework, no dependency, no tracking, no fonts, scripts or images from another host. System font stack as the app uses.
- The look is desin's: black, minimal, the app's tokens, the pink used sparingly. Not a Y2K-styled page (Y2K is what desin makes, not what it looks like). Not a template: no gradient blobs, no row of three identical cards, no stock phrases. Words are plain and few; the page shows the thing instead of describing it.
- Hero: the name, one sentence, two actions (`Open the app` to `./app/`, `Download` to the download section), and the product: a picture of the editor (`site/media/editor.*`, which you make from `docs/images/screenshot.png`) that, when pressed, is replaced by the real app in an `<iframe src="./app/">`. Say on the picture that pressing it starts the real thing. Never load the frame before the press.
- Sections that show, each with a real picture or loop: music as numbers (kick, snare, hat, beat drive any slider), change over time, formulas, the effects library (134 node types; 102 effects in eleven groups). Take every fact from `README.md`; state none that is not there.
- A strip of six looks. The loops are delivered by the controller as `site/media/terminal.mp4`, `tape.mp4`, `neon.mp4`, `print.mp4`, `depth.mp4`, `liquid.mp4` (640x360, about 4 seconds, silent, made in desin from the demo clip), each with a poster `site/media/<name>.jpg`. Write `<video muted loop playsinline preload="none" poster="...">` for them and start and stop them as they enter and leave the view; with reduced motion they stay on their poster and play on press. If the files are not there yet when you build, build against the names; do not make stand-ins.
- Download section: one main button for the visitor's system and the list of all files under it, filled by `main.js` from `https://api.github.com/repos/Nano-AI/desin/releases/latest` (assets: a `.dmg` for macOS, `-setup.exe` and `.msi` for Windows, `.AppImage`, `.deb`, `.rpm` for Linux). Without JavaScript, before the first release exists (the API answers 404), or when the API fails, the button is a plain link to `https://github.com/Nano-AI/desin/releases/latest` and the list is not shown. A short plain note: the apps are not signed with a paid certificate; on macOS right-click and Open the first time; on Windows, More info then Run anyway.
- For agents: the MCP server in two lines, with the command `claude mcp add desin -- node tools/mcp/server.mjs` and a link to `https://github.com/Nano-AI/desin/blob/main/tools/mcp/README.md`.
- Footer: GitHub (`https://github.com/Nano-AI/desin`), MIT licence, the demo clip's credit ("Demo clip: rose time-lapse by Alex Tr, CC BY 3.0", linked as in `public/demo/CREDITS.md`).
- `<title>`, a description, Open Graph tags with `media/editor.*` as the picture, a favicon made from `src-tauri/icons/32x32.png` (copy it into `site/media/`).
- Works from 360 px wide to a large desktop; every control reachable by keyboard with a visible focus ring; `prefers-reduced-motion` respected; text contrast at least 4.5:1; pictures have `alt`; videos are decorative (`aria-hidden`) unless they are the only carrier of a point.
- Total weight of what you add, without the six loops: under 600 KB.

**How to check your work.** You may build the app (`npm run build`), assemble a copy of the site in your scratch folder (`site/` at its root, `dist/` copied to `app/`), serve that folder on a loopback port, and screenshot it in headless Chrome at 1440 and at 390 wide. A screenshot script to copy and adapt is at `/private/tmp/claude-501/-Users-grootbeat-Documents-desin/5be3f731-7b38-4b43-bfb4-1510cca16e58/scratchpad/shot.mjs` (CDP over a throwaway profile; it takes a URL, an output path and a script to run first). Look at your screenshots and fix what you see. Check the page with JavaScript off (the `Download` link and every other link still lead somewhere) and with the API call failing. Stop any server you start.

**Report:** what you made, the screenshots' paths, what you checked and how, the page's weight, anything you could not check.

---

### Task 2: A formula in a slider

**Files:**
- Modify: `src/model/types.ts`, `src/model/params.ts`, `src/model/graph.ts`, `src/model/file.ts`, `src/ui/actions.ts`, `src/ui/Slider.tsx`, `src/ui/Knobs.tsx`, `src/ui/NodeCard.tsx`, `src/ui/app.css`, `src/ui/words.ts`, `src/model/layout.ts` (only if a card row changes height), `src/dev/bridge.ts`, `tools/mcp/server.mjs`, `tools/mcp/README.md`
- Test: the `*.test.ts` beside each of those

**Why.** Today a formula that moves one slider is a `code` node and a wire. In the owner's two demo edits that is 11 of 32 nodes. A slider that holds its own formula removes the node and the wire, and the formula reads where it acts.

**Interfaces.**
- Produces: `Param` gains `code?: string` (`src/model/types.ts`). Present only while the slider holds a formula; then `from` is `null`. Absent otherwise (never `undefined` as a stored value, never `''`), so a project without formulas serialises exactly as today.
- Produces (model, `src/model/graph.ts`): `setParamCode(p: Project, node: NodeId, name: string, code: string | null): Project` (a string sets the formula and unwires the slider; `null` removes it). `connectParam` on a slider that holds a formula removes the formula.
- Produces (actions, `src/ui/actions.ts`): `setSliderFormula(node: NodeId, param: string, code: string | null): void`; `foldCode(node: NodeId): boolean` (a `code` node with no variables that drives only sliders: each of those sliders takes its formula and keeps its two marks, the node is removed, one undo step; false and no change when the node has variables or feeds another formula or a text node); `pullFormula(node: NodeId, param: string): NodeId` (the reverse: a new `code` node beside the node, wired into the slider, the marks kept).

**Behaviour, binding.**
- A slider's formula is the same language as a `code` node's with no variables (`compile(code, [])`), reads the same built-in words, and moves the slider between its two marks exactly as that `code` node wired into it would: same value at every `t`, in the preview, the card traces and the export. Test this equality directly over several formulas and times.
- A formula with a loop is refused in a slider with the message `Loops need a code node.` (the loop budget in `params.ts` counts `code` nodes only; keep it so).
- A formula that does not compile leaves the slider at its first mark and shows the parser's message under the box, as a `code` node's editor does.
- Maps (picture-only inputs) take no formula. A `code` node's own variables take no formula. Any other slider does, on picture nodes and on number nodes alike (a number node uses the formula's value as it is, as it uses a wired number).
- File (`src/model/file.ts`): `code` on a param is kept when it is a string of 1 to `MAX_CODE` characters on a slider that may hold one and that is not wired; in any other case the file is refused with a clear message, as other bad values are there. Round-trip test; old-file test.
- Interface: in the knobs panel a slider row gains a small `Formula` button beside `Over time` (and where `Over time` is not offered). Pressed, the row shows a one-line monospace box in place of the wire list's value; the two marks read `low` and `high`, as for a wired number; the box's words menu or autocompletion is not needed. Clearing the box and leaving it removes the formula. On the node's card the slider's row shows the formula's text, cut with an ellipsis, in the number colour, where a wired number shows its name. A slider with a formula offers `Pull out as a node`; a `code` node with no variables that drives only sliders offers `Move into sliders` in its panel.
- MCP (`tools/mcp/server.mjs`, `src/dev/bridge.ts`): the `drive` op takes `formula` (a string) in place of `from`; exactly one of the two is required. `desin_guide` says so in one sentence. `desin_get_project` already returns it (it is in the project). Tests for both sides.
- Undo: setting, editing and removing a formula are undoable like other slider edits (typing in the box is one undo step per edit session, as the `code` editor does it).

**Steps.** Tests first for the model (`graph`, `params`, `file`), see them fail, implement, see them pass; then actions with tests; then the interface; then the MCP op with tests. Full `npm test` and `npm run build` at the end.

---

### Task 3: Frames

**Files:**
- Modify: `src/model/types.ts`, `src/model/graph.ts`, `src/model/file.ts`, `src/model/layout.ts`, `src/ui/actions.ts`, `src/ui/Canvas.tsx`, `src/ui/Picker.tsx` (or wherever `Add` lists what can be added), `src/ui/Knobs.tsx`, `src/ui/app.css`, `src/ui/words.ts`, `src/dev/bridge.ts`, `tools/mcp/server.mjs`, `tools/mcp/README.md`
- Create: `src/ui/FrameBox.tsx`
- Test: the `*.test.ts` beside each model and action file

**Why.** A large graph has regions (the grade, the 3D move, the tape wear). A named box around each makes it readable at a glance and movable as one.

**Interfaces.**
- Produces: `interface Frame { id: string; name: string; x: number; y: number; w: number; h: number }` and `Project.frames?: Record<string, Frame>` (`src/model/types.ts`). The key is absent when there are none, so a project without frames serialises exactly as today. Ids `f1`, `f2`, ... (`/^f[1-9][0-9]{0,8}$/`). At most 100 frames. A name is 0 to 40 characters. `x`, `y` within `MAX_XY` as nodes are; `w`, `h` from 96 to 8000.
- Produces (model, `src/model/graph.ts`): `addFrame(p, x, y, w, h, name?): { project; id }`, `setFrame(p, id, patch: Partial<Omit<Frame, 'id'>>): Project`, `removeFrame(p, id): Project` (the nodes stay), `framed(p, id): NodeId[]` (the nodes whose card's centre is inside the frame; card size from `src/model/layout.ts`), `moveFrame(p, id, x, y): Project` (moves the frame and the nodes `framed` gives for it, by the same amount).
- Produces (actions): `addFrame(): void` (around the selected node with 32 px of room on each side and 48 px above for the name; with nothing selected, 400 by 300 at the middle of the view), `renameFrame(id, name)`, `moveFrame(id, x, y)`, `resizeFrame(id, patch)`, `removeFrame(id)`. Each one undo step; a drag is one step.

**Behaviour, binding.**
- A frame is drawn behind the nodes and the wires: a 1 px `var(--line)` outline, `var(--r-card)` corners, a faint fill (`rgb(255 255 255 / .03)`), its name at the top left in 12 px `var(--text-2)`. Double-click the name (or press Enter with the frame focused) to rename in place. It is selected by its name bar or its outline, not by its inside, so nodes and the canvas inside stay clickable and draggable as today. A selected frame can be resized from its edges and corners (React Flow's `NodeResizer`; read `node_modules/@xyflow/react` for it) and removed with the same key and control that removes a node.
- Dragging a frame moves the nodes that were inside it when the drag began. Dragging a node into or out of a frame needs nothing else: membership is only ever where the node is.
- `Add` offers `frame` (one entry, where it fits the menu; do not add a menu group for it).
- `Tidy up` (`tidy` in `src/model/layout.ts`): nodes are laid out as today; then each frame that held nodes is refitted around the same nodes (their bounding box, 32 px of room on each side and 48 px above); a frame that held none is left as it is.
- File: `frames` is validated like nodes are (ids, finite numbers within the limits, name a string within its length); a bad frame refuses the file with a clear message. Round-trip test; old-file test.
- MCP: `desin_build` takes `{ "op": "frame", "name": "grade", "around": ["a", "b"] }`, which adds a frame fitted around those nodes (aliases or ids, at least one) with the same room as above. Test on both sides. `desin_guide` says so in one sentence.
- Keyboard: a frame is reachable and its name, move (arrow keys, as nodes move if they do) and removal work without a pointer, or it is at least removable and renamable from the knobs panel when selected. Say in your report which.

**Steps.** Tests first for the model and file, then actions, then the canvas, then MCP. Full `npm test` and `npm run build` at the end.

---

### Task 4: Project folders (desktop)

**Files:**
- Modify: `src-tauri/src/lib.rs`, `src-tauri/capabilities/default.json`, `src-tauri/Cargo.toml` (only if a crate is truly needed), `src/ui/desktop.ts`, `src/ui/actions.ts`, `src/ui/StartDialog.tsx`, `src/ui/App.tsx`, `src/ui/store.ts`, `src/ui/app.css`, `src/ui/words.ts`
- Create: `src/ui/folders.ts` (the pure logic: names, paths, listing, which link name to use), `src/ui/folders.test.ts`
- Test: `src/ui/desktop.test.ts`, `src/ui/actions.test.ts`, Rust unit tests in `src-tauri/src/lib.rs`

**Why.** The owner: "maybe use premiere pro like project creation/selection where each folder is its own project. symlink files (on linux idk how that would work on windows)". Today the desktop app opens and saves lone project files and remembers absolute media paths. A folder a project keeps a project's file, its media links and its exports together, and gives the app a start screen that lists projects.

**Behaviour, binding.**
- A **projects folder** is chosen once with the system's folder dialog (`open({ directory: true, recursive: true })`, which grants the app that folder and what is under it; `tauri-plugin-persisted-scope` keeps the grant). Its path is kept in `localStorage` under `desin.projects`. It can be changed from the start screen.
- A **folder project** is a folder `<name>/` holding `<name>.desin` (the project file, same format as today), `media/` and `exports/`. A project file is a folder project's when it is named after the folder it is in and that folder has a `media` folder.
- **Start screen** (the existing `StartDialog`, desktop only; the web's is unchanged): with no projects folder chosen, one action, `Choose a projects folder`. With one: the folder's projects, newest first by the project file's modified time, each showing its name and when it was last changed; `New project`; `Open another` (today's file dialog, any `.desin` or `.json` anywhere); `Change folder`. The recent list of lone files stays under these when it is not empty. The desktop app shows the start screen when it starts.
- **New project**: a name box and the starting points already offered (`TEMPLATES`). A name is trimmed, 1 to 80 characters, with none of `/ \ : * ? " < > |`, no control characters, not `.` or `..`, no leading or trailing dot or space, and not already a folder there (compared without regard to case). A bad name says why under the box and nothing is written. A good one makes the three folders and the file, opens the project, and sets the window's title to the name.
- **Media.** When a folder project takes a video, picture or song that the app read from a path on disk, the file is linked into `media/` under its own name, and the project's `media.sourcePath` or `media.songPath` holds the path inside the folder, `media/<file name>`, with forward slashes. Opening a project resolves a path that is not absolute against the project file's folder. If `media/` already has that name: when it is already a link to (or the same file as) the one being added it is reused; otherwise the new one gets ` 2`, ` 3`, ... before its extension. Nothing in `media/` is ever overwritten or removed by the app.
- **Linking** is a Rust command, `link_media(src, dst) -> Result<String, String>`, because the fs plugin has none: it tries a symbolic link, then a hard link, then a copy, and returns which it did (`"symlink"`, `"hardlink"`, `"copy"`). It refuses unless the fs scope allows both `src` and `dst` (`fs_scope().is_allowed`), refuses when `dst` exists, and refuses when `src` is not a file. `cfg(unix)` uses `std::os::unix::fs::symlink`; `cfg(windows)` uses `std::os::windows::fs::symlink_file` (which fails without Developer Mode or elevation, hence the fallbacks). Put the try-in-order logic in a plain function that takes no Tauri types and unit-test it with temporary folders (`cargo test` in `src-tauri`): symlink made on unix; existing `dst` refused; missing `src` refused; the copy fallback when the first two are made to fail (pass the three steps in as functions or test the fallback function directly).
- **Reading through a link.** Check, by reading `node_modules/@tauri-apps/plugin-fs` and the Rust plugin's source under `~/.cargo/registry` if it is there, whether the fs scope is checked against the link's own path or its target. Both are granted in the normal flow (the target by the dialog or drop that picked it, the link by the projects folder's grant); say in your report which the plugin checks and what happens after a restart.
- **Export** in a folder project offers `exports/<name>.mp4` in the save dialog. **Snapshot** likewise offers `exports/`. **Save** writes the project file without asking, as it does today for any project with a path.
- **A missing file.** Opening a project whose video or song cannot be read (a broken link, a moved file) says which file is missing, by name, in the app's message line, and the project still opens; picking the file again in the usual way links it anew.
- A lone project file opens and saves exactly as today.
- The web build is unchanged and none of this code is in it (follow the existing `isDesktop` / `TAURI_ENV_PLATFORM` pattern in `src/ui/desktop.ts`).
- Capabilities (`src-tauri/capabilities/default.json`): add only what this needs (expect `fs:allow-mkdir`, `fs:allow-read-dir`, `fs:allow-stat` or `fs:allow-lstat`; name each in the file's description). The app's own command is allowed to the main window.

**What cannot be checked here.** There is no way to click through the desktop window in this environment, and no Windows machine. So: keep every decision that can be a pure function in `src/ui/folders.ts` and test it there (name rules; the list from directory entries and modified times; is-this-a-folder-project; resolving a relative media path; the next free link name), keep `desktop.ts` to thin calls, and make sure `cargo build` and `cargo test` pass in `src-tauri` on this machine (macOS). Say plainly in your report what is untested.

**Steps.** `folders.ts` tests first, then the Rust function and its tests, then `desktop.ts` and actions with tests against fakes (see how `diskLibrary(fs)` and `readPath(path, fs)` take a fake today), then the start screen. `npm test`, `npm run build`, `cargo test` and `cargo build` at the end.

---

### Task 5: Release (controller)

- [ ] The website's six loops made in the app from the demo clip and put in `site/media/`.
- [ ] The two demo edits' build scripts redone with slider formulas and frames (local, under `samples/`): node counts before and after.
- [ ] README: the website's address, the download link, the new features, the roadmap ticked.
- [ ] Final whole-branch review; fixes.
- [ ] CI green on `main`; the website live; `git tag v0.1.0 && git push origin v0.1.0`; the release published with all three systems' files; the website's download button finds them.
