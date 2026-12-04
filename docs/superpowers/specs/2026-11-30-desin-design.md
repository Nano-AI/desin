# desin: design

30 November 2026. "desin" is a working name taken from the project folder.

Each decision below is marked **(owner)** when the project owner said it, or **(call)** when it was decided on their behalf and they have not yet confirmed it.

## Intent

A free, open-source web tool for making Y2K-style music visuals out of ordinary video, for people who have never used TouchDesigner and never will. The owner's test case: take a video of a rose blooming in pitch-black darkness, turn it into terminal ASCII, and have it slowly go glitchy, in time with a song, without doing the timing by hand.

TouchDesigner can do this, but it takes weeks to learn. Existing browser stylizers (the owner's reference is ascii-magic.com) are easy but mostly apply one look to one clip: no change over time, no music sync, and the reference is not open source. desin sits between them.

## Goals

- **(owner)** Someone who has never used a visual tool makes their first video without reading anything. "Literally, a child needs to be able to understand this."
- **(owner)** Effects can change over the length of the clip (clean at the start, glitchy by the end).
- **(owner)** Effects can follow the music automatically: the beat, and kick, snare and hat hits.
- **(owner)** Export a video file.
- **(owner)** Free, open source, runs in a browser.
- **(owner)** 3D and particles are part of the product (phase 2, see Phasing).

## Non-goals

- **(owner)** Hardware: MIDI controllers, projectors, sensors.
- **(call)** A 3D editor. 3D arrives as a source node with a few knobs, not a scene editor.
- **(call)** Multi-clip editing (cuts, tracks, titles). One project is one continuous picture.
- **(call)** Accounts, cloud storage, collaboration, AI generation.
- **(call)** Isolating instruments from a full mix (stem separation). Hits are detected by frequency band, which is good enough for kick, snare and hat on most music.
- **(call)** Editing on a phone. The page should not break on one, but the editor is designed for a laptop or desktop.

## Anti-goals

These make it a failure even if everything works:

- **(owner)** Bloat. Every panel, option and word has to earn its place.
- **(owner)** An interface that explains itself in paragraphs. Controls show what they do with a picture and at most a word or two.
- **(owner)** A Y2K-styled interface. Y2K is what the tool produces. The tool itself is black and minimal.
- **(owner)** Projects that turn into an unreadable mess once they get complicated.
- **(call)** Dragging wires around a blank canvas. That is the part of node tools beginners find hard.

## Approaches considered

1. **Layer stack with a timeline** (like a photo editor: effects stacked on a source, keyframes on a timeline). Easy to learn, but one straight line cannot split a video into two branches or mix two sources, and keyframes are a concept to learn.
2. **Scratch-style snap-together blocks.** Prototyped in `spike/index.html` (throwaway). The owner liked the concept ("concept-wise, this is pretty good") and rejected the look. Blocks made of text still have to be read, and a single stack still cannot branch.
3. **Free-form node graph** (Unreal Blueprints, TouchDesigner). Most flexible, and the owner wants to move toward graphs. But hand-placed wires are the hard part for beginners, and large graphs become the mess the owner is worried about.
4. **Self-arranging graph of live previews.** Picked.

**Why 4:** it is a real graph underneath, so it branches, mixes, and lets a signal such as the beat plug into any knob. But nobody places a node or drags a wire: you choose "add after", "split" or "mix", and the layout is computed. A simple project is still a straight line, so a beginner never has to think of it as a graph. The owner was offered 3 or 4 and said "whichever you think is best", so this is a **(call)**.

## How it works for the person using it

```
┌─────────────────────────────────────────────┐
│                                             │
│                   result                    │
│                                             │
├─────────────────────────────────────────────┤
│  ▶ ━━━━━━━●━━━━━━━━━━━━━━━━━━━━━━━━━  0:04  │
├─────────────────────────────────────────────┤
│  [rose] ──▶ [ascii] ──▶ [glitch] ──▶ [out]  │
│                            ▲                │
│                    ( ♪ kick 0:04–0:08 )     │
└─────────────────────────────────────────────┘
```

- **Start:** an empty black page with one drop target. Dropping a video creates `video → out`. **(call)** No bundled sample media.
- **Nodes are pictures (owner):** every picture node is a small live preview of the video as it looks after that step, with one word under it. The result area shows the selected node, or the final output when nothing is selected. **(call)**
- **Adding (call):** `+` on a wire or after a node opens a picker where every effect is shown as a preview of the user's own video, so choosing is done by looking.
- **Knobs (call):** selecting a node shows its one to three sliders, nothing else.
- **Change over time (call):** any slider can be switched to two handles, one for the value at the start of the clip and one for the end. The value moves in a straight line between them. This is the only form of keyframing in version 1.
- **Follow the music (owner's example, call on the form):** a signal node (beat, kick, snare, hat, or a beat-synced wobble) plugs into a slider. A signal has an optional time range, which is the owner's "for every beat in this interval, do X". Signal wires look different from picture wires by shape, not only colour.
- **A signal pushes a slider, it does not replace it (call):** the slider keeps its own value, which may be a single number or a start/end pair. The signal adds a swing on top: `value = slider value at t + amount × signal at t`, kept inside the slider's range. A signal node has two knobs, amount (how far it pushes, may be negative) and decay (how fast each hit fades). Outside its time range a signal is zero. So "slowly go glitchy, pulsing on the kick" is a start/end slider with a kick plugged in.
- **Branching (call):** "split" gives a node a second output branch; "mix" joins two branches (blend amount, blend mode); "switch" alternates between two branches on a signal, which is the cheap form of "swap the frames on every beat".
- **Music (call):** drop a song. The tool finds the tempo and the hits by itself and shows the BPM. The BPM and the position of the first beat can be corrected by hand, because detection is never perfect.
- **Song and length (call):** the song appears as a strip under the timeline. Dragging it sideways chooses which part of the song plays under the clip; it starts at the song's beginning. The project is as long as the video by default. Its length can be stretched, up to the length of the song, and the video loops to fill it. That covers both a ten-second loop and a full-song video with one length control and one drag. If no song is added, the video's own sound is treated as the song: analysed, and kept in the export. A project whose source is an image is 10 seconds long until changed.
- **Export (call):** one button, MP4 with the song as its audio track, plus "save this frame" as PNG.

### What is in version 1 **(call)**

- Sources: one video or one image per project. Branches in version 1 are branches of that one source. A second source is phase 2, because two videos means two frame-accurate decoders kept in step.
- Effects: ascii, glitch, crt, pixelate, colour (tint, limited palette), glow, rgb split, mirror.
- Structure: split, mix, switch.
- Signals: beat, kick, snare, hat, wobble.

## Constraints

- **(owner)** Open source and free. **(call)** MIT licence. Dependencies may be permissive (MIT, BSD, Apache-2.0) or MPL-2.0 used unmodified. GPL, AGPL and LGPL libraries are out, which rules out essentia.js for audio analysis. The builder confirms each dependency's licence before adding it.
- **(call)** No server. A static site that works from any static host. Media never leaves the user's machine.
- **(owner)** Black, minimal interface, described under Anti-goals. **(call)** The exact look is settled with the owner through mockups before the interface is built, and making those mockups is the first step of the phase 1 plan. The owner's approval of this document covers how the tool behaves; their approval of the mockups covers how it looks. Work that does not depend on the look (rendering, audio analysis, export) may go ahead before the mockups are approved. The spike's look is not a starting point.
- **(call)** Keyboard-operable, visible focus, reduced-motion respected.

## Decided parts of the how

All **(call)**: the owner asked for a recommended stack and has not objected to it, but only "web first, desktop later" is theirs.

- **Platform:** web app. Desktop later by wrapping the same app (Tauri).
- **Language and build:** TypeScript, Vite.
- **Interface:** React, with the project held in one plain store. Chosen as the most widely known option for outside contributors.
- **Rendering:** three.js on WebGL2. It is not needed for the 2D effects, but phase 2 needs model loading, cameras and particles, and switching renderers later would be a rewrite.
- **One context:** all node previews and the result are drawn from a single WebGL context. Browsers cap the number of contexts, so one context per preview is not an option.
- **The project is a graph:** nodes (type, parameters) and edges, with no cycles. Two node families: picture and signal. A parameter holds a number or a start/end pair, plus any signals plugged into it.
- **Browsers and formats:** editing and preview work in current Chrome, Edge, Safari and Firefox. Export must work in Chrome and Edge; in Safari and Firefox it works where the browser provides what is needed and otherwise shows the plain message. A video is accepted if the browser can decode it, with a plain message when it cannot. Rotation in phone footage is respected. HDR footage is not colour-corrected in version 1. Export runs at a fixed frame rate taken from the source. Long exports show progress and can be cancelled.
- **The picture is a pure function of time:** `frame = render(project, t, analysed audio)`, with no dependence on the wall clock or on the previous frame. This is what makes scrubbing exact and export identical to the preview. It rules out feedback effects (trails, echoes) in version 1.
- **Layout is computed:** node positions come from the graph, never from the user. No graph-editor library is needed, since there is no free dragging or panning.
- **Audio analysis happens once, at load:** decode the song, then compute tempo, a beat grid, and hit times in low, mid and high bands. Signals read those results at time `t`. Nothing listens live, so export does not depend on playback.
- **Export is rendered frame by frame**, not screen-recorded: WebCodecs encodes to H.264 in MP4, and the source video is decoded frame-accurately for it. Browsers without WebCodecs get a plain message saying export needs a current browser.
- **Saving:** a project is a small JSON file. It autosaves in the browser and can be downloaded and reopened. Media is not embedded; on reopening, the tool asks for the missing file by name.
- **Resolution:** preview at up to 720p; export at the source's resolution up to 1080p.

## Phasing

1. **Version 1:** everything under "How it works" above.
2. **3D and particles (owner):** a 3D model source (load a GLB, spin, zoom) and a particle source (points sampled from a picture). Their output is a picture like any other, so a 3D rose can become ASCII and then glitch. Also: a second media source, so two videos can be mixed, and saving a chain as one reusable node.
3. **Desktop wrap, webcam source, ASCII text export, feedback effects, 4K export.**

Each phase gets its own plan. This document is detailed enough to plan phase 1 only.

## Known risks

- **Jumping around in the source video on the beat** ("swap the frames" read literally) needs random access to video frames, which is slow in a live preview. Version 1 offers "switch" between branches instead. A real frame-jump node needs a small experiment first.
- **Beat detection is imperfect** on music without clear drums. The manual BPM and first-beat correction is the answer, not a better algorithm.
- **Many live previews are expensive.** Previews are small and may update less often than the result if needed.

## Left to the builder

- Shader code for each effect, and the exact slider ranges.
- The layout algorithm for the graph.
- The audio analysis method and whether to use a library for it, within the licence constraint.
- The library for reading and writing MP4, within the licence constraint.
- How the store is structured, and file layout.
- Tests: at minimum, automated checks for evaluating a parameter at time `t`, graph ordering, and the beat grid, plus one check that a short export contains the expected number of frames.

## Revision 2: a free-form graph with logic (30 November 2026)

After trying the first working build (a self-arranging strip of preview nodes), the owner said: "I meant like a graph with codeable logic not this kind of linear graph", and "maybe even add keyframes if needed". This revision overrides everything above that conflicts with it. Approach 3 (free-form node graph) replaces approach 4, and "dragging wires around a blank canvas" is no longer an anti-goal. The black, minimal look, the goals, and everything about rendering, music analysis and export stand.

Marked **(owner)** or **(call)** as before.

- **(owner)** The editor is a canvas of nodes that the user places and wires by hand, in the manner of Unreal's Blueprints or TouchDesigner.
- **(owner)** Logic is expressed in the graph: "for every beat in this interval, swap the frames" must be buildable from nodes.
- **(owner)** Keyframes are available.
- **(call)** Two kinds of wire. Picture wires carry the image from node to node. Number wires carry one number that changes over time, and plug into any slider on any node.
- **(call)** It is a dataflow graph, not an execution graph. There are no "do this, then that" wires as in Blueprints: every frame is recomputed from the current time, so a loop such as "on every second beat" is a node that outputs 1 on those beats and 0 otherwise. This keeps the picture a pure function of time, which is what makes scrubbing and export exact.
- **(call)** Number nodes: the music ones (beat, kick, snare, hat, wobble), time, progress through the clip, beat count, a random value per beat, keyframes, simple maths and logic (add, multiply, invert, greater, pick one of two, every nth beat, between two times), and a code node where the user types a formula over its inputs, the time and the beat.
- **(call)** How a number drives a slider. On an effect, a slider has two marks; a wired number moves the slider between them (0 gives the first mark, 1 the second). With nothing wired, two marks mean "start of the clip" and "end of the clip", as before. On a maths or logic node, a wired number is used as it is.
- **(call)** Keyframes are a number node: a curve over the length of the clip, edited by adding and dragging points, wired into whatever it should drive.
- **(call)** The code node takes a formula, not a program: arithmetic, comparisons, `? :`, and a fixed list of functions. It is parsed and evaluated by desin itself, never by the browser's own code evaluator, so opening someone else's project cannot run their code.
- **(call)** Nodes may sit on the canvas unconnected. A picture input with nothing wired is black. Deleting a node that sits in the middle of a chain reconnects the chain around it.
- **(call)** Ease of use on top of the free canvas: a new project starts as `video -> out` already wired; dropping a node on a wire inserts it; dragging a wire to empty space offers the nodes that fit; a `tidy` button arranges everything; and every wire can also be set from a list in the selected node's panel, so nothing requires dragging.
- **(call)** The canvas uses the `@xyflow/react` library (MIT) for panning, zooming, dragging and wires, replacing the earlier decision that no graph library was needed.
- **(call)** `switch` no longer alternates by itself: it has a `pick` slider, and logic nodes drive it.
- **(call)** Still one video or image source per project.

## Revision 3: maps, as in a shader graph (30 November 2026)

The owner, on hearing Revision 2: "I literally think we'll have to copy a shader-like graph. For example, for the ascii, if I were to say 'color', I could make it refer to a map instead of multiple colors, shapes, gradients, etc." This adds to Revision 2.

- **(owner)** An effect's property can refer to a map: a picture that says what the value is at each point, in place of a single setting.
- **(owner)** Maps can be colours, shapes and gradients.
- **(call)** Any slider on an effect accepts a picture wire as well as a number wire. A picture moves the slider between its two marks separately at every pixel: dark gives the first mark, bright the second. So a noise map into ASCII `size` gives large letters in some places and small in others, and a shape into `mix` `amount` is a mask.
- **(call)** Some inputs are maps only, with no slider. ASCII gets `colour`: wired, the letters take their colour from that picture; unwired, they behave as now.
- **(call)** New picture nodes that make a picture from nothing, to use as maps or as pictures in their own right: `fill` (one colour), `gradient`, `shape`, `noise`. Their sliders take number wires like any other, so a gradient can turn with the beat.
- **(call)** Sliders on number nodes do not accept pictures: a number node produces one number per frame.
- **(call)** The one-video-or-image-per-project rule still holds for media files. Any number of the new picture-making nodes is allowed.

## Revision 4: a learnable editor (2 December 2026)

The owner used the MVP and found it hard: "This is pretty hard for me to even do", "the UI just needs to be a lot more intuitive". What they said, and what it showed:

- "I see warp, but I don't know what this could entail." One-word group names and tiny tiles do not say what a node does.
- "maybe a cleanup button would also be nice." The tidy button exists. An icon with no word was not found.
- "What if I could connect the kick to the code and put it in as a variable? ... I can click Add Variable, and I can plug it in." A code node's inputs a to d were already wireable; nothing showed it, and letters are not names.
- "If you can preload a video every time, like on the time lapse, that way I can mess around with it."
- "I really want this to be like the epic Unreal Engine UI editor. If you can grid lock these things ... Are there also for loops ... like a coding editor, but more intuitive."
- "I want the radial menu to actually be like a radial menu, in the sense that I want it to slide and open out."
- "port this to Tauri if you want, then add an option to create projects, run importer/exporter, and include libraries".

Revision 4 changes how the editor teaches itself. The model of the work (a hand-wired graph of pictures and numbers, a frame as a pure function of time) does not change.

### What changes for the person using it

1. **There is always something to play with.** The first visit opens a starter project on a bundled rose time-lapse with a bundled beat. `New` offers a small library of starting points (templates). Without a video of your own, the demo clip stands in.
2. **Buttons say what they do.** Every button has a word beside its icon (`Add`, `Tidy up`, `Export`). Only undo, redo, remove, play and the beat nudges stay icon-only, with tooltips.
3. **Every node says what it does** in one short sentence: in the add menu, in the panel, and in a hint line under the canvas that follows the pointer.
4. **Nodes read like Blueprint nodes.** A header in the node group's colour with its icon and name; pins coloured by what they carry (white square: picture; pink round: number); each input row shows its current value on the card, and the value can be dragged. Cards snap to a 16 px grid drawn as dots.
5. **The add menu opens out from the pointer.** Tiles fan out from the centre and fold back the way they came. Groups have plain names (Style, Colour, Bend, Combine, Create, Music, Time, Maths) and icons. A tile shows the effect on your own video; the centre says what the pointed-at thing does. Typing filters by name.
6. **A code node has named variables with pins.** `Add variable` makes one; a number wire dropped on the node's `+ variable` pin makes one named after what was plugged in (`kick`). Variables can be renamed and removed.
7. **Code is a small script.** Several lines, `name = value`, `for i in 1..8 { ... }`, `//` comments; the last value is the result. The box colours what it understands and says which line is wrong.
8. **A desktop app (Tauri)** wraps the same interface: projects are files on disk that remember where their video and song are, opened and saved with the system's dialogs, with a list of recent projects.

### The look

Still black and calm; Y2K stays in the output. Additions: rounded surfaces (cards, panels, tiles), a second and third surface tone so floating things separate from the canvas, translucent floating bars, eight muted group colours used on headers and menu tiles, and motion (the menu, pressed buttons). The earlier rules "words are one or two lowercase words" and "no rounded-card decoration" are withdrawn.

### Calls (the coordinator's, not the owner's)

- The demo clip is the rose time-lapse by Alex Tr (CC BY 3.0), scaled to 720p; the credit is shown in the starting-points dialog and in `public/demo/CREDITS.md`. The beat is the generated 128 bpm test beat.
- Motion is CSS transitions on transform and opacity with a no-overshoot curve, not a spring library: a menu that opens has no momentum to carry, transitions retarget from where they are when interrupted, and it adds no dependency.
- "for loops" are loops in the code node's script. A node that repeats a picture effect is not in this revision.
- A code variable may have the same name as a built-in (`kick`); the plugged-in one wins.
- The desktop app comes last, after the web interface is redone, because it wraps that interface.

### Anti-goals added

- Help that has to be read before starting (a tour, a manual page). Help is where the pointer is.
- Motion that makes anyone wait: nothing blocks input while it moves.

## Revision 5: an effects library, and selecting part of the picture (3 December 2026)

The owner made real edits with the app (night car and bike footage cut to a song) and then asked for more to work with: "I also want effects like fluid effects and pretty much the entire library of things on this website" (a browser stylizer with about ninety styles: character art, tiles, print looks, glass, light, materials, glitch, blur and distortion), and "also subject/color filtering/selecting would be good".

### What changes for the person using it
1. **About fifty more effect nodes**, our own versions of the kinds of look such tools offer, in six new menu groups: Liquid, Glass, Print, Tiles, Light and Blur, plus more in Bend and Style. Each is one node with two to five sliders, shows its effect the moment it is added, and takes numbers and maps on its sliders like every other effect.
2. **Liquid looks first**: the picture carried along a drifting swirl, ripples from a point, melting, marbling, streaks, liquid metal, oil sheen.
3. **Selecting part of the picture.** Nodes that turn a picture into a mask (white where selected): by colour, by brightness, and by edges. A mask wires into any slider or into `mix`, so an effect lands only on the selected part. Selecting a subject (a person, a vehicle) is a later step: it needs a segmentation model, which is a new dependency and a cost per frame.
4. **More character sets** for the ascii node (blocks, dots, binary, shapes).

### Rules these must keep
- Every effect is a pure function of its input picture, its sliders and the time: one pass, no memory of earlier frames, so the preview and the export still agree and any moment can be jumped to. Looks that need earlier frames (a true fluid simulation, datamosh) are made as approximations that do not, or left out and named as left out.
- Names are plain lowercase words of our own. Nothing is copied from another product: not code, not preset recipes, not coined names, not wording.
- Old project files open and render the same. New nodes are new types; a slider added to an existing node defaults to the old look.
- Each shader's loops are bounded and small enough that a chain of ten such nodes still previews at full speed at 1280×720 on the owner's machine.
- The add menu still opens in place and shows a live thumbnail per effect; fourteen groups must fit its ring, and no group holds more than ten nodes.

### Calls (the coordinator's, not the owner's)
- "The entire library" is read as the kinds of effect, about fifty nodes in six batches, not a one-for-one clone — cost if wrong: a look they wanted is missing and gets added on request.
- The AI-generated styles such tools sell (a server-side model) are out: desin has no server.
- Liquid looks are stateless approximations, not a simulation — cost if wrong: they want real fluid dynamics, which needs frame memory and breaks jump-to-any-moment.
