# Effects Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Task 1 runs alone. Tasks 2 to 10 then run at the same time, each in files of its own.

**Goal:** About seventy-five more nodes (liquid, glass, print, tile, light, blur and bend effects, masks that select part of the picture, and on-screen text and game-style readouts), so a person can build far more looks and drive every slider of each.

**Architecture:** Each new effect is plain data in a pack file under `src/effects/`: its group, sliders, hint and one fragment-shader body. The registry, the shader table and the hint table take the packs in, so everything that reads the registry (menu, search, file parser, engine, sliders, wiring) gets the new nodes with no further code. The text node is the one exception: its picture is drawn on a 2D canvas from a template whose holes are formulas.

**Tech Stack:** TypeScript, three.js 0.187 (WebGL2, GLSL ES 3.00), React 19, Vitest 4. No new dependency.

**Spec:** `docs/superpowers/specs/2026-11-30-desin-design.md`, "Revision 5".

## Global Constraints

- Every effect is a pure function of its input pictures, its sliders and the time: one pass, no state kept between frames, nothing random that changes from run to run (use `hash`/`lattice` from the shared header with fixed seeds).
- Names are our own, plain, lowercase, one word where possible. Nothing is copied from another product: no code, no coined names, no preset recipes, no wording. Common technique names (halftone, voronoi, kuwahara) are fine.
- Project files that open today open the same and render the same. No existing type, slider or default changes, except that `blur` moves to the Blur group in the menu.
- Loops have constant bounds. At its default sliders an effect reads at most 64 texels per pixel; at any setting at most 128.
- Pixel sizes are multiplied by `uScale` (the picture's height / 720), so a look is the same at every export size.
- A number wired into a slider moves it across its low..high range, and a picture wired into a slider moves it per pixel. So every slider's whole range must be useful, and wherever it makes sense an effect has an `amount` slider (0 = the picture unchanged, 1 = the full look) so a beat can bring it in.
- Two to six sliders per effect, each one a thing a person would want to turn or wire. Slider names are short lowercase words already used in the app where one fits (`amount`, `size`, `angle`, `speed`, `x`, `y`, `hue`, `colour`, `soft`, `detail`).
- At most ten types per menu group. Labels are at most 12 characters. A hint is one sentence, at most 60 characters, ending with a full stop, saying what a person sees.
- No type name may equal an existing type, a formula function or a built-in formula name.
- The formula parser stays the security boundary: no `eval`, no `new Function`; text from a project file is drawn with `fillText` only.
- Implementers do not commit, start servers, open a browser or dispatch subagents (`.superpowers/sdd/2026-12-02-desin-learnable-editor/implementer-rules.md` binds every task; where it says Revision 4 read Revision 5).

## Review Focus

- A shader that fails to compile shows a black node and logs once per frame: every body must compile as GLSL ES 3.00 under `precision highp float` (the controller compiles all of them in a browser after Task 10).
- A slider at its lowest and at its highest value: no division by zero, no NaN, no black frame (guard with `max(x, small)`).
- A picture wired into a slider changes the value per pixel: a body reads each `P_name` once, at the top of `main`, into a local; an effect whose cell size comes from a slider must still look sane when that size differs from pixel to pixel.
- Fourteen groups in the add menu on a small canvas (620 px): no tile overlaps another or the hub.
- A text template from a hand-edited file: too long, too many holes, a hole that does not parse. It draws the text it can and never throws inside a frame.

---

### Task 1: Packs, six new groups, a menu that holds fourteen

**Files:**
- Create: `src/effects/pack.ts` (the `Effect` type), `src/effects/index.ts` (all packs merged), one file per pack holding an empty pack: `liquid.ts`, `bend.ts`, `blurs.ts`, `glass.ts`, `light.ts`, `print.ts`, `tiles.ts`, `extras.ts`, `hud.ts`; `src/effects/pack.test.ts`
- Modify: `src/model/types.ts`, `src/model/registry.ts`, `src/render/shaders.ts`, `src/ui/words.ts`, `src/ui/icons.tsx`, `src/ui/Picker.tsx`, `src/ui/app.css`, and the tests that hard-code group sizes (`src/ui/actions.test.ts`)

**Interfaces — Produces (Tasks 2 to 10 rely on these exactly):**

```ts
// src/effects/pack.ts
export type PackGroup = 'look' | 'tone' | 'warp' | 'blend' | 'make' | 'liquid' | 'glass' | 'print' | 'tiles' | 'light' | 'blur';
export type Slider = [name: string, min: number, max: number, step: number, def: number];
export interface Effect {
  group: PackGroup;
  label?: string;        // the name shown, when it is not the type's own name
  inputs?: 0 | 2;        // pictures in: 1 unless given; 0 only in group 'make'
  sliders: Slider[];
  maps?: string[];       // inputs that take only a picture (as ascii's `colour` does)
  hint: string;
  glsl: string;          // everything after the generated prelude: helper functions, then `void main() { ... outColor = opaque(c); }`
}
```

A pack file is `export const liquid = { ... } satisfies Record<string, Effect>;` whose keys are the node types. `src/effects/index.ts` exports `PACK` (every pack spread into one object, in the order liquid, bend, blurs, glass, light, print, tiles, extras, hud) and `type PackType = keyof typeof PACK`.

- [ ] `PictureType` gains `PackType` (a type-only import; no runtime cycle). `REGISTRY`, `SHADERS` and `HINT` take every pack entry in; `EFFECTS` gains the pack types with one or two inputs and `MAKERS` those with none, in pack order, after the existing ones.
- [ ] `NodeDef['group']` gains `liquid`, `glass`, `print`, `tiles`, `light`, `blur`. `GROUP` in `words.ts`: `liquid` "Liquid" / "Make the picture flow like water, metal or paint."; `glass` "Glass" / "Look through ribbed, frosted or broken glass."; `print` "Print" / "Draw the picture as ink, pencil or paint."; `tiles` "Tiles" / "Build the picture from small pieces."; `light` "Light" / "Add light, grain and colour grades."; `blur` "Blur" / "Soften, streak and sharpen." Each gets a new line icon in `icons.tsx` in the existing style (24 grid, stroke only): a wave, a prism, a pen nib, a 2×2 tile with one offset, a sun, three fading bars.
- [ ] Tokens in `app.css` beside the existing group colours: `--g-liquid: #2fd6c3; --g-glass: #8fd3ff; --g-print: #e6c79c; --g-tiles: #ff9a62; --g-light: #f6a6ff; --g-blur: #9aa3ff;`
- [ ] `GROUPS` in `Picker.tsx` becomes `look, tone, light, blur, warp, liquid, glass, print, tiles, blend, make, music, time, logic`. A picture wire let go offers every group that holds effects (all but make, music, time, logic). `blur` moves to group `blur`.
- [ ] `rings()` places fourteen group tiles and an open group of ten without overlap inside a canvas 620 px on its shorter side, scaling as it does now; if the present 0.7 floor cannot hold fourteen, lower the floor only as far as needed and say what it became. Tests: the overlap and inside-the-canvas test runs with fourteen groups of ten; the hard-coded `GROUP_SIZES` becomes derived from the registry so no later task edits it; the order assertions that name exact lists are kept for the existing types and made to ignore pack types.
- [ ] `src/effects/pack.test.ts`, over every entry of `PACK` (it passes on empty packs and binds every later task): no key appears in two packs or equals an existing type, a name in `FUNCS`, or a built-in formula name; label (or key) is at most 12 characters, lowercase; hint ends with `.` and is at most 60 characters; two to six sliders with `min < max`, `min <= def <= max`, `step > 0`; `inputs: 0` only with group `make` and group `make` only with `inputs: 0`; no group holds more than ten types across the registry; the body holds `void main()` and `outColor = opaque(`; every `for (` in a body has a numeric literal or a `const` bound on its line; the body does not contain `#version`, `gl_FragColor`, `texture2D`, or a `uniform` other than `uAtlas`, `uTexB` or `uText`.
- [ ] The existing shader tests (`shaders.test.ts`) already run over `EFFECTS` and `MAKERS`: keep them passing; they then cover every pack type.
- [ ] `npm test`, `npm run build`, and `grep -rli tauri dist/` finds nothing.

### Tasks 2 to 9: the packs

Each task fills one pack file and touches no other file. Read `src/effects/pack.ts`, the shared header and three or four existing bodies in `src/render/shaders.ts` (`glow`, `wave`, `halftone`, `displace`) first. The second picture of a two-input effect is `uTexB`. The rendering targets wrap by mirrored repeat, so reading outside 0..1 is safe.

The lists below name each type and the look it must give. The sliders are the implementer's to design under the Global Constraints. Run `npx vitest run src/effects src/render` while working; a failure that names another pack's file is another task mid-edit: wait a minute and run again, and never edit a file that is not yours. Finish with `npm test` and `npx tsc --noEmit -p .`.

**Task 2, `liquid.ts` (group `liquid`):** `flow` the picture drifts along a slow, curling current; `ripple` rings spread from a point as on water, bending the picture; `melt` columns of the picture sag and drip downward; `swirl` the picture is stirred like marbled paint; `smear` bright (or dark) parts are dragged into long streaks along an angle; `chrome` the picture as liquid metal, its brightness the height of a mirrored surface; `oil` a thin-film rainbow sheen that follows the picture's shapes; `caustics` moving bright threads of light as under water, with a little bending; `blobs` the picture pulls together into soft-edged gooey blobs.

**Task 3, `bend.ts` (group `warp`):** `twirl` a twist round a point, strongest in the middle; `bulge` a swell or a pinch round a point (one slider goes through zero); `polar` wraps the picture round a circle, or unwraps it; `tunnel` the picture repeats inward toward a point, smaller each time, and can turn and travel; `slices` bands across the picture slide sideways by different amounts; `stretch` everything past a line is pulled out into streaks of that line's colours.

**Task 4, `blurs.ts` (group `blur`):** `motion` blur along one direction; `zoomblur` (label `zoom blur`) blur streaking out from a point; `spin` blur round a point; `tiltshift` (label `tilt shift`) a sharp band, blurred above and below; `bokeh` out-of-focus discs, bright points becoming round spots; `ghost` fading copies of the picture trail off in one direction; `soften` a dreamy haze: a blurred copy laid over the sharp picture; `focus` sharp round a point, blurring toward the edges; `sharpen` crisper detail.

**Task 5, `glass.ts` (group `glass`):** `reeds` vertical ribs of glass, each bending the picture; `frost` frosted glass: the picture scattered into grain; `shards` broken glass: irregular pieces each showing the picture shifted, with bright cracks; `orb` a glass ball that magnifies and flips what is behind it; `facets` a grid of small cut gems, each a tiny lens; `stained` flat-coloured panes with dark leading between them; `drops` raindrops on a window, each a small upside-down view, over a blurred picture; `bevel` square glass blocks with bright bevelled edges; `prism` the picture splits into a rainbow fringe along an angle, more toward the edges.

**Task 6, `light.ts` (group `light`):** `duotone` two colours, one for the darks and one for the lights; `thermal` a heat-camera colour ramp by brightness; `streaks` long horizontal flares from bright points, as through a wide lens; `rays` beams of light pouring out from a point through the bright parts; `neon` coloured glowing outlines on a darkened picture; `vignette` darker (or lighter) toward the corners; `grain` film grain; `threshold` pure black and white split at a level, with a soft edge if wanted; `sparkle` small star-shaped glints on the brightest points, twinkling; `night` a night-vision scope: green, grainy, bright in the middle.

**Task 7, `print.ts` (group `print`):** `hatch` pen strokes, crossing more where it is darker; `stipple` scattered ink dots, denser where it is darker; `sketch` a pencil drawing: soft outlines and light shading on paper; `comic` inked outlines, flat colours and dot shading; `riso` a two-ink print, grainy and slightly out of register; `emboss` the picture pressed into grey relief, lit from an angle; `paint` flat dabs of oil paint that keep edges sharp; `watercolour` soft washes that bleed at the edges, on paper; `contour` map contour lines along levels of brightness; `engrave` the picture as parallel lines that swell where it is darker, like a banknote.

**Task 8, `tiles.ts` (group `tiles`):** `mosaic` irregular stone tiles with grout; `bricks` offset rows of bricks, each one colour, with a raised stud if wanted; `led` a wall of round lights with separate red, green and blue; `cubes` stacked cubes seen from a corner, lit on three faces; `crystal` flat-coloured irregular cells with no gaps; `lowpoly` flat-coloured triangles; `hexes` six-sided pixels; `glyphs` a grid of simple shapes (dot, ring, cross, square) that grow with brightness; `stitch` cross-stitch embroidery on cloth; `blocks` squares that are large where the picture is plain and small where it is busy.

**Task 9, `extras.ts` (several groups):** group `look`: `lines` the picture drawn as stacked horizontal lines that rise with brightness. Group `tone`: `negative` the colours inverted, by an amount; `leak` a warm wash of light creeping in from an edge, as in a leaky film camera; `isolate` one chosen colour kept, the rest turned grey; `aura` the picture unchanged with its outlines laid over it as glowing coloured light whose hue can drift, and a flare where the outlines are strongest. Group `blend`, three masks whose output is white where the picture is selected and black elsewhere, made to be wired into any slider or into `mix`'s amount: `bycolour` (label `by colour`) near a chosen hue; `bylight` (label `by light`) between two brightness levels; `byedge` (label `by edges`) on the outlines. Each mask has `soft` and a way to turn the selection inside out. Group `make` (`inputs: 0`, drawn on black): `meter` a gauge that fills with its `value` slider, as a bar or as segments, placed anywhere; `target` a game-style aiming mark: corner brackets and a crosshair at a point, sized and turned by sliders; `grid` a glowing line grid, flat or tilted back toward a horizon, that can scroll.

**Task 11, `depth.ts` (group `depth`, shown as "3D"; added 3 December at the owner's request, a fifteenth menu group with token `--g-depth: #b6f05a` and the hint "Give the picture depth and turn it in space."):** `tilt` the picture as a flat card leaning back and turning in space, with true perspective; `cube` the picture on the faces of a turning cube; `ball` the picture wrapped round a turning, lit sphere; `relief` brightness as height: a lit landscape seen at an angle, raised where the picture is bright; `towers` a field of square columns as tall as the picture is bright, seen from above at an angle; `corridor` the picture on the four walls of an endless corridor the view flies down; `layers` the picture cut into a few depth slices by brightness that slide apart as the view sways; `anaglyph` a red and cyan split for 3D glasses, deeper where it is brighter; `extrude` bright shapes pulled toward the viewer in stacked copies, like 3D lettering; `fold` the picture pleated like a folded map, in perspective, lit on alternate faces. Ray marches take at most 64 steps.

### Task 10: on-screen text, more ascii characters, falling characters

**Files:** `src/effects/hud.ts`, `src/model/text.ts` (new) and its test, `src/model/types.ts`, `src/model/file.ts`, `src/model/registry.ts` (only if the text node needs it), `src/render/engine.ts`, `src/render/shaders.ts` (ascii only), `src/ui/NodeCard.tsx` and what it needs, tests beside each.

- [ ] **`text`** (group `make`, no picture in; white or coloured text on black, to be laid over a picture with `mix` in add mode, and free to pass through any effect first). The node holds a template of up to 12 lines; a hole `{formula}` shows that formula's value as a whole number, and `{formula:2}` with two decimals (0 to 4). Formulas are the app's own language, parsed by `src/model/expr.ts`, with the built-ins (`t`, `beat`, `bar`, `progress`, `bpm`, `kick`, `snare`, `hat`, ...). If the code node's variables machinery (`vars`, `paramDefs`, `Variables.tsx`, wiring with `'+'`) extends to the text node in a few lines, a text node takes wired numbers as named variables too; if it does not, say so and leave it at built-ins.
  - `textAt(node, project, t, timing): string` in `src/model/text.ts` is pure and never throws: a hole that does not parse shows as `?`; at most 16 holes, 12 lines, 64 characters a line, and the template counts against `MAX_CODE`.
  - Sliders: `size` 8..200 step 1 default 28 (pixels on a picture 720 high), `x` 0..1 default 0.06, `y` 0..1 default 0.1 (the first line's top left corner), `hue` 0..360 default 150, `colour` 0..1 default 1 (0 is white), `type` 0..1 default 1 (the share of characters shown, so a number can type the text out).
  - The engine draws the string on an `OffscreenCanvas` the size of the picture, in bold `ui-monospace, Menlo, Consolas, monospace`, only when the string or the layout changed, and the shader copies it (sampler `uText`). The export draws the same picture as the preview.
  - The node's card has a text box for the template (a `<textarea>`, 13 px, monospace, labelled "Text"), with undo as one step per edit like the code box. A new text node holds `BPM {bpm}\nBAR {floor(bar) + 1}`.
  - The file parser accepts and bounds the template; a version 2 file without it opens as before.
- [ ] **ascii character sets:** ascii gains a slider `set` 0..5 step 1 default 0, where 0 is today's characters and looks exactly as today: 1 blocks (` ░▒▓█`), 2 dots (` .·•●`), 3 binary (` 01`), 4 lines (` -=≡#`), 5 slashes (` ./\\X`). The atlas gets one row per set, each ten cells wide (a shorter set repeats characters to fill ten, dark to bright). Old files have no `set` and must look the same.
- [ ] **`rain`** (group `look`, in `hud.ts`): columns of falling characters, brighter where the picture is brighter, with a bright head on each column. It reads the same atlas.
- [ ] Tests: `textAt` values at given times, rounding, the bounds, a bad hole; the file round trip; ascii's default unchanged (the body at `set` 0 reads the same atlas cells as today); the pack tests pass for `hud.ts`.

### After Task 10 (controller)

- [ ] Compile every shader in a browser (WebGL2) and draw each effect at its defaults, its lows and its highs over one test frame into a contact sheet; fix lists go back to the task that owns the pack.
- [ ] Commit, one whole-branch review on the most capable model, one fix wave.
