// Techno for a live set, built in the app by script on the demo clip (which ships with the app, so the project opens
// anywhere; turn shuffle on and the footage changes under it). Stark: near black and white at hard contrast, a sixteen-
// bar cycle of four looks (the bare picture, the picture as stacked lines, pure black and white under a grid, and a
// corridor that flies toward its vanishing point in the last four bars), and a kick that hits like a shutter. The shutter
// is held to the first beat of each bar, so however many kicks the detector hears it closes at most once a bar (under
// once a second up to 180 beats a minute): nothing flashes the whole frame anywhere near three times a second. Nothing in it depends on the project's length: every move comes from the live bar number and the drums.
// Run in a tab of the dev app with the demo loaded, after samples/check/final10-helpers.js: await __liveTechno()
window.__liveTechno = async () => {
  const h = window.__h, a = window.__desin.actions;
  const N = h.N.bind(h), P = h.P.bind(h), W = h.W.bind(h), C = h.C.bind(h);
  const before = Object.keys(h.nodes()).length;
  const pick = (from, to, when) => { const s = N('switch'); P(from, s, 0); P(to, s, 1); W(when, s, 'pick', 0, 1); return s; };

  const LOOK = 'floor(mod(bar, 16) / 4)';                                        // 0 bare, 1 lines, 2 black and white, 3 corridor
  const SHUT = '(1 - clamp(mod(bar, 1) * 20, 0, 1)) * clamp(kick * 1.5, 0, 1)';     // the first beat of the bar, closed for a twentieth of it
  const FLY = 'pow(clamp(mod(bar, 16) - 12, 0, 4) / 4, 1.6)';                     // 0 to 1 through the corridor's four bars

  // the colour all but gone, hard contrast, and the shutter: the picture all but dark for a moment on the kick
  const grey = N('colour', { saturation: 0.05 }); P('source', grey);
  const grade = N('exposure', { contrast: 1.6 }); P(grey, grade); W(C(`-0.04 - ${SHUT} * 0.85`), grade, 'brightness', 0, 1);
  // a hard punch in on the kick, a jolt down on the snare
  const mv = N('move', { zoom: 1, tile: 0 }); P(grade, mv); W(C('kick'), mv, 'zoom', 1, 1.05); W(C('snare * 0.015'), mv, 'y', 0, 1);

  // the looks
  const lines = N('lines', { size: 9, width: 1.4, colour: 0 }); P(mv, lines); W(C('kick'), lines, 'height', 5, 9);
  // the level stays put: moved by the kick, whole areas would flip black and white on every hit
  const bw = N('threshold', { level: 0.3, soft: 0.04, colour: 0 }); P(mv, bw);
  const grid = N('grid', { size: 0.12, tilt: 0.9, speed: 0, width: 1.2, glow: 0.3, hue: 0 });
  const white = N('colour', { saturation: 0 }); P(grid, white);
  const gridded = N('mix', { mode: 1 }); P(bw, gridded, 0); P(white, gridded, 1); W(C('0.18 + hat * 0.25'), gridded, 'amount', 0, 1);
  const hall = N('corridor', { speed: 0, turn: 0, angle: 0 }); P(mv, hall); W(C('12 * sin(bar * pi / 4)'), hall, 'roll', 0, 1);
  const fly = N('move', { tile: 0 }); P(hall, fly); W(C(`${FLY} * 1.4 + kick * 0.04`), fly, 'zoom', 1, 2);
  const lit = N('exposure', { brightness: 0.3, contrast: 1.15 }); P(fly, lit);   // the corridor's far walls fall dark: lifted
  let look = pick(mv, lines, C(`within(${LOOK}, 1, 2)`));
  look = pick(look, gridded, C(`within(${LOOK}, 2, 3)`));
  look = pick(look, lit, C(`within(${LOOK}, 3, 4)`));

  // grit and a heavy vignette over every look
  const grain = N('grain', { amount: 0.22, size: 1.3, colour: 0 }); P(look, grain);
  const vig = N('vignette', { size: 0.3, soft: 0.55 }); P(grain, vig); W(C('0.45 + kick * 0.1'), vig, 'amount', 0, 1);
  P(vig, 'out');

  // each formula into the slider it drives, then the graph laid out and its parts named
  for (const id of Object.keys(h.nodes())) if (h.nodes()[id]?.type === 'code') a.foldCode(id);
  a.tidyUp();
  const { frameAround } = await import('/src/model/layout.ts');
  const frame = (name, ids) => { window.__desin.store.set({ selected: ids[0] }); a.addFrame(); const f = window.__desin.store.get().selected; a.resizeFrame(f, frameAround(window.__desin.store.get().project, ids)); a.renameFrame(f, name); };
  const switches = []; for (let at = look; at && h.nodes()[at]?.type === 'switch'; at = h.nodes()[at].inputs[0]) switches.push(at);
  frame('stark, with a shutter', [grey, grade, mv]); frame('lines, black and white, corridor', [lines, bw, grid, white, gridded, hall, fly, lit]);
  frame('four bars each', switches); frame('grit', [grain, vig]);
  window.__desin.store.set({ selected: null });
  const p = window.__desin.store.get().project;
  return JSON.stringify({ before, nodes: Object.keys(p.nodes).length, frames: Object.keys(p.frames ?? {}).length, codeLeft: Object.values(p.nodes).filter((n) => n.type === 'code').length,
    formulas: Object.values(p.nodes).reduce((k, n) => k + Object.values(n.params).filter((q) => q.code).length, 0), media: p.media, message: window.__desin.store.get().message });
};
'live-techno ready';
