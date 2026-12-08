<a id="readme-top"></a>

<!-- PROJECT SHIELDS -->
[![Contributors][contributors-shield]][contributors-url]
[![Forks][forks-shield]][forks-url]
[![Stargazers][stars-shield]][stars-url]
[![Issues][issues-shield]][issues-url]
[![MIT License][license-shield]][license-url]

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/Nano-AI/desin">
    <img src="src-tauri/icons/128x128.png" alt="desin logo" width="80" height="80">
  </a>

<h3 align="center">desin</h3>

  <p align="center">
    Turn a video into visuals that move with a song, by wiring a few nodes together.
    <br />
    Free, open source, and it runs in your browser.
    <br />
    <br />
    <a href="https://bankoti.dev/desin/"><strong>bankoti.dev/desin</strong></a>
    <br />
    <br />
    <a href="https://bankoti.dev/desin/app/">Open the app</a>
    &middot;
    <a href="https://github.com/Nano-AI/desin/releases/latest">Download</a>
    &middot;
    <a href="https://github.com/Nano-AI/desin/issues/new?labels=bug">Report Bug</a>
    &middot;
    <a href="https://github.com/Nano-AI/desin/issues/new?labels=enhancement">Request Feature</a>
  </p>
</div>

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li>
      <a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#installation">Installation</a></li>
      </ul>
    </li>
    <li><a href="#usage">Usage</a></li>
    <li><a href="#roadmap">Roadmap</a></li>
    <li><a href="#contributing">Contributing</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

<!-- ABOUT THE PROJECT -->
## About The Project

