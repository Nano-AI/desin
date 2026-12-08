// House for a live set, built in the app by script on the demo clip (which ships with the app, so the project opens
// anywhere; turn shuffle on, 8 or 16 bars suit it best, and the footage changes under it). Smooth and hypnotic, made to
// be watched for an hour: a six-way kaleidoscope that turns once every sixteen bars and fades in and out over thirty-two,
// a slow push in and out over eight, colour that drifts warm and cool over sixteen, a soft bloom and a little zoom on the
// kick, a shimmer that opens with the hats, and a moment of soft focus where the footage changes so a cut never jars.
// Nothing flashes. Nothing in it depends on the project's length: every move comes from the live bar number and the drums.
// Run in a tab of the dev app with the demo loaded, after samples/check/final10-helpers.js: await __liveHouse()
window.__liveHouse = async () => {
  const h = window.__h, a = window.__desin.actions;
  const N = h.N.bind(h), P = h.P.bind(h), W = h.W.bind(h), C = h.C.bind(h), chain = h.chain.bind(h);
  const before = Object.keys(h.nodes()).length;

  const B8 = '(0.5 - 0.5 * cos(bar / 8 * tau))';                    // 0 to 1 and back over eight bars
  const B16 = '(0.5 - 0.5 * cos(bar / 16 * tau))';                  // over sixteen
  const B32 = '(0.5 - 0.5 * cos(bar / 32 * tau))';                  // over thirty-two
  const CUT = '(1 - clamp(mod(bar, 4) * 2, 0, 1))';                 // every fourth bar line, gone in half a bar

  // warm and soft: blue in the darks and amber in the lights, the colour drifting over sixteen bars
  const grade = chain('source', ['exposure', { brightness: 0.04, contrast: 1.05 }], ['colour', { saturation: 1.15 }]);
  W(C('40 * sin(bar / 16 * tau)'), grade, 'hue', 0, 1);
  const duo = N('duotone', { hue: 225, hue2: 32, brightness: 0.15 }); P(grade, duo); W(C(`0.18 + 0.27 * ${B16}`), duo, 'amount', 0, 1);
  // a slow push in and out over eight bars, a little more on the kick
  const mv = N('move', { tile: 1 }); P(duo, mv); W(C(`0.04 + 0.12 * ${B8} + kick * 0.025`), mv, 'zoom', 1, 2);
  // the kaleidoscope: six mirrors, turning once every sixteen bars, faded in and out over thirty-two
  const kal = N('mirror', { segments: 6 }); P(mv, kal);
  const turn = N('move', { zoom: 1, tile: 1 }); P(kal, turn); W(C('mod(bar / 16, 1) * 360'), turn, 'turn', 0, 1);
  const blend = N('mix', { mode: 0 }); P(mv, blend, 0); P(turn, blend, 1); W(C(`0.85 * smoothstep(0.2, 0.8, ${B32})`), blend, 'amount', 0, 1);
  // where the footage changes, the focus goes soft for half a bar and comes back
  const focus = N('bokeh', { size: 14, lights: 0.6, level: 0.6 }); P(blend, focus); W(C(`easeInOut(${CUT}) * 0.7`), focus, 'amount', 0, 1);
  // a soft bloom on the kick, a shimmer that opens with the hats
  const bloom = N('glow', { size: 40, threshold: 0.55 }); P(focus, bloom); W(C('0.12 + kick * 0.22'), bloom, 'amount', 0, 1);
  // only on the brightest points: over a bright sky a lower threshold made the whole frame twinkle with the hats
  const shimmer = N('sparkle', { size: 28, threshold: 0.88, speed: 0.6 }); P(bloom, shimmer); W(C('0.08 + hat * 0.45'), shimmer, 'amount', 0, 1);
  const post = chain(shimmer, ['grain', { amount: 0.08, size: 1.6, colour: 0.1 }]);
  const vig = N('vignette', { size: 0.35, soft: 0.8 }); P(post, vig); W(C(`0.35 + 0.1 * ${B16}`), vig, 'amount', 0, 1);
  P(vig, 'out');

  // each formula into the slider it drives, then the graph laid out and its parts named
  for (const id of Object.keys(h.nodes())) if (h.nodes()[id]?.type === 'code') a.foldCode(id);
  a.tidyUp();
  const { frameAround } = await import('/src/model/layout.ts');
  const frame = (name, ids) => { window.__desin.store.set({ selected: ids[0] }); a.addFrame(); const f = window.__desin.store.get().selected; a.resizeFrame(f, frameAround(window.__desin.store.get().project, ids)); a.renameFrame(f, name); };
  const gradeIds = []; for (let at = grade; at && at !== 'source'; at = h.nodes()[at].inputs[0]) gradeIds.push(at);
  frame('warm drift', [...gradeIds, duo]); frame('kaleidoscope', [mv, kal, turn, blend]);
  frame('soft on the drums', [focus, bloom, shimmer]); frame('finish', [post, vig]);
  window.__desin.store.set({ selected: null });
  const p = window.__desin.store.get().project;
  return JSON.stringify({ before, nodes: Object.keys(p.nodes).length, frames: Object.keys(p.frames ?? {}).length, codeLeft: Object.values(p.nodes).filter((n) => n.type === 'code').length,
    formulas: Object.values(p.nodes).reduce((k, n) => k + Object.values(n.params).filter((q) => q.code).length, 0), media: p.media, message: window.__desin.store.get().message });
};
'live-house ready';
