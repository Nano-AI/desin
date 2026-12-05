# desin: release, website, project folders, cleaner graphs

5 December 2026. Each decision is marked **(owner)** when the owner said it, or **(call)** when it was decided on their behalf. The owner asked for this to be built without a round of questions ("when done, let me know"), so every call below is open to correction after the fact.

## Intent

desin works, but only for someone who clones the repo. This makes it something a stranger can find, try in a browser, download, and keep projects in. It also makes large graphs easier to read, because the two demo edits needed 25 and 32 nodes, a third of them one-line formula nodes.

The owner's words: "launch github actions and publish a release. Make a website + landing page that's similar to https://reactflow.dev/ i think their website is cool. Download link on github, github actions for the page. maybe use premiere pro like project creation/selection where each folder is its own project. symlink files (on linux idk how that would work on windows). also, if there's anything we can add to make these graphs easier and more clean (e.g. to simplify the complex ones you have), that would be great."

## Goals

- **(owner)** GitHub Actions: tests on every push, the website published by an action, a release built by an action.
- **(owner)** A published GitHub release with downloads of the desktop app.
- **(owner)** A website with a landing page in the spirit of reactflow.dev.
- **(owner)** Desktop projects that are folders, created and chosen as in Premiere Pro, with media linked in, not copied.
- **(owner)** Graphs that are easier to read and cleaner, the complex ones most of all.
- **(call)** The website also hosts the app itself, so "try it" is one click with nothing to install.

## Non-goals

- **(call)** Code signing and notarisation. There is no Apple or Windows certificate. The macOS app is ad-hoc signed; the site and the release notes say how to open an app from an unidentified developer.
- **(call)** Auto-update of the desktop app.
- **(call)** Project folders on the web. A browser cannot make links on disk. The web keeps Open and Save as they are.
- **(call)** Collecting a project's media into its folder for moving to another machine. Links point at files where they are.
- **(call)** Collapsing a group of nodes into one node. Frames label and move a region; they do not hide it.

## Anti-goals

- **(owner, earlier)** Bloat, paragraphs of explanation in the interface, a Y2K-styled interface. The app stays black and minimal; so does the website.
- **(call)** A landing page that reads as a template: gradient blobs, three identical cards, stock phrases. It shows the real thing instead.
- **(call)** A release that needs a hand step. Pushing a tag is the whole procedure.

## Approaches

### Website

1. A documentation framework (Nextra, as reactflow.dev uses; or Astro Starlight). Gives docs pages for free, adds a second toolchain and a few hundred dependencies for one page.
2. **Plain static files in `site/`** (one HTML file, one stylesheet, one small script), published beside the built app. Picked **(call)**: there is one page to make, the app is already a static site, and nothing new has to be installed or kept up to date.
3. A page inside the app's own Vite build (a second entry). Couples the landing page to the app's bundle for no gain.

What is taken from reactflow.dev is its shape, not its look: a hero where the product itself runs, short feature sections that each show the thing, a strip of what people make with it, and a plain footer. The look is desin's own: black, the app's type and tokens, the pink of its icon.

### Release builds

1. Build on the owner's machine and upload by hand. No Windows or Linux build.
2. **`tauri-action` on a matrix of GitHub runners, on a pushed tag** (macOS universal, Windows, Linux). Picked **(call)**: it is Tauri's own action, it builds all three and attaches them to one release.

### Project folders

1. **A folder a project, links to media.** Picked, as the owner described **(owner)**. `New project` asks for a name; the app makes `<projects folder>/<name>/` holding `<name>.desin`, `media/` and `exports/`. A video or song used in the project is linked into `media/`. The start screen lists the folders. Linking tries a symbolic link, then a hard link, then a copy, so it works on Windows without Developer Mode **(call)**.
2. Keep single project files and store absolute paths (what the desktop app does today). Stays as the fallback: `Open` still opens a lone `.desin` or `.json` file anywhere.

### Cleaner graphs

1. **A formula typed straight into a slider.** Picked **(call)**. Today a formula that moves one slider is a `code` node and a wire. In the two demo edits that is 11 of 32 nodes. A slider that holds its own formula removes the node and the wire, and reads where it acts.
2. **Frames: a named box around some nodes.** Picked **(call)**. Dragging the frame moves what is inside it. It gives a large graph regions with names ("grade", "3D", "tape wear").
3. Collapsing a set of nodes into one. The most powerful and the largest: boundary wires, nested previews, undo. Not now.
4. Project-wide named formulas. Shortens formulas but adds a panel and a concept; a `code` node wired in as a variable already does this.

