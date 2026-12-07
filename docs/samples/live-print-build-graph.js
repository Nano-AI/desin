// A wall of the print and character looks for a live set, built in the app by script on the demo clip (which ships with
// the app, so the project opens anywhere; turn shuffle on and the footage changes under it). One look a phrase, turning
// every four bars, eleven phrases round: ASCII, CMYK dots on paper, braille, a halftone in ink on paper, a wall of
// bulbs, ASCII again in another set, dither, a woodcut, ink stipple, mixed glyphs, a blueprint. Each pass of the wall
// changes what it can: the two ASCII phrases step through all six sets, the bulbs through round, square and marquee,
// the dither between noise and lines. The drums move sizes and thresholds: the kick swells the characters, dots and
// bulbs and lets more braille dots and blueprint lines through, the snare coarsens the dither, the hat brightens the
// bulbs; a punch in on every kick and a short lift where the look turns (which also covers a shuffled cut). Nothing in
// it depends on the project's length: every move is from the live bar number and the drums.
// Run in a tab of the dev app with the demo loaded, after samples/check/final10-helpers.js: await __livePrint()
window.__livePrint = async () => {
  const h = window.__h, a = window.__desin.actions;
  const N = h.N.bind(h), P = h.P.bind(h), W = h.W.bind(h), C = h.C.bind(h);
  const before = Object.keys(h.nodes()).length;

  const LOOK = 'mod(floor(bar / 4), 11)';                     // which of the eleven looks
  const PASS = 'floor(bar / 44)';                             // which time round the wall
  const TURN = '(1 - clamp(mod(bar, 4) * 8, 0, 1))';          // 1 on the bar a look begins, gone in half a beat
  const on = (k) => C(`within(${LOOK}, ${k}, ${k + 1})`);
  const pick = (from, to, when) => { const s = N('switch'); P(from, s, 0); P(to, s, 1); W(when, s, 'pick', 0, 1); return s; };

  // the picture pressed a little, a short lift where the look turns, and a small punch in on every kick
  const grade = N('exposure', { contrast: 1.2 }); P('source', grade); W(C(`${TURN} * 0.25`), grade, 'brightness', 0, 1);
  const mv = N('move', { zoom: 1, tile: 0 }); P(grade, mv); W(C('kick * 0.05'), mv, 'zoom', 1, 2);

  // the looks: a slider moved by a drum runs between its two marks; one given a whole value (a set, a shape, a kind)
  // takes it as it is, with marks 0 and 1
  // the looks drawn in light on black (characters, braille, bulbs, glyphs) take the picture lifted further, or night
  // footage leaves them nearly empty
  const lift = N('exposure', { brightness: 0.2, contrast: 1.4 }); P(mv, lift);
  const ascii = N('ascii', { green: 0 }); P(lift, ascii);
  W(C('kick'), ascii, 'size', 16, 24);
  W(C(`within(${LOOK}, 5, 6) + 2 * mod(${PASS}, 3)`), ascii, 'set', 0, 1);   // the first ASCII phrase sets 0, 2, 4; the second 1, 3, 5
  const cmyk = N('cmyk', { paper: 0.3, angle: 15 }); P(mv, cmyk); W(C('kick'), cmyk, 'size', 12, 19);
  const braille = N('braille', { size: 14, colour: 1 }); P(lift, braille); W(C('0.34 - kick * 0.2'), braille, 'threshold', 0, 1);
  const halftone = N('halftone', { paper: 1, angle: 45 }); P(mv, halftone); W(C('kick'), halftone, 'size', 12, 20);
  const led = N('led', { dot: 0.85 }); P(lift, led);
  W(C(`1 + mod(${PASS}, 3)`), led, 'shape', 0, 1); W(C('kick'), led, 'size', 14, 21); W(C('0.45 + hat * 0.5'), led, 'glow', 0, 1);
  const dither = N('dither', { levels: 2, colour: 1 }); P(mv, dither);
  W(C(`1 + mod(${PASS}, 2)`), dither, 'kind', 0, 1); W(C('snare'), dither, 'size', 3, 6);
  const woodcut = N('woodcut', { levels: 3, angle: 30 }); P(mv, woodcut); W(C('kick'), woodcut, 'size', 2, 4);
  const stipple = N('stipple', { ink: 1, size: 11 }); P(mv, stipple); W(C('kick'), stipple, 'dot', 0.5, 0.95);
  const glyphs = N('glyphs', { shape: 4, colour: 1 }); P(lift, glyphs); W(C('kick'), glyphs, 'size', 18, 27);
  const blueprint = N('blueprint', { size: 1.2 }); P(mv, blueprint); W(C('0.42 - kick * 0.16'), blueprint, 'threshold', 0, 1);

  // one look a phrase: each switch lets its look through in its phrase
  let wall = pick(mv, ascii, C(`within(${LOOK}, 0, 1) + within(${LOOK}, 5, 6)`));
  for (const [k, look] of [[1, cmyk], [2, braille], [3, halftone], [4, led], [6, dither], [7, woodcut], [8, stipple], [9, glyphs], [10, blueprint]]) wall = pick(wall, look, on(k));
  const grain = N('grain', { amount: 0.12, size: 1.4 }); P(wall, grain);
  P(grain, 'out');

  // each formula into the slider it drives, then the graph laid out and its parts named
  for (const id of Object.keys(h.nodes())) if (h.nodes()[id]?.type === 'code') a.foldCode(id);
  a.tidyUp();
  const { frameAround } = await import('/src/model/layout.ts');
  const frame = (name, ids) => { window.__desin.store.set({ selected: ids[0] }); a.addFrame(); const f = window.__desin.store.get().selected; a.resizeFrame(f, frameAround(window.__desin.store.get().project, ids)); a.renameFrame(f, name); };
  const switches = []; for (let at = wall; at && h.nodes()[at]?.type === 'switch'; at = h.nodes()[at].inputs[0]) switches.push(at);
  frame('lift and punch', [grade, mv, lift]); frame('eleven looks', [ascii, cmyk, braille, halftone, led, dither, woodcut, stipple, glyphs, blueprint]);
  frame('one a phrase', switches); frame('grain', [grain]);
  window.__desin.store.set({ selected: null });
  const p = window.__desin.store.get().project;
  return JSON.stringify({ before, nodes: Object.keys(p.nodes).length, frames: Object.keys(p.frames ?? {}).length, codeLeft: Object.values(p.nodes).filter((n) => n.type === 'code').length,
    formulas: Object.values(p.nodes).reduce((k, n) => k + Object.values(n.params).filter((q) => q.code).length, 0), media: p.media, message: window.__desin.store.get().message });
};
'live-print ready';
