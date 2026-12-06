import {
  Camera, DataTexture, GLSL3, LinearFilter, Mesh, MirroredRepeatWrapping, PlaneGeometry, RawShaderMaterial, Texture, Vector2,
  VideoFrameTexture, WebGLRenderer, WebGLRenderTarget, type IUniform,
} from 'three';
import { allPictures, pictureOrder } from '../model/graph';
import { beatPosition, drivesOf } from '../model/params';
import { EFFECTS, MAKERS, REGISTRY } from '../model/registry';
import { textAt } from '../model/text';
import type { NodeId, Project, Timing } from '../model/types';
import { FIT, prelude, SETS, SETS2, SHADERS, VERTEX, type ShaderType } from './shaders';

const MONO = 'ui-monospace, Menlo, Consolas, monospace';

// White glyphs on black, one 30 x 50 cell each (the 0.6 aspect of an ascii cell), a row of ten for each character set:
// the first set on top, a blank row under it, then the others. Each row is kept to its band, as the one-row atlas was to
// its canvas. Where a small cell's mip level blurs past the first set's row it finds only black, as the one-row atlas had
// nothing under it; the rows after the blank one keep 4 px of black inside them top and bottom, so where a mip level
// blurs one into the next (blocks reach their cell's edges), it finds black too.
// The first atlas holds SETS alone and must stay as it is (old projects draw from its mip levels); the second, `later`,
// holds SETS2, every row kept 4 px in as the first's are past its blank row.
function glyphAtlas(sets: string[], later = false): Texture<OffscreenCanvas> {
  const w = 30, h = 50;
  const canvas = new OffscreenCanvas(w * 10, h * (later ? sets.length : sets.length + 1));
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#fff';
  g.font = `bold 42px ${MONO}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  sets.forEach((set, i) => {
    const row = later ? i : i ? i + 1 : 0, inset = later || i ? 4 : 0;
    g.save();
    g.beginPath();
    g.rect(0, row * h + inset, canvas.width, h - 2 * inset);
    g.clip();
    [...set].forEach((ch, i) => g.fillText(ch, i * w + w / 2, row * h + h / 2));
    g.restore();
  });
  const tex = new Texture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class Engine {
  private renderer: WebGLRenderer;
  private camera = new Camera();
  private res: Vector2;
  private time = { value: 0 };
  private beat = { value: 0 };
  private scale = { value: 1 };
  private targets = new Map<NodeId, WebGLRenderTarget>();
  // re-allocated on every upload, so a frame of a new size just works
  private frameTex = new VideoFrameTexture();
  private still: TexImageSource | null = null;   // the still picture frameTex holds, uploaded once
  private atlas = glyphAtlas(SETS);
  private atlas2 = glyphAtlas(SETS2, true);
  // per text node: its words drawn on a canvas the picture's size, and what was drawn there (see text)
  private texts = new Map<NodeId, { tex: Texture<OffscreenCanvas>; drawn: string }>();
  // every sampler with nothing to show reads this, so an empty input or an unwired map is black
  private black = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private fit: RawShaderMaterial;
  private effects: Record<ShaderType, RawShaderMaterial>;
  private quad: Mesh<PlaneGeometry, RawShaderMaterial>;

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
    this.renderer = new WebGLRenderer({ canvas });
    this.res = new Vector2(canvas.width, canvas.height);
    this.black.needsUpdate = true;
    const shared = { uRes: { value: this.res }, uTime: this.time, uBeat: this.beat, uScale: this.scale };
    const material = (fragmentShader: string, uniforms: Record<string, IUniform>) =>
      new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader, uniforms });
    this.fit = material(FIT, { uTex: { value: null }, uRes: shared.uRes, uSrc: { value: new Vector2() } });
    // uniforms a shader does not declare are ignored by three.js, so every effect and maker gets the same set,
    // and u_, s_, m_ and k_ for every param, whether it is a slider or a map
    this.effects = Object.fromEntries([...EFFECTS, ...MAKERS].map((type) => [type, material(prelude(type as ShaderType) + SHADERS[type as ShaderType], {
      ...shared,
      uTex: { value: this.black },
      uTexB: { value: this.black },
      uAtlas: { value: this.atlas },
      uAtlas2: { value: this.atlas2 },   // only ascii declares it
      uText: { value: this.black },
      ...Object.fromEntries(REGISTRY[type].params.flatMap((p) => [
        [`u_${p.name}`, { value: p.default }], [`s_${p.name}`, { value: 0 }], [`m_${p.name}`, { value: this.black }], [`k_${p.name}`, { value: 0 }],
      ])),
    })])) as Record<ShaderType, RawShaderMaterial>;
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.fit);
  }

  setSize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.res.set(width, height);
    for (const rt of this.targets.values()) rt.setSize(width, height);
  }

  // still: the frame is a picture that does not change while it is the same object, so it is uploaded only when it is new.
  // numbers: the project a node's drives are read from when it has the node (the preview's real project, while project
  // is a scratch copy with picker tiles added), so count, total and normalize hit their cache instead of re-sampling
  renderGraph(project: Project, t: number, timing: Timing, frame: TexImageSource | null, frameWidth: number, frameHeight: number,
    extra: NodeId[] = [], still = false, numbers: Project = project): void {
    this.time.value = t;
    this.beat.value = beatPosition(t, timing);
    this.scale.value = this.res.y / 720; // shader pixel sizes are measured on a picture 720 high
    // extra picture nodes are drawn after the reachable ones, each after its inputs and the maps wired into it
    const wanted = new Set([...pictureOrder(project), ...extra]);
    const order = allPictures(project).filter((id) => wanted.has(id));
    // dropped first, so an input not drawn this frame reads as black, never as an earlier frame
    const drawn = new Set(order);
    for (const [id, rt] of this.targets) if (!drawn.has(id)) { rt.dispose(); this.targets.delete(id); }
    // a canvas's memory is let go at once at width 0, not when it is collected
    for (const [id, e] of this.texts) if (!drawn.has(id) || project.nodes[id].type !== 'text') { e.tex.image.width = 0; e.tex.dispose(); this.texts.delete(id); }
    for (const id of order) {
      const node = project.nodes[id];
      const target = this.target(id);
      if (node.type === 'source') {
        if (frame && frameWidth > 0 && frameHeight > 0) {
          if (!still || frame !== this.still) this.frameTex.setFrame(frame);
          this.fit.uniforms.uSrc.value.set(frameWidth, frameHeight);
          this.draw(this.fit, this.frameTex, target);
          // a video frame is uploaded; drop it so the caller may close it. A still stays, to be drawn again without one.
          this.still = still ? frame : null;
          if (!still) this.frameTex.image = {};
        } else {
          this.renderer.setRenderTarget(target);
          this.renderer.clear();
        }
      } else if (node.type === 'out') {
        this.fit.uniforms.uSrc.value.copy(this.res);
        this.draw(this.fit, this.picture(node.inputs[0]), target);
      } else {
        const mat = this.effects[node.type as ShaderType];
        const u = mat.uniforms;
        u.uTexB.value = this.picture(node.inputs[1]);
        const from = numbers.nodes[id] ? numbers : project, drives = drivesOf(from, id, t, timing);
        if (node.type === 'text') u.uText.value = this.text(id, textAt(node, from, t, timing), drives.size.value);
        // a map is drawn before the node it drives (allPictures follows param wires), so its target is this frame's
        for (const [name, d] of Object.entries(drives)) {
          if (!u[`u_${name}`]) continue;   // a text node's variable, which its words read, not its shader
          u[`u_${name}`].value = d.value;
          u[`s_${name}`].value = d.span;
          u[`m_${name}`].value = this.picture(d.map);
          u[`k_${name}`].value = d.map === null ? 0 : 1;
        }
        this.draw(mat, this.picture(node.inputs[0]), target);
      }
    }
  }

  present(node: NodeId): void {
    this.fit.uniforms.uSrc.value.copy(this.res);
    this.draw(this.fit, this.picture(this.targets.has(node) ? node : 'out'), null);
  }

  dispose(): void {
    for (const rt of this.targets.values()) rt.dispose();
    this.targets.clear();
    for (const e of this.texts.values()) e.tex.dispose();
    this.texts.clear();
    for (const m of [this.fit, ...Object.values(this.effects)]) m.dispose();
    this.quad.geometry.dispose();
    this.frameTex.dispose();
    this.atlas.dispose();
    this.atlas2.dispose();
    this.black.dispose();
    this.renderer.dispose();
  }

  private target(id: NodeId): WebGLRenderTarget {
    let rt = this.targets.get(id);
    if (!rt) {
      rt = new WebGLRenderTarget(this.res.x, this.res.y, { depthBuffer: false, wrapS: MirroredRepeatWrapping, wrapT: MirroredRepeatWrapping });
      this.targets.set(id, rt);
    }
    return rt;
  }

  // A text node's words, white on black from the canvas's top left, each line `size` pixels high on a picture 720 high;
  // drawn again only when the words, the line height or the picture's size change. A texture keeps the size it was first
  // uploaded at, so a new picture size gets a new canvas.
  private text(id: NodeId, words: string, size: number): Texture {
    const w = this.res.x, h = this.res.y, line = (size * h) / 720;
    let e = this.texts.get(id);
    if (e && (e.tex.image.width !== w || e.tex.image.height !== h)) { e.tex.image.width = 0; e.tex.dispose(); e = undefined; }
    if (!e) {
      const tex = new Texture(new OffscreenCanvas(w, h));
      tex.generateMipmaps = false;   // read a texel a pixel
      tex.minFilter = LinearFilter;
      e = { tex, drawn: '' };
      this.texts.set(id, e);
    }
    const drawn = `${line}\n${words}`;
    if (e.drawn !== drawn) {
      e.drawn = drawn;
      const g = e.tex.image.getContext('2d')!;
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.font = `bold ${0.8 * line}px ${MONO}`;
      g.textBaseline = 'middle';
      // fillText draws text as text: a template from a file is never read as anything else
      words.split('\n').forEach((s, i) => g.fillText(s, 0, (i + 0.5) * line));
      e.tex.needsUpdate = true;
    }
    return e.tex;
  }

  // an empty input (null), a missing one (undefined) or one not drawn this frame samples as black
  private picture(id: NodeId | null | undefined): Texture {
    return (id != null && this.targets.get(id)?.texture) || this.black;
  }

  private draw(material: RawShaderMaterial, input: Texture, target: WebGLRenderTarget | null): void {
    material.uniforms.uTex.value = input;
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.camera);
  }
}