## What is built

### 1. Actions and release

- `.github/workflows/ci.yml`: on every push and pull request, `npm ci`, `npm test`, `npm run build`.
- `.github/workflows/pages.yml`: on a push to `main`, builds the app, puts `site/` at the root and the app under `app/`, and deploys to GitHub Pages. The site is at `https://nano-ai.github.io/desin/`, the app at `https://nano-ai.github.io/desin/app/`.
- `.github/workflows/release.yml`: on a tag `v*`, builds the desktop app on macOS (universal), Windows and Linux with `tauri-action`, attaches the installers to a draft release, and publishes it when all three are done. Run by hand, it builds and keeps the installers as workflow artifacts without a release.
- `src-tauri/tauri.conf.json`: bundle targets `all`; macOS signing identity `-` (ad-hoc).
- Version `0.1.0` in `package.json`, `tauri.conf.json` and `Cargo.toml`. The first release is `v0.1.0` and is cut after everything in this document is on `main`.

### 2. Website

`site/index.html`, `site/styles.css`, `site/main.js`, `site/media/`. No build step, no dependency, no tracking, no fonts or scripts from another host.

- Hero: the name, one sentence, two actions (`Open the app`, `Download`), and the product itself: a picture of the editor that, when pressed, becomes the real app in a frame (`./app/`).
- What it does, each shown with a short loop made in the app from the demo clip: music as numbers, change over time, formulas, the effects library.
- A strip of looks (six loops).
- Download: one button for the visitor's system, found from the latest release through GitHub's public API, with all the files listed under it; if the API cannot be reached, a link to the releases page. A plain note on opening an unsigned app.
- For agents: the MCP server, two lines.
- Footer: GitHub, licence, the demo clip's credit.
- Works without JavaScript (the loops and links are plain HTML), down to a phone's width, with keyboard focus visible, and with reduced motion respected.

### 3. Project folders (desktop only)

- A projects folder, chosen once (the system's folder dialog; the choice is kept). The start screen lists its project folders, newest first, with `New project` and `Open another`.
- `New project`: a name and a starting point. Makes `<name>/<name>.desin`, `<name>/media/`, `<name>/exports/`.
- A video, picture or song used in a folder project is linked into `media/` and the project file names it by its path inside the folder. Export offers `exports/` first. Save writes the project file without asking where.
- Opening a project whose link is broken says which file is missing and lets the person pick it again.
- A lone project file still opens and saves as today.
- The app's access to disk stays as narrow as it is: only what a dialog or a drop granted. The link command checks both paths against that grant.

### 4. Cleaner graphs

- **Formula in a slider.** Beside `Over time` and the wire list, a slider can take a formula. It is the same language as a `code` node, reads the same words, and moves the slider between its two marks exactly as a wired number does. The card shows the formula on the slider's row. A `code` node that has no variables can be moved into the sliders it drives, and a slider's formula can be pulled out as a node. Project files from before open unchanged. The MCP server's `drive` op takes a `formula` in place of `from`.
- **Frames.** `Add` offers `frame`. A frame has a name, sits behind the nodes, can be resized, and takes the nodes inside it along when dragged. Removing a frame leaves its nodes. Saved in the project file; old files have none. `Tidy up` leaves frames where they are and keeps each frame's nodes inside it. The MCP server's `build` takes a `frame` op.
- The two demo edits' build scripts are redone with both, as the check that this helps: fewer nodes, named regions.

## Constraints

- Everything the earlier design fixed still holds: MIT, no server, the picture a pure function of time, the formula parser the only thing that reads typed text (no `eval`), version 2 project files still open and render the same, the interface tokens and motion rules.
- Nothing under `samples/` is published. The website's loops are made from the bundled demo clip (CC BY 3.0, credited) only.

## Left to the builder

- The landing page's layout, copy and motion, within the above.
- The Rust for linking, and how the folder grant is kept.
- How a frame is drawn and resized in React Flow.
- Tests: a slider's formula evaluates as the same formula in a `code` node wired to it; a file with formulas and frames round-trips; a file without them opens; frame drag moves its nodes; link fallback order; the folder project's paths.