[![The desin editor: a rose video wired through ascii and glitch nodes, with a kick node driving the glitch][product-screenshot]](https://bankoti.dev/desin/)

desin is a small node editor for music visuals. You give it a video and a song. It finds the beat and the kick, snare and hat hits. You wire effects between the video and the output, and wire the music into any slider, so the picture changes in time with the song without you setting the timing by hand. Then you export an MP4.

It is meant for people who would never learn TouchDesigner. The interface is black and nearly wordless; every node shows a live preview of its own picture.

What is in it:

* **150 node types.** 118 effects in eleven groups (look, tone, blur, warp, blend, liquid, glass, light, print, tiles, 3D), 8 picture makers (fill, gradient, shape, noise and more), 22 number nodes, plus the video and the output.
* **Music as numbers.** `beat`, `kick`, `snare`, `hat` and `wobble` nodes plug into any slider. The tempo and first beat are detected, and you can correct them.
* **Change over time.** Any slider can run from a start value to an end value over the clip, or follow keys you place.
* **Formulas.** A slider can hold a short formula such as `within(bar, 4, 8) * kick`, and a `code` node gives a formula a name and variables. The formula language is a small parser of its own; nothing you type is run as JavaScript.
* **Frames.** A named box around part of a graph. Drag it and what is inside moves with it.
* **On-screen text** with live numbers in it, six ASCII character sets, masks that select by colour, light or edges.
* **The video's own sound.** A `sound` slider on the video node mixes the clip's audio under the song, in the preview and in the export.
* **Export** to MP4 (H.264 with the song), up to 1920 pixels on the long side, encoded in the browser.
* **Nothing leaves your machine.** It is a static page. There is no server, no account and no upload.
* **A desktop app** (Tauri) for macOS, Windows and Linux. Each project is a folder: the project file, links to its media, and its exports.
* **An MCP server**, so an AI agent can build a graph, look at frames and export. See [tools/mcp/README.md](tools/mcp/README.md).

Two sample videos made with desin, a night drive and a rain walk, are on [the website](https://bankoti.dev/desin/). They are cut from Creative Commons footage and public-domain music; every source is listed in [site/media/samples/CREDITS.md](site/media/samples/CREDITS.md), with the licence checks under [docs/samples](docs/samples).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Built With

* [![TypeScript][TypeScript-badge]][TypeScript-url]
* [![React][React-badge]][React-url]
* [![Vite][Vite-badge]][Vite-url]
* [![Three.js][Three-badge]][Three-url]
* [![Tauri][Tauri-badge]][Tauri-url]
* [![Vitest][Vitest-badge]][Vitest-url]

Also [React Flow](https://reactflow.dev/) for the canvas and [Mediabunny](https://mediabunny.dev/) for reading and writing video files.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- GETTING STARTED -->
## Getting Started

The quickest way is the browser: open [bankoti.dev/desin/app](https://bankoti.dev/desin/app/). Nothing is installed and nothing is uploaded.

For the desktop app, download the file for your system from the [latest release](https://github.com/Nano-AI/desin/releases/latest). The apps are not signed with a paid certificate: on macOS, try to open the app once, then choose Open Anyway in System Settings, Privacy & Security (on macOS 14 and earlier, right-click the app and choose Open); on Windows, choose More info, then Run anyway.

To run it from source:

### Prerequisites

* Node.js 20.19 or later (22.12 or later on the 22 line)
* A browser with WebGL2. Export also needs WebCodecs. Chrome or Edge is recommended; Chrome is the one it is tested in.
* Only for the desktop app: [Rust and the Tauri prerequisites](https://tauri.app/start/prerequisites/)

### Installation

1. Clone the repo
   ```sh
   git clone https://github.com/Nano-AI/desin.git
   cd desin
   ```
2. Install the packages
   ```sh
   npm install
   ```
3. Start it
   ```sh
   npm run dev
   ```
   and open the address it prints (usually `http://localhost:5173`).

Other commands:

| command | what it does |
| --- | --- |
| `npm test` | runs the tests |
| `npm run build` | type-checks and builds the static site into `dist/` |
| `npm run app:dev` | runs the desktop app |
| `npm run app:build` | builds the desktop app |

`dist/` uses relative paths, so it can be served from any folder of any static host. The website is `site/` with the built app under `app/`; `.github/workflows/pages.yml` publishes both. Pushing a tag `v*` builds the desktop apps and publishes a release (`.github/workflows/release.yml`).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- USAGE EXAMPLES -->
## Usage

The app opens with a demo: a rose time-lapse turned into ASCII that glitches on the kick of a 128 bpm beat. Press play to see it.

To make your own:

1. **Open** a video, or drop one on the page. **Add song** takes an MP3, WAV, M4A, AAC, OGG or Opus file.
2. Check the pink beat marks under the timeline. If they are off, change **bpm** or nudge **first beat**.
3. **Add** an effect (or right-click the canvas). Drag from a dot on one node to a dot on another to connect them.
4. Add a music node such as `kick` and drag from its dot to the dot beside a slider. The slider now moves with the song, between the two values you set.
5. Click a node to change its sliders on the right. **Over time** makes a slider run from one value to another across the clip. **Formula** lets you type one for that slider.
6. **Export** writes an MP4. **Save** writes the project as a small JSON file; it holds the graph, not the media.

**New** offers starting points: Terminal, Old tape, Print, Neon and Kaleidoscope.

**Live** makes the picture follow sound as it happens, as a backdrop for a set. Choose **microphone** (any sound input the computer has), or in Chrome or Edge **screen sound**: share your entire screen and tick *Also share system audio* (on a Mac that needs Chrome 141 or newer on macOS 14.2 or newer, and Chrome allowed under Screen & System Audio Recording in System Settings), or share one tab with its sound ticked. The beat, kick, snare and hat come from what is heard and the beat counts on without end, while the project loops as it does when played; nothing is recorded or sent. **F**, or the button in the result's corner, puts the result on the whole screen. While live, **shuffle** changes the video by itself to another one from the library every 4, 8, 16 or 32 bars, starting it at a random point; the project itself stays as it was, and its own video comes back when live stops. **Add folder** in the library keeps every video, picture and song in a folder at once, as a set named after the folder (one folder per genre, say), and shuffle can draw from one set alone, switched mid-set from the Live menu. Beside the meter, three lamps flash on each kick, snare and hat heard, and if no sound arrives for five seconds the message line says so. Seven projects made for this are in [`docs/samples`](docs/samples): `live-backdrop` (four looks that turn every four bars), `live-night` (dark, hard on the drums), `live-rain` (quiet, faded tape), `live-print` (a wall of ASCII and print looks), `live-hyperpop` (loud candy colour, a new look each bar), `live-house` (a slow, turning kaleidoscope) and `live-techno` (stark black and white, a shutter on the kick). Open one and press Live. They are also in the **New** dialog, so the quickest way in is New, one of the Live templates, then Live. The desktop app offers only the microphone: for the sound of the Mac itself, make a loopback device (such as BlackHole) the Mac's sound input.

A formula can read `t`, `progress`, `beat`, `bar`, `bpm`, `kick`, `snare` and `hat`; a `code` node's can also read any number wired into it. For example, this is 1 during bars 4 to 8 and 0 otherwise, which makes a `switch` node show a second look for that section:

```
within(bar, 4, 8)
```

To drive desin from an AI agent, start the dev server and register the MCP server:

```sh
claude mcp add desin -- node tools/mcp/server.mjs
```

The tools and a worked example are in [tools/mcp/README.md](tools/mcp/README.md).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ROADMAP -->
## Roadmap

- [x] The editor: hand-wired graph, live previews, beat detection, MP4 export
- [x] Effects library: liquid, glass, light, print, tiles, blur and 3D groups
- [x] On-screen text, masks, formulas
- [x] Desktop app
- [x] MCP server
- [x] The video's own sound in the mix
- [x] A formula in a slider, and frames
- [x] Live: the graph follows a microphone, the screen's sound or a shared tab, footage shuffles by itself, full screen
- [x] Project folders in the desktop app
- [x] A website with the app hosted on it, and releases built by GitHub Actions
- [ ] A second video source, so two clips can be mixed
- [ ] 3D model source (load a GLB) and a particle source
- [ ] Saving a chain as one reusable node
- [ ] Webcam source
- [ ] ASCII export as text
- [ ] Feedback effects
- [ ] 4K export

See the [open issues](https://github.com/Nano-AI/desin/issues) for proposed features and known issues. The original design is in [docs/superpowers/specs](docs/superpowers/specs/2026-11-30-desin-design.md).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTRIBUTING -->
## Contributing

Contributions are welcome. If you have an idea, open an issue with the tag "enhancement", or fork the repo and open a pull request.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

Two things to know before you start:

* Run `npm test` and `npm run build` first; both should pass.
* A new effect is plain data plus a shader in one of the packs under `src/effects/`. Look at a neighbour in the same file and copy its shape.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

### Top contributors:

<a href="https://github.com/Nano-AI/desin/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=Nano-AI/desin" alt="contrib.rocks image" />
</a>

<!-- LICENSE -->
## License

Distributed under the MIT License. See `LICENSE` for more information.

The demo clip is not under the MIT License: see [public/demo/CREDITS.md](public/demo/CREDITS.md).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- CONTACT -->
## Contact

Open an [issue](https://github.com/Nano-AI/desin/issues) for bugs, questions and ideas.

Project Link: [https://github.com/Nano-AI/desin](https://github.com/Nano-AI/desin)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- ACKNOWLEDGMENTS -->
## Acknowledgments

* [Time-lapse of an opening red rose](https://commons.wikimedia.org/wiki/File:Time-lapse_of_opening_red_rose_isolated_on_black_background.Blooming_red_roses_flower_buds.webm) by Alex Tr, CC BY 3.0: the demo clip
* [TouchDesigner](https://derivative.ca/), for the idea of a graph where every node shows its picture
* [ascii-magic.com](https://ascii-magic.com), the reference for the first look
* [React Flow](https://reactflow.dev/) and [Mediabunny](https://mediabunny.dev/)
* [Best-README-Template](https://github.com/othneildrew/Best-README-Template)
* [Shields.io](https://shields.io) and [contrib.rocks](https://contrib.rocks)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
[contributors-shield]: https://img.shields.io/github/contributors/Nano-AI/desin.svg?style=for-the-badge
[contributors-url]: https://github.com/Nano-AI/desin/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/Nano-AI/desin.svg?style=for-the-badge
[forks-url]: https://github.com/Nano-AI/desin/network/members
[stars-shield]: https://img.shields.io/github/stars/Nano-AI/desin.svg?style=for-the-badge
[stars-url]: https://github.com/Nano-AI/desin/stargazers
[issues-shield]: https://img.shields.io/github/issues/Nano-AI/desin.svg?style=for-the-badge
[issues-url]: https://github.com/Nano-AI/desin/issues
[license-shield]: https://img.shields.io/github/license/Nano-AI/desin.svg?style=for-the-badge
[license-url]: https://github.com/Nano-AI/desin/blob/main/LICENSE
[product-screenshot]: docs/images/screenshot.png
[TypeScript-badge]: https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[TypeScript-url]: https://www.typescriptlang.org/
[React-badge]: https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[React-url]: https://react.dev/
[Vite-badge]: https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white
[Vite-url]: https://vite.dev/
[Three-badge]: https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white
[Three-url]: https://threejs.org/
[Tauri-badge]: https://img.shields.io/badge/Tauri-24C8D8?style=for-the-badge&logo=tauri&logoColor=white
[Tauri-url]: https://tauri.app/
[Vitest-badge]: https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white
[Vitest-url]: https://vitest.dev/
