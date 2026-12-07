// The quiet register for a live set, built in the app by script on the demo clip (which ships with the app, so the
// project opens anywhere; turn shuffle on and the footage changes under it): walking alone in the rain, as an old tape.
// The look of rain-build-graph.js with nothing tied to the project's length: every move comes from the live bar number
// and the drums, slowly. Faded warm colour; each new shot (every fourth bar line, where shuffle changes the footage)
// arrives out of focus and comes sharp, with a tracking jolt; the lens drifts soft again at the end of every 16 bars;
// a warm light leak drifts across and breathes over eight bars; the push in breathes over eight, the colour drains to
// only the shrine red and comes back over sixteen. The kick only nudges: the leak, the tape's colours apart, the push.
// Nothing flashes, nothing is drawn over the footage that pretends to be in the scene.
// Run in a tab of the dev app with the demo loaded, after samples/check/final10-helpers.js: await __liveRain()
window.__liveRain = async () => {
  const h = window.__h, a = window.__desin.actions;
  const N = h.N.bind(h), P = h.P.bind(h), W = h.W.bind(h), C = h.C.bind(h), chain = h.chain.bind(h);
  const before = Object.keys(h.nodes()).length;

  const B8 = '(0.5 - 0.5 * cos(bar / 8 * tau))';              // 0 to 1 and back over eight bars
  const B16 = '(0.5 - 0.5 * cos(bar / 16 * tau))';            // over sixteen
  const ARRIVE = '(1 - clamp(mod(bar, 4) * 1.4, 0, 1))';      // 1 at every fourth bar line, gone in under a bar
  const JOLT = '(1 - clamp(mod(bar, 4) * 16, 0, 1))';         // the same line, gone in a quarter beat
  const DRIFT = 'smoothstep(14, 16, mod(bar, 16))';           // the last two bars of every 16

  // a slow push in and out on top of the walk, a nudge on the kick
  const mv = N('move', { zoom: 1, tile: 0 }); P('source', mv); W(C(`0.02 + 0.06 * ${B8} + kick * 0.012`), mv, 'zoom', 1, 2);
  // everything but red goes grey and comes back, over sixteen bars
  const red = N('isolate', { hue: 14, range: 32, soft: 0.5 }); P(mv, red); W(C(`0.8 * smoothstep(0.35, 0.9, ${B16})`), red, 'amount', 0, 1);
  // the tape's colour: blacks lifted and soft, a little green-blue in the darks and warm in the lights, colour down
  const grade = chain(red, ['exposure', { brightness: 0.05, contrast: 0.95 }], ['colour', { saturation: 0.82 }],
    ['duotone', { amount: 0.22, hue: 190, hue2: 38, brightness: 0.2 }]);
  // the lens: each new shot arrives out of focus and comes sharp; the focus drifts soft at the end of every 16 bars
  const pull = N('bokeh', { size: 16, lights: 0.7, level: 0.6 }); P(grade, pull);
  W(C(`max(easeInOut(${ARRIVE}), 0.55 * ${DRIFT})`), pull, 'amount', 0, 1);
  const soft = chain(pull, ['soften', { amount: 0.35, size: 26, glow: 0.45 }]);
  // a warm light leak drifting across and breathing over eight bars, a little more on the kick
  const leak = N('leak', { size: 0.7, hue: 28, speed: 0 }); P(soft, leak);
  W(C(`0.12 + 0.2 * ${B8} + kick * 0.06`), leak, 'amount', 0, 1);
  W(C('40 + 30 * sin(bar / 16 * tau)'), leak, 'angle', 0, 1);
  // the tape: its colours a touch apart (more on the kick), a little wear, a tracking jolt at each new shot
  const split = N('rgbsplit', { angle: 0 }); P(leak, split); W(C('0.25 + kick * 0.5'), split, 'amount', 0, 0.12);
  const tape = N('vhs'); P(split, tape); W(C(`0.1 + 0.9 * ${JOLT}`), tape, 'amount', 0, 0.75);
  const post = chain(tape, ['grain', { amount: 0.2, size: 2.2, colour: 0.15, speed: 0.6 }], ['crt', { amount: 0.22 }]);
  const vig = N('vignette', { size: 0.34, soft: 0.8 }); P(post, vig);
  W(C(`0.38 + 0.1 * ${B16} - kick * 0.05`), vig, 'amount', 0, 1);
  P(vig, 'out');

  // each formula into the slider it drives, then the graph laid out and its parts named
  for (const id of Object.keys(h.nodes())) if (h.nodes()[id]?.type === 'code') a.foldCode(id);
  a.tidyUp();
  const { frameAround } = await import('/src/model/layout.ts');
  const frame = (name, ids) => { window.__desin.store.set({ selected: ids[0] }); a.addFrame(); const f = window.__desin.store.get().selected; a.resizeFrame(f, frameAround(window.__desin.store.get().project, ids)); a.renameFrame(f, name); };
  const gradeIds = []; for (let at = grade; at && at !== red; at = h.nodes()[at].inputs[0]) gradeIds.push(at);
  const postIds = []; for (let at = post; at && at !== leak; at = h.nodes()[at].inputs[0]) postIds.push(at);
  frame('colour', [mv, red, ...gradeIds]); frame('lens', [pull, soft, leak]); frame('tape', [...postIds, vig]);
  window.__desin.store.set({ selected: null });
  const p = window.__desin.store.get().project;
  return JSON.stringify({ before, nodes: Object.keys(p.nodes).length, frames: Object.keys(p.frames ?? {}).length, codeLeft: Object.values(p.nodes).filter((n) => n.type === 'code').length,
    formulas: Object.values(p.nodes).reduce((k, n) => k + Object.values(n.params).filter((q) => q.code).length, 0), media: p.media, message: window.__desin.store.get().message });
};
'live-rain ready';
